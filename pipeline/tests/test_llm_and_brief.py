from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from pipeline import build_brief, llm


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


def test_build_brief_number_check_cache_and_voice(tmp_path: Path) -> None:
    data_dir = tmp_path / "data"
    data_dir.mkdir()
    cfg_path = tmp_path / "watchlist.json"
    cfg_path.write_text(
        json.dumps({"tickers": [{"ticker": "BEL", "name": "BEL", "sector": "Industrials"}]}),
        encoding="utf-8",
    )
    voice_path = tmp_path / "voice.md"
    voice_path.write_text("Always open with the earnings materiality impact.", encoding="utf-8")

    (data_dir / "macro.json").write_text(
        json.dumps(
            {
                "series": {
                    "^NSEI": {"label": "Nifty 50", "last": 24350.5, "change_1d_pct": 0.85, "change_1m_pct": 2.0}
                }
            }
        ),
        encoding="utf-8",
    )
    (data_dir / "prices.json").write_text(
        json.dumps({"items": {"BEL": {"ltp": 424.2, "day_change_pct": 1.1}}}),
        encoding="utf-8",
    )
    (data_dir / "forecasts.json").write_text(
        json.dumps({"tickers": {"BEL": {"tier": "T2", "implied_upside_pct": 17.11}}}),
        encoding="utf-8",
    )
    (data_dir / "news.json").write_text(
        json.dumps(
            {
                "articles": [
                    {
                        "id": "abc123def456",
                        "title": "BEL bags Rs 1,200 cr order win",
                        "tickers": ["BEL"],
                        "event_type": "order_win",
                        "sentiment": 0.5,
                        "published_at": "2026-12-03T10:00:00+05:30",
                        "source": "ET",
                    }
                ]
            }
        ),
        encoding="utf-8",
    )

    llm_calls: list[str] = []

    def fake_complete(system: str, user: str, schema: dict[str, Any], **_kw: Any) -> dict[str, Any]:
        assert "Always open with the earnings materiality impact." in system
        assert "quantity" not in user and "avgCost" not in user
        llm_calls.append(user)
        if "macro_summary" in schema.get("required", []):
            return {
                "provider": "gemini-free",
                "model": "gemini-2.5-flash",
                "data": {
                    "macro_summary": "Known: Nifty 50 closed at 24350.5 (+0.85%). Invented stat: GDP grew 99.9% today.",
                    "holdings_impact": [],
                    "risks": ["Invented risk 88.8% crash.", "BEL order win abc123def456 pending margin clarity."],
                    "watchlist_actions": ["BEL shows +17.11% implied upside vs LTP 424.2."],
                },
            }
        return {
            "provider": "gemini-free",
            "model": "gemini-2.5-flash",
            "data": {
                "note": "Known: order win of 1,200 cr cited in abc123def456. Unverified EPS jump 77.7%.",
                "news_ids": ["abc123def456", "nonexistent"],
            },
        }

    brief = build_brief.run_build_brief(
        config_path=cfg_path,
        voice_path=voice_path,
        data_dir=data_dir,
        complete_fn=fake_complete,
    )

    assert brief["generated_by"] == "llm"
    assert "24350.5" in brief["macro_summary"]
    assert "99.9" not in brief["macro_summary"]  # ungrounded sentence dropped
    assert len(brief["risks"]) == 1
    assert "88.8" not in brief["risks"][0]
    assert brief["holdings_impact"][0]["news_ids"] == ["abc123def456"]
    assert "77.7" not in brief["holdings_impact"][0]["note"]
    assert len(llm_calls) == 2  # 1 brief + 1 changed ticker

    # Re-run with unchanged news: ticker note must come from brief_cache.json (only 1 main call)
    llm_calls.clear()
    build_brief.run_build_brief(
        config_path=cfg_path,
        voice_path=voice_path,
        data_dir=data_dir,
        complete_fn=fake_complete,
    )
    assert len(llm_calls) == 1


def test_build_brief_falls_back_to_template_when_llm_unavailable(tmp_path: Path) -> None:
    data_dir = tmp_path / "data"
    data_dir.mkdir()
    cfg_path = tmp_path / "watchlist.json"
    cfg_path.write_text(json.dumps({"tickers": []}), encoding="utf-8")

    brief = build_brief.run_build_brief(
        config_path=cfg_path,
        data_dir=data_dir,
        complete_fn=lambda *a, **kw: None,
    )
    assert brief["generated_by"] == "template"
    assert brief["provider"] == "none"
    assert len(brief["macro_summary"].split()) <= 120
