from __future__ import annotations

import json
import os
import re
import time
from pathlib import Path
from typing import Any

import requests

from pipeline.common import CONFIG_DIR, load_json_safe


def load_llm_config(config_path: Path | None = None) -> dict[str, Any]:
    """Load ordered OpenAI-compatible provider config from pipeline/config/llm.json."""
    path = config_path or (CONFIG_DIR / "llm.json")
    return load_json_safe(
        path,
        {
            "timeout_sec": 25,
            "max_retries": 1,
            "max_per_stock_calls": 10,
            "providers": [],
        },
    )


def clean_model_output(raw_text: str) -> str:
    """Strip <think>...</think> reasoning blocks and markdown code fences."""
    cleaned = re.sub(r"<think>.*?</think>", "", raw_text, flags=re.S | re.I).strip()
    fence_match = re.match(r"^```(?:json)?\s*\n?(.*?)\n?```\s*$", cleaned, flags=re.S | re.I)
    if fence_match:
        cleaned = fence_match.group(1).strip()
    return cleaned


def validate_json_schema(data: Any, schema: dict[str, Any], path: str = "$") -> list[str]:
    """Lightweight JSON-schema validator (supports object, array, string, number, integer, boolean)."""
    errors: list[str] = []
    expected_type = schema.get("type")

    if expected_type == "object":
        if not isinstance(data, dict):
            return [f"{path}: expected object, got {type(data).__name__}"]
        for req in schema.get("required", []):
            if req not in data:
                errors.append(f"{path}: missing required field {req!r}")
        props = schema.get("properties", {})
        for key, subschema in props.items():
            if key in data:
                errors.extend(validate_json_schema(data[key], subschema, f"{path}.{key}"))
    elif expected_type == "array":
        if not isinstance(data, list):
            return [f"{path}: expected array, got {type(data).__name__}"]
        item_schema = schema.get("items")
        if isinstance(item_schema, dict):
            for idx, item in enumerate(data):
                errors.extend(validate_json_schema(item, item_schema, f"{path}[{idx}]"))
    elif expected_type == "string":
        if not isinstance(data, str):
            errors.append(f"{path}: expected string, got {type(data).__name__}")
    elif expected_type == "number":
        if isinstance(data, bool) or not isinstance(data, (int, float)):
            errors.append(f"{path}: expected number, got {type(data).__name__}")
    elif expected_type == "integer":
        if isinstance(data, bool) or not isinstance(data, int):
            errors.append(f"{path}: expected integer, got {type(data).__name__}")
    elif expected_type == "boolean":
        if not isinstance(data, bool):
            errors.append(f"{path}: expected boolean, got {type(data).__name__}")

    if "enum" in schema and data not in schema["enum"]:
        errors.append(f"{path}: value {data!r} not in enum {schema['enum']}")
    return errors


def _parse_retry_after(header_val: str | None) -> float:
    if not header_val:
        return 1.0
    try:
        secs = float(header_val.strip())
        return max(0.0, secs)
    except ValueError:
        return 1.0


def _extract_error_detail(resp: requests.Response) -> str:
    try:
        err_obj = resp.json()
        if isinstance(err_obj, list) and err_obj:
            err_obj = err_obj[0]
        if isinstance(err_obj, dict):
            inner = err_obj.get("error")
            if isinstance(inner, dict):
                return str(inner.get("message", ""))[:100]
            return str(err_obj.get("message", ""))[:100]
    except Exception:  # noqa: BLE001
        pass
    return ""


def rank_gemini_flash_models(model_ids: list[str]) -> list[str]:
    """Order Gemini Flash chat models newest-first, preferring full Flash over Lite and stable over preview."""
    blocked = ("image", "tts", "audio", "live", "embed")
    flash = [m for m in model_ids if "flash" in m.lower() and not any(b in m.lower() for b in blocked)]

    def _key(model_id: str) -> tuple[bool, bool, float]:
        low = model_id.lower()
        version = re.search(r"gemini-(\d+(?:\.\d+)?)", low)
        return ("preview" in low or "exp" in low, "lite" in low, -float(version.group(1)) if version else 0.0)

    return sorted(flash, key=_key)


def _discover_fallback_model(
    base_url: str,
    api_key: str,
    timeout_sec: float,
    exclude_model: str = "",
) -> str | None:
    try:
        resp = requests.get(
            f"{base_url}/models",
            headers={"Authorization": f"Bearer {api_key}"},
            timeout=min(10.0, timeout_sec),
        )
        if not resp.ok:
            return None
        data = resp.json()
        models = data.get("data", []) if isinstance(data, dict) else []
        blocked_terms = ("whisper", "tts", "guard", "embed", "image", "audio", "realtime", "veo", "imagen")
        ids = [
            str(m.get("id", ""))
            for m in models
            if isinstance(m, dict)
            and m.get("id")
            and str(m.get("id", "")) != exclude_model
            and not any(bad in str(m.get("id", "")).lower() for bad in blocked_terms)
        ]
        flash = rank_gemini_flash_models(ids)
        if flash:
            return flash[0]
        for keyword in ("gpt-oss-120b", "gpt-oss", "llama", "qwen", "deepseek"):
            for cand in ids:
                if keyword in cand.lower():
                    return cand
        return ids[0] if ids else None
    except Exception:  # noqa: BLE001
        return None


