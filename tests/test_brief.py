from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path
from typing import Any

import jsonschema
import pytest

from scripts import build_brief, config


def test_compute_z_1m_and_yield_bps() -> None:
    # 25 prior +1% moves with variance, final +5% spike -> strong positive z-score
    moves = [1.0 if i % 2 == 0 else -0.5 for i in range(25)] + [5.0]
    z = build_brief.compute_z_1m(moves)
    assert z is not None and z > 4.0

    # Constant moves -> stdev == 0 -> None
    assert build_brief.compute_z_1m([0.5] * 25) is None
    # Insufficient observations -> None
    assert build_brief.compute_z_1m([1.0] * 10) is None

    # Yield spec reports level + change in bps, NOT percentage change
    tnx_spec = {"id": "^TNX", "label": "US 10Y", "group": "Rates", "unit": "bps"}
    closes = [4.00] * 21 + [4.10]  # +10 bps move
    row = build_brief.compute_market_metrics(tnx_spec, closes)
    assert row["unit"] == "bps"
    assert row["level"] == 4.10
    assert row["chg_1d"] == 10.0
    assert row["chg_1d_bps"] == 10.0
    assert row["signal"] == "up"


def test_signal_flat_band() -> None:
    assert build_brief.compute_signal(0.05) == "flat"
    assert build_brief.compute_signal(-0.10) == "flat"
    assert build_brief.compute_signal(0.11) == "up"
    assert build_brief.compute_signal(-0.15) == "down"
    assert build_brief.compute_signal(None) == "n/a"


def test_regime_scoring_thresholds_and_unknown() -> None:
    risk_on = config.score_regime_from_inputs({
        "nifty_trend": "above_200dma",
        "vix": "falling",
        "dxy_us10y": "both_falling",
        "brent": "falling",
        "inr": "stable",
        "fii": "unknown",
        "gold_vs_equity": "flat",
    })
    assert risk_on["total"] == 4
    assert risk_on["scores"]["fii"] == 0
    assert risk_on["tag"] == "Risk-On"

    risk_off = config.score_regime_from_inputs({
        "nifty_trend": "below_200dma",
        "vix": "rising",
        "dxy_us10y": "both_rising",
        "brent": "flat",
        "inr": "stable",
        "fii": "unknown",
        "gold_vs_equity": "flat",
    })
    assert risk_off["total"] == -3
    assert risk_off["tag"] == "Risk-Off"

    neutral = config.score_regime_from_inputs({
        "nifty_trend": "mixed",
        "vix": "flat",
        "dxy_us10y": "mixed",
        "brent": "flat",
        "inr": "stable",
        "fii": "unknown",
        "gold_vs_equity": "flat",
    })
    assert neutral["total"] == 0
    assert neutral["tag"] == "Neutral/Transition"


def test_numeric_traceability_check() -> None:
    facts = {
        "markets": [{"id": "^NSEI", "level": 25708.05, "chg_1d": 0.23}],
        "regime": {"total": 2},
    }
    valid_narrative = {
        "bottom_line": ["In 2026 (as of 2026-12-04), Nifty 50 held 25,708.1 (+0.2% 1D) above 200DMA with regime score 2."],
    }
    assert build_brief.find_untraceable_numbers(valid_narrative, facts) == []

    fabricated_narrative = {
        "bottom_line": ["Nifty jumped to 29,999.0 on Rs 4,500 Cr inflows."],
    }
    bad = build_brief.find_untraceable_numbers(fabricated_narrative, facts)
    assert "29,999.0" in bad or "4,500" in bad


def test_dry_run_schema_validation_and_archive(tmp_path: Path) -> None:
    (tmp_path / "calendar.json").write_text(
        json.dumps([{"date": "2099-01-01", "time": "10:00 IST", "event": "RBI Watch", "consensus": None, "prior": None}]),
        encoding="utf-8",
    )
    res = build_brief.run_build_brief(data_dir=tmp_path, dry_run=True)
    assert res is not None
    assert res["meta"]["narrative_status"] == "stub"

    schema = json.loads((config.SCRIPTS_DIR / "schema.json").read_text(encoding="utf-8"))
    jsonschema.validate(instance=res, schema=schema)

    latest = json.loads((tmp_path / "latest.json").read_text(encoding="utf-8"))
    idx = json.loads((tmp_path / "index.json").read_text(encoding="utf-8"))
    assert latest["meta"]["date"] in idx
    assert (tmp_path / f"{latest['meta']['date']}.json").exists()
    assert len(latest["data_gaps"]) >= 3  # India 10Y, FII/DII, Adv/Dec adapters default to None


