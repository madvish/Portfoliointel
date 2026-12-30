from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from pipeline import llm


def test_complete_json_strips_think_fences_retries_429_and_falls_back(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    cfg_path = tmp_path / "llm.json"
    cfg_path.write_text(
        json.dumps(
            {
                "timeout_sec": 5,
                "max_retries": 1,
                "providers": [
                    {
                        "name": "p1-invalid-schema",
                        "base_url": "https://p1.local/v1",
                        "model": "m1",
                        "api_key_env": "KEY_P1",
                    },
                    {
                        "name": "p2-deepseek",
                        "base_url": "https://p2.local/v1",
                        "model": "deepseek-r1",
                        "api_key_env": "KEY_P2",
                    },
                ],
            }
        ),
        encoding="utf-8",
    )
    monkeypatch.setenv("KEY_P1", "secret-1")
    monkeypatch.setenv("KEY_P2", "secret-2")
    monkeypatch.setattr(llm.time, "sleep", lambda _s: None)

    p2_calls = {"n": 0}

    class FakeResp:
        def __init__(self, status: int, data: dict[str, Any] | None = None, headers: dict[str, str] | None = None):
            self.status_code = status
            self._data = data or {}
            self.headers = headers or {}
            self.text = json.dumps(self._data)

        def raise_for_status(self) -> None:
            if self.status_code >= 400:
                raise RuntimeError(f"HTTP {self.status_code}")

        def json(self) -> dict[str, Any]:
            return self._data

    def fake_post(url: str, **_kwargs: Any) -> FakeResp:
        if "p1.local" in url:
            # Missing required "ok" field -> fails schema validation
            return FakeResp(200, {"choices": [{"message": {"content": '{"wrong": 1}'}}]})
        p2_calls["n"] += 1
        if p2_calls["n"] == 1:
            return FakeResp(429, headers={"Retry-After": "1"})
        return FakeResp(
            200,
            {
                "choices": [
                    {
                        "message": {
                            "content": '<think>internal reasoning</think>\n```json\n{"ok": "yes"}\n```'
                        }
                    }
                ]
            },
        )

    monkeypatch.setattr(llm.requests, "post", fake_post)

    schema = {"type": "object", "required": ["ok"], "properties": {"ok": {"type": "string"}}}
    res = llm.complete_json("sys", "usr", schema, config_path=cfg_path)
    assert res is not None
    assert res["provider"] == "p2-deepseek"
    assert res["data"] == {"ok": "yes"}
    assert p2_calls["n"] == 2


def test_complete_json_discovers_flash_model_on_404(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    cfg_path = tmp_path / "llm.json"
    cfg_path.write_text(
        json.dumps(
            {
                "timeout_sec": 5,
                "max_retries": 0,
                "providers": [
                    {
                        "name": "gemini-free",
                        "base_url": "https://gemini.local/openai",
                        "model": "retired-flash",
                        "api_key_env": "KEY_G",
                    }
                ],
            }
        ),
        encoding="utf-8",
    )
    monkeypatch.setenv("KEY_G", "secret-g")

    class FakeResp:
        def __init__(self, status: int, data: Any = None):
            self.status_code = status
            self._data = data
            self.headers: dict[str, str] = {}
            self.text = json.dumps(data)
            self.ok = status < 400

        def json(self) -> Any:
            return self._data

    def fake_post(url: str, **kwargs: Any) -> FakeResp:
        model = kwargs["json"]["model"]
        if model == "retired-flash":
            return FakeResp(404, [{"error": {"message": "Model not found"}}])
        assert model == "gemini-3.8-flash"
        return FakeResp(200, {"choices": [{"message": {"content": '{"ok": "live"}'}}]})

    def fake_get(url: str, **_kwargs: Any) -> FakeResp:
        assert url.endswith("/models")
        return FakeResp(200, {"data": [{"id": "gemini-3.8-flash"}, {"id": "gemini-3.8-pro"}]})

    monkeypatch.setattr(llm.requests, "post", fake_post)
    monkeypatch.setattr(llm.requests, "get", fake_get)

    schema = {"type": "object", "required": ["ok"], "properties": {"ok": {"type": "string"}}}
    res = llm.complete_json("sys", "usr", schema, config_path=cfg_path)
    assert res is not None
    assert res["model"] == "gemini-3.8-flash"
    assert res["data"] == {"ok": "live"}


def test_complete_json_discovers_groq_chat_model_on_404(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    cfg_path = tmp_path / "llm.json"
    cfg_path.write_text(
        json.dumps(
            {
                "timeout_sec": 5,
                "max_retries": 0,
                "providers": [
                    {
                        "name": "groq",
                        "base_url": "https://api.groq.com/openai/v1",
                        "model": "llama-3.3-70b-versatile",
                        "api_key_env": "KEY_GROQ",
                    }
                ],
            }
        ),
        encoding="utf-8",
    )
    monkeypatch.setenv("KEY_GROQ", "secret-groq")

    class FakeResp:
        def __init__(self, status: int, data: Any = None):
            self.status_code = status
            self._data = data
            self.headers: dict[str, str] = {}
            self.text = json.dumps(data)
            self.ok = status < 400

        def json(self) -> Any:
            return self._data

    def fake_post(_url: str, **kwargs: Any) -> FakeResp:
        model = kwargs["json"]["model"]
        if model == "llama-3.3-70b-versatile":
            return FakeResp(404, {"error": {"message": "Model not found"}})
        assert model == "openai/gpt-oss-120b"
        return FakeResp(200, {"choices": [{"message": {"content": '{"ok": "groq"}'}}]})

    def fake_get(_url: str, **_kwargs: Any) -> FakeResp:
        return FakeResp(
            200,
            {
                "data": [
                    {"id": "whisper-large-v3"},
                    {"id": "openai/gpt-oss-120b"},
                ]
            },
        )

    monkeypatch.setattr(llm.requests, "post", fake_post)
    monkeypatch.setattr(llm.requests, "get", fake_get)

    schema = {"type": "object", "required": ["ok"], "properties": {"ok": {"type": "string"}}}
    res = llm.complete_json("sys", "usr", schema, config_path=cfg_path)
    assert res is not None
    assert res["model"] == "openai/gpt-oss-120b"
    assert res["data"] == {"ok": "groq"}


def test_complete_json_shows_schema_to_model(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    cfg_path = tmp_path / "llm.json"
    cfg_path.write_text(
        json.dumps({"providers": [{"name": "p", "base_url": "https://p.local", "model": "m", "api_key_env": "KEY_S"}]}),
        encoding="utf-8",
    )
    monkeypatch.setenv("KEY_S", "secret")
    seen: dict[str, str] = {}

    def fake_post(*args: Any, **_kw: Any) -> tuple[str, str]:
        seen["system"] = args[2]
        return '{"broker": "X"}', "m"

    monkeypatch.setattr(llm, "_post_chat_completion", fake_post)
    schema = {"type": "object", "required": ["broker"], "properties": {"broker": {"type": "string"}}}
    assert llm.complete_json("base prompt", "usr", schema, config_path=cfg_path) is not None
    assert seen["system"].startswith("base prompt")
    assert json.dumps(schema) in seen["system"]


def test_rank_gemini_flash_models_prefers_newest_stable_full_flash() -> None:
    ranked = llm.rank_gemini_flash_models(
        ["gemini-2.5-flash", "gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-4-flash-preview",
         "gemini-3.8-pro", "gemini-2.5-flash-image"]
    )
    assert ranked == ["gemini-3.8-flash", "gemini-2.5-flash", "gemini-3.5-flash-lite", "gemini-4-flash-preview"]
