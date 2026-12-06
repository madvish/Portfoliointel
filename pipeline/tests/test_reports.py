from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from pipeline import fetch_reports


def test_filename_classification_watchlist_macro_and_discard() -> None:
    cfg = fetch_reports.load_reports_config()
    matchers = fetch_reports.load_watchlist_matchers()
    macro_kw = list(cfg["macro_keywords"])
    sector_kw = list(cfg["sector_keywords"])

    bel = fetch_reports.classify_report_filename(
        "Motilal_Oswal_Bharat_Electronics_Q3FY26.pdf", matchers, macro_kw, sector_kw
    )
    assert bel["category"] == "stock"
    assert "BEL" in bel["tickers"]

    lt = fetch_reports.classify_report_filename(
        "Kotak - LT Infrastructure Order Book.pdf", matchers, macro_kw, sector_kw
    )
    assert lt["category"] == "stock"
    assert "LT" in lt["tickers"]

    # Must NOT false-match unrelated stock containing 'lt' lowercase ("Results")
    unrelated = fetch_reports.classify_report_filename(
        "Axis_Securities_Zomato_Q3_Results.pdf", matchers, macro_kw, sector_kw
    )
    assert unrelated["category"] == "discard"

    macro = fetch_reports.classify_report_filename(
        "Nomura_India_Strategy_RBI_MPC_Outlook.pdf", matchers, macro_kw, sector_kw
    )
    assert macro["category"] == "macro"

    sector = fetch_reports.classify_report_filename(
        "ICICI_Sec_Defence_Sector_Update.pdf", matchers, macro_kw, sector_kw
    )
    assert sector["category"] == "sector"

    non_pdf = fetch_reports.classify_report_filename(
        "BEL_note.txt", matchers, macro_kw, sector_kw
    )
    assert non_pdf["category"] == "discard"


def test_synthesize_stock_report_grounds_target_price(monkeypatch: pytest.MonkeyPatch) -> None:
    pdf_text = "Motilal Oswal on Bharat Electronics (BEL). Rating: Buy. Target Price Rs 485 vs CMP Rs 420.55."

    def fake_llm(_sys: str, _usr: str, _schema: dict[str, Any], **_kw: Any) -> dict[str, Any]:
        return {
            "provider": "groq",
            "model": "openai/gpt-oss-120b",
            "data": {
                "broker": "Motilal Oswal",
                "report_date": "2026-12-04",
                "title": "BEL Order Win Momentum",
                "rating": "Buy",
                "target_price": 485,
                "cmp_in_report": 9999,  # hallucinated number must be nulled out
                "summary": "Strong defence order backlog drives earnings visibility.",
                "key_points": ["Order book remains robust."],
                "catalysts": ["Q3 defence execution"],
                "risks": ["Component delays"],
            },
        }

    monkeypatch.setattr(fetch_reports, "complete_json", fake_llm)
    out = fetch_reports.synthesize_stock_report(
        filename="Motilal_Oswal_BEL_Update.pdf",
        tickers=["BEL"],
        published_at="2026-12-04T09:00:00+05:30",
        pdf_text=pdf_text,
        message_id=101,
    )
    assert out["rating"] == "Buy"
    assert out["target_price"] == 485.0
    assert out["cmp_in_report"] is None
    assert out["ai_synthesized"] is True


def test_run_fetch_reports_fail_soft_and_mocked_scan(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    for env_name in ("TELEGRAM_API_ID", "TELEGRAM_API_HASH", "TELEGRAM_SESSION"):
        monkeypatch.delenv(env_name, raising=False)

    data_dir = tmp_path / "data"
    res = fetch_reports.run_fetch_reports(data_dir=data_dir)
    assert res["freshness"] == "stale"
    assert "Telegram secrets missing" in (res.get("reason") or "")
    assert (data_dir / "reports.json").exists()

    monkeypatch.setenv("TELEGRAM_API_ID", "12345")
    monkeypatch.setenv("TELEGRAM_API_HASH", "hash")
    monkeypatch.setenv("TELEGRAM_SESSION", "session-str")

    async def fake_scan(**_kw: Any) -> dict[str, Any]:
        return {
            "highest_id": 250,
            "scanned": 50,
            "matched_stock": 1,
            "matched_macro_sector": 1,
            "discarded": 48,
            "unreadable_pdfs": 0,
            "stock_reports": [
                {
                    "id": "tg-249",
                    "message_id": 249,
                    "filename": "Motilal_Oswal_BEL.pdf",
                    "tickers": ["BEL"],
                    "broker": "Motilal Oswal",
                    "report_date": "2026-12-06",
                    "published_at": "2026-12-06T08:00:00+05:30",
                    "title": "BEL Initiation",
                    "rating": "Buy",
                    "target_price": 490.0,
                    "cmp_in_report": 420.55,
                    "summary": "Margin expansion led by localization.",
                    "key_points": ["Strong order book"],
                    "catalysts": ["PSU defence orders"],
                    "risks": ["Execution lag"],
                    "ai_synthesized": True,
                    "model": "openai/gpt-oss-120b",
                }
            ],
            "macro_reports": [
                {
                    "id": "tg-250",
                    "message_id": 250,
                    "filename": "Kotak_India_Strategy_Macro.pdf",
                    "broker": "Kotak Institutional Equities",
                    "report_date": "2026-12-06",
                    "published_at": "2026-12-06T08:15:00+05:30",
                    "title": "India Strategy & Flows",
                    "scope": "India Macro",
                    "sectors": ["Financials", "Industrials"],
                    "summary": "Domestic SIP flows offset FII outflows.",
                    "key_takeaways": ["Capex cycle steady"],
                    "market_implication": "Favor domestic cyclicals.",
                    "ai_synthesized": True,
                    "model": "openai/gpt-oss-120b",
                }
            ],
        }

    monkeypatch.setattr(fetch_reports, "_scan_channel_async", fake_scan)
    res2 = fetch_reports.run_fetch_reports(data_dir=data_dir)
    assert res2["freshness"] == "fresh"
    assert res2["last_message_id"] == 250
    assert res2["stats"]["discarded"] == 48
    assert len(res2["stock_reports"]) == 1
    assert len(res2["macro_reports"]) == 1

    meta = json.loads((data_dir / "meta.json").read_text(encoding="utf-8"))
    assert meta["datasets"]["reports"]["freshness"] == "fresh"
    assert meta["datasets"]["reports"]["count"] == 2