def test_fail_soft_when_llm_rejects_fabricated_numbers(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    series, headlines = build_brief.get_dry_run_markets_and_news()
    monkeypatch.setattr(build_brief, "fetch_live_markets", lambda: (series, []))
    monkeypatch.setattr(build_brief, "fetch_rss_headlines", lambda: (headlines, []))
    monkeypatch.setenv("GROQ_API_KEY", "test-groq-key")

    call_n = {"i": 0}

    def fake_groq(_sys: str, _usr: str, _key: str) -> dict[str, Any]:
        call_n["i"] += 1
        if call_n["i"] == 1:
            return {"items": [{"id": h["id"], "score": 0.2, "label": "positive", "sector": "it"} for h in headlines]}
        return {
            "bottom_line": ["Fabricated index level 99999.0 surged 42.5%."],
            "divergences": [],
            "sectors": [],
            "risks": [],
        }

    monkeypatch.setattr(build_brief, "_call_groq_json", fake_groq)
    monkeypatch.delenv("FINCRUX_API_KEY", raising=False)
    res = build_brief.run_build_brief(data_dir=tmp_path, dry_run=False)
    assert res is not None
    assert res["meta"]["narrative_status"] == "unavailable"
    assert res["divergences"] == []
    assert res["sentiment"]["n_headlines"] == len(headlines)
    assert any("numeric traceability" in g.lower() for g in res["data_gaps"])


def test_fincrux_fii_dii_adapter_and_3d_streak(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    hist_path = tmp_path / "fii_history.json"
    monkeypatch.setenv("FINCRUX_API_KEY", "test-fincrux-key")

    def fake_fincrux(route: str, params: dict[str, Any] | None = None) -> Any:
        assert "from" not in (params or {})
        if route == "/api/market/fii":
            return {
                "cash": [
                    {"time_stamp": 1796322600000, "buy_amount": 12452.48, "sell_amount": 12908.79},
                    {"time_stamp": 1796236200000, "buy_amount": 12994.81, "sell_amount": 14090.89},
                    {"date": "2026-12-02", "net_value": "-650.0"},
                ]
            }
        if route == "/api/market/dii":
            return [
                {"time_stamp": 1796322600000, "buy_amount": 14000.0, "sell_amount": 13500.0},
                {"time_stamp": 1796236200000, "buy_amount": 16532.23, "sell_amount": 16514.2},
            ]
        return None

    monkeypatch.setattr(config, "_fincrux_get", fake_fincrux)

    fii = config.fetch_fii_dii_flows(hist_path)
    assert fii is not None
    assert fii["fii_net_cr"] == -456.31
    assert fii["dii_net_cr"] == 500.0
    assert fii["as_of"] == "2026-12-04"
    assert fii["label"] == "net_seller_3d"
    assert fii["history_days"] == 3

    # Missing key returns None cleanly
    monkeypatch.delenv("FINCRUX_API_KEY", raising=False)
    assert config.fetch_fii_dii_flows(hist_path) is None
    assert config.fetch_advance_decline() is None


def test_groq_model_fallback_on_404(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(config, "GROQ_MODEL", "retired-model")
    calls: list[str] = []

    class FakeResp:
        def __init__(self, status_code: int, payload: dict[str, Any]) -> None:
            self.status_code = status_code
            self.ok = 200 <= status_code < 300
            self._payload = payload
            self.headers: dict[str, str] = {}
            self.text = json.dumps(payload)

        def json(self) -> dict[str, Any]:
            return self._payload

    def fake_post(_url: str, *, json: dict[str, Any], **_kw: Any) -> FakeResp:
        model = str(json["model"])
        calls.append(model)
        if model == config.GROQ_MODEL:
            return FakeResp(400, {"error": {"message": "The model has been decommissioned"}})
        return FakeResp(200, {"choices": [{"message": {"content": '{"items": [{"id": "h1"}]}'}}]})

    monkeypatch.setattr(build_brief.requests, "post", fake_post)
    monkeypatch.setattr(build_brief, "_discover_groq_models", lambda *_a, **_kw: [])

    out = build_brief._call_groq_json("return json", "hello", "test-key")
    assert out == {"items": [{"id": "h1"}]}
    assert calls == ["retired-model", "openai/gpt-oss-20b"]
    assert build_brief._LAST_GROQ_MODEL == "openai/gpt-oss-20b"


def test_narrative_retries_once_on_traceability_rejection(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    series, headlines = build_brief.get_dry_run_markets_and_news()
    monkeypatch.setattr(build_brief, "fetch_live_markets", lambda: (series, []))
    monkeypatch.setattr(build_brief, "fetch_rss_headlines", lambda: (headlines, []))
    monkeypatch.delenv("FINCRUX_API_KEY", raising=False)
    monkeypatch.setenv("GROQ_API_KEY", "test-groq-key")

    step = {"i": 0}

    def fake_groq(_sys: str, _usr: str, _key: str) -> dict[str, Any]:
        step["i"] += 1
        if step["i"] == 1:
            return {"items": [{"id": h["id"], "score": 0.1, "label": "positive", "sector": "it"} for h in headlines]}
        if step["i"] == 2:
            # First draft contains untraceable round level 25,000 -> triggers 1 retry
            return {
                "bottom_line": ["Support sits near 25,000."],
                "divergences": [],
                "sectors": [],
                "risks": [],
            }
        # Retry corrects it to grounded qualitative trigger
        return {
            "bottom_line": ["Watch Nifty trend relative to 200DMA."],
            "divergences": [],
            "sectors": [],
            "risks": [{"risk": "Global rate pressure", "level": "Medium", "action": "Trim on close below 200DMA."}],
        }

    monkeypatch.setattr(build_brief, "_call_groq_json", fake_groq)
    res = build_brief.run_build_brief(data_dir=tmp_path, dry_run=False)
    assert res is not None
    assert res["meta"]["narrative_status"] == "available"
    assert step["i"] == 3
    assert res["bottom_line"] == ["Watch Nifty trend relative to 200DMA."]


def test_wrong_weekday_is_untraceable() -> None:
    facts = {"weekday": "Wednesday", "sentiment": {"top_headlines": ["Fed minutes due Friday"]}}
    assert build_brief.find_untraceable_facts({"bottom_line": ["Equities fell on Thursday."]}, facts) == ["Thursday"]
    assert build_brief.find_untraceable_facts({"bottom_line": ["Fell Wednesday; Fed on Friday."]}, facts) == []


def test_calendar_keeps_only_dated_upcoming_events() -> None:
    raw = [
        {"time": "10:00 IST", "event": "Undated placeholder", "consensus": "6.50%"},
        {"date": "2026-12-04", "event": "Past"},
        {"date": "2027-02-05", "event": "Later"},
        {"date": "2026-12-30", "event": "Today"},
    ]
    assert [c["event"] for c in build_brief.upcoming_calendar(raw, "2026-12-30")] == ["Today", "Later"]


def test_once_daily_skips_early_and_repeat_runs(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    def fail() -> None:
        raise AssertionError("should have skipped before fetching")

    monkeypatch.setattr(build_brief, "fetch_live_markets", fail)
    monkeypatch.setattr(build_brief, "now_ist", lambda: datetime(2026, 12, 30, 3, 0))
    assert build_brief.run_build_brief(data_dir=tmp_path, once_daily=True) is None

    monkeypatch.setattr(build_brief, "now_ist", lambda: datetime(2026, 12, 30, 7, 0))
    (tmp_path / "2026-12-30.json").write_text("{}", encoding="utf-8")
    assert build_brief.run_build_brief(data_dir=tmp_path, once_daily=True) is None


def test_india_session_states() -> None:
    assert build_brief.india_session(datetime(2026, 12, 30, 8, 0)) == "pre_open"
    assert build_brief.india_session(datetime(2026, 12, 30, 15, 11)) == "in_progress"
    assert build_brief.india_session(datetime(2026, 12, 30, 16, 0)) == "closed_for_day"
    assert build_brief.india_session(datetime(2026, 12, 27, 11, 0)) == "market_closed"
