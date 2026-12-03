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


def _post_chat_completion(
    provider: dict[str, Any],
    api_key: str,
    system: str,
    user: str,
    timeout_sec: float,
    max_retries: int,
) -> str:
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

    last_err: Exception | None = None
    for attempt in range(max_retries + 1):
        try:
            resp = requests.post(endpoint, headers=headers, json=body, timeout=timeout_sec)
            if resp.status_code == 429:
                retry_after = _parse_retry_after(resp.headers.get("Retry-After"))
                if attempt < max_retries and retry_after <= 20.0:
                    time.sleep(retry_after)
                    continue
                raise RuntimeError(f"HTTP 429 rate limited (Retry-After={retry_after}s)")
            if resp.status_code >= 500:
                raise RuntimeError(f"HTTP {resp.status_code} upstream error")
            if resp.status_code == 400 and "response_format" in resp.text and "response_format" in body:
                # Some free endpoints reject response_format; retry without it
                body = {k: v for k, v in body.items() if k != "response_format"}
                resp = requests.post(endpoint, headers=headers, json=body, timeout=timeout_sec)
            if resp.status_code >= 400:
                err_msg = ""
                try:
                    err_obj = resp.json()
                    if isinstance(err_obj, dict):
                        err_msg = str((err_obj.get("error") or {}).get("message", ""))[:100]
                except Exception:  # noqa: BLE001
                    pass
                raise RuntimeError(f"HTTP {resp.status_code} {err_msg}".strip())
            payload = resp.json()
            choices = payload.get("choices") or []
            if not choices:
                raise ValueError("Empty choices in LLM response")
            content = choices[0].get("message", {}).get("content", "")
            if not isinstance(content, str) or not content.strip():
                raise ValueError("Empty content in LLM response")
            return content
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
            raw = _post_chat_completion(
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
                "model": str(provider.get("model", "unknown")),
            }
        except Exception as exc:  # noqa: BLE001
            msg = f"{exc}"
            print(f"llm: {name} failed: {msg}")
            if diagnostics is not None:
                diagnostics.append(msg)
            continue

    return None