def _post_chat_completion(
    provider: dict[str, Any],
    api_key: str,
    system: str,
    user: str,
    timeout_sec: float,
    max_retries: int,
) -> tuple[str, str]:
    base_url = str(provider.get("base_url", "")).rstrip("/")
    model = str(provider.get("model", ""))
    endpoint = f"{base_url}/chat/completions"

    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    body: dict[str, Any] = {
        "model": model,
        "temperature": 0.2,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
        "response_format": {"type": "json_object"},
    }
    if provider.get("reasoning_effort"):
        body["reasoning_effort"] = provider["reasoning_effort"]

    last_err: Exception | None = None
    tried_discovery = False
    for attempt in range(max_retries + 1):
        try:
            resp = requests.post(endpoint, headers=headers, json=body, timeout=timeout_sec)
            if resp.status_code == 429:
                retry_after = _parse_retry_after(resp.headers.get("Retry-After"))
                if attempt < max_retries and retry_after <= 20.0:
                    time.sleep(retry_after)
                    continue
                raise RuntimeError(f"HTTP 429 rate limited (Retry-After={retry_after}s)")
            if resp.status_code == 404 and not tried_discovery:
                tried_discovery = True
                discovered = _discover_fallback_model(
                    base_url, api_key, timeout_sec, exclude_model=model
                )
                if discovered and discovered != model:
                    model = discovered
                    body["model"] = discovered
                    resp = requests.post(endpoint, headers=headers, json=body, timeout=timeout_sec)
            if resp.status_code >= 500:
                raise RuntimeError(f"HTTP {resp.status_code} upstream error")
            if resp.status_code == 400 and (
                "response_format" in resp.text or "reasoning_effort" in resp.text
            ):
                # Some providers reject response_format or reasoning_effort; retry cleanly without them
                body = {
                    k: v
                    for k, v in body.items()
                    if k not in {"response_format", "reasoning_effort"}
                }
                resp = requests.post(endpoint, headers=headers, json=body, timeout=timeout_sec)
            if resp.status_code >= 400:
                err_msg = _extract_error_detail(resp)
                raise RuntimeError(f"HTTP {resp.status_code} {err_msg}".strip())
            payload = resp.json()
            choices = payload.get("choices") or []
            if not choices:
                raise ValueError("Empty choices in LLM response")
            content = choices[0].get("message", {}).get("content", "")
            if not isinstance(content, str) or not content.strip():
                raise ValueError("Empty content in LLM response")
            return content, model
        except Exception as exc:  # noqa: BLE001
            # Never propagate raw request headers or API key in error messages
            detail = str(exc) if isinstance(exc, RuntimeError) else exc.__class__.__name__
            last_err = RuntimeError(f"{provider.get('name', 'provider')}: {detail}")
            if attempt < max_retries:
                time.sleep(1.0)
                continue
    assert last_err is not None
    raise last_err


def complete_json(
    system: str,
    user: str,
    schema: dict[str, Any],
    *,
    config_path: Path | None = None,
    diagnostics: list[str] | None = None,
) -> dict[str, Any] | None:
    """
    Call ordered OpenAI-compatible providers until one returns schema-valid JSON.
    Returns {'data': dict, 'provider': str, 'model': str} or None if all fail/unconfigured.
    """
    cfg = load_llm_config(config_path)
    providers = cfg.get("providers", [])
    timeout_sec = float(cfg.get("timeout_sec", 25))
    max_retries = int(cfg.get("max_retries", 1))
    # Models can only satisfy the schema we validate against if they are shown it.
    system = (
        f"{system}\n\nReturn ONLY one JSON object (the data itself, not the schema) that conforms to this "
        f"JSON Schema:\n{json.dumps(schema, ensure_ascii=False)}"
    )

    for provider in providers:
        if not isinstance(provider, dict):
            continue
        name = str(provider.get("name", "unknown"))
        env_name = str(provider.get("api_key_env", "")).strip()
        api_key = os.environ.get(env_name, "").strip() if env_name else ""
        if not api_key:
            msg = f"{name}: {env_name or 'key'} unset"
            print(f"llm: skip {msg}")
            if diagnostics is not None:
                diagnostics.append(msg)
            continue

        try:
            raw, used_model = _post_chat_completion(
                provider,
                api_key,
                system,
                user,
                timeout_sec=timeout_sec,
                max_retries=max_retries,
            )
            cleaned = clean_model_output(raw)
            parsed = json.loads(cleaned)
            errors = validate_json_schema(parsed, schema)
            if errors:
                msg = f"{name}: schema error ({errors[0]})"
                print(f"llm: {msg}")
                if diagnostics is not None:
                    diagnostics.append(msg)
                continue
            return {
                "data": parsed,
                "provider": name,
                "model": used_model,
            }
        except Exception as exc:  # noqa: BLE001
            msg = f"{exc}"
            print(f"llm: {name} failed: {msg}")
            if diagnostics is not None:
                diagnostics.append(msg)
            continue

    return None
