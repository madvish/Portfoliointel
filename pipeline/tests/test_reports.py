from __future__ import annotations

import asyncio
import json
from datetime import datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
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

    # Off-watchlist single company containing a sector word must be discarded
    off_wl_stock = fetch_reports.classify_report_filename(
        "Axis_Securities_sees_30%_UPSIDE_in_Healthcare_Global_Enterprises.pdf",
        matchers,
        macro_kw,
        sector_kw,
    )
    assert off_wl_stock["category"] == "discard"

    non_pdf = fetch_reports.classify_report_filename(
        "BEL_note.txt", matchers, macro_kw, sector_kw
    )
    assert non_pdf["category"] == "discard"


def test_deterministic_action_pointers_and_spam_cleanup(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(fetch_reports, "complete_json", lambda *_a, **_kw: None)
    raw_pdf = (
        "19th November, 2026 BUY Target Price 190 CMP Rs 155 "
        "ALL FINANCIAL NEWS PAPER'S & MAGAZINE AVAILABLE CLICK AND JOIN MarketsZon "
        "• Revenue grew 18% YoY in Q2FY27 led by European auto recovery and new EV wiring wins. "
        "• EBITDA margin expanded 110 bps YoY to 9.4% aided by operating leverage. "
        "• Key risk remains slower European passenger vehicle production and tariff uncertainty."
    )
    out = fetch_reports.synthesize_stock_report(
        filename="Geojit_Samvardhana_Motherson.pdf",
        tickers=["MOTHERSON"],
        published_at="2026-11-20T09:00:00+05:30",
        pdf_text=raw_pdf,
        message_id=999,
    )
    assert out["broker"] == "Geojit"
    assert out["rating"] == "BUY"
    assert out["target_price"] == 190.0
    assert out["cmp_in_report"] == 155.0
    assert "MarketsZon" not in out["detailed_summary"]
    lines = [ln.strip() for ln in out["detailed_summary"].splitlines() if ln.strip()]
    assert len(lines) >= 3
    assert all(ln.startswith("• ") for ln in lines)
    assert any("Revenue grew 18% YoY in Q2FY27" in ln for ln in lines)
    assert len(out["financial_highlights"]) >= 1
    assert len(out["risks"]) >= 1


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
                "valuation_basis": "25x FY28E EPS",
                "summary": "Strong defence order backlog drives earnings visibility.",
                "detailed_summary": "Q2FY27 revenue grew 18% YoY on strong execution. Management maintained FY27 margin guidance.",
                "financial_highlights": ["Q2FY27 Revenue +18% YoY", "EBITDA margin 24.5%"],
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
    assert out["valuation_basis"] == "25x FY28E EPS"
    assert "Q2FY27 revenue grew 18% YoY" in out["detailed_summary"]
    assert out["financial_highlights"] == ["Q2FY27 Revenue +18% YoY", "EBITDA margin 24.5%"]
    assert out["ai_synthesized"] is True


def test_collect_channel_messages_respects_90d_cutoff() -> None:
    now = datetime.now(fetch_reports.IST)
    msgs = [
        SimpleNamespace(id=300, date=now - timedelta(days=2)),
        SimpleNamespace(id=299, date=now - timedelta(days=45)),
        SimpleNamespace(id=298, date=now - timedelta(days=88)),
        SimpleNamespace(id=297, date=now - timedelta(days=95)),
        SimpleNamespace(id=296, date=now - timedelta(days=110)),
    ]

    class _FakeClient:
        async def iter_messages(self, _entity: Any, limit: int = 10000):
            for m in msgs[:limit]:
                yield m

    collected = asyncio.run(
        fetch_reports._collect_channel_messages(
            _FakeClient(),
            "EquityResearchReportsbyMWIZ",
            min_id=0,
            max_msgs=500,
            max_backfill_msgs=10000,
            lookback_days=90,
            backfill=False,
        )
    )
    assert [m.id for m in collected] == [300, 299, 298]


def test_extract_pdf_text_handles_aes_encrypted_pdf(tmp_path: Path) -> None:
    from pypdf import PdfWriter

    writer = PdfWriter()
    writer.add_blank_page(width=200, height=200)
    writer.encrypt(user_password="", owner_password="broker-owner-lock", algorithm="AES-256")
    pdf_path = tmp_path / "encrypted_broker.pdf"
    with pdf_path.open("wb") as fh:
        writer.write(fh)

    # Should decrypt cleanly without raising DependencyError even with blank page
    out = fetch_reports.extract_pdf_text(pdf_path)
    assert out == ""

    pw_writer = PdfWriter()
    pw_writer.add_blank_page(width=200, height=200)
    pw_writer.encrypt(user_password="secret", owner_password="owner", algorithm="AES-256")
    pw_path = tmp_path / "locked_user_pw.pdf"
    with pw_path.open("wb") as fh:
        pw_writer.write(fh)

    # Password-locked PDF fails soft to empty string
    assert fetch_reports.extract_pdf_text(pw_path) == ""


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


@pytest.mark.parametrize(
    ("filename", "expected"),
    [
        ("Pick of the Week_LT Foods Ltd..pdf", []),
        ("Motherson_Sumi_Wiring_Ltd_Q2FY27_Result_Update.pdf", []),
        ("ICICI_Direct_sees_3%_DOWNSIDE_in_Tata_Motors_Passenger_Vehicles.pdf", ["TMPV"]),
        ("202611 - Tata Motors PV (Dolat).pdf", ["TMPV"]),
        ("Tata_Motors-Oct26_2026.pdf", ["TMCV"]),
        ("Emkay sees 21% UPSIDE in Larsen & Toubro-.pdf", ["LT"]),
    ],
)
def test_similarly_named_companies_are_not_matched(filename: str, expected: list[str]) -> None:
    matchers = fetch_reports.load_watchlist_matchers()
    assert fetch_reports.classify_report_filename(filename, matchers, [], [])["tickers"] == expected


@pytest.mark.parametrize(
    ("filename", "text", "expected"),
    [
        ("Axis Securities sees 34 UPSIDE in ICICI Bank Ltd..pdf", "", "Axis Securities"),
        ("Axis Securities sees 28 UPSIDE in Kotak Mahindra Bank Ltd..pdf", "", "Axis Securities"),
        ("ICICI Direct sees 24% UPSIDE in Eicher Motors.pdf", "", "ICICI Direct"),
        ("HDFC-Bank-Q2FY27.pdf", "The subsidiary has capacity in tier-2 cities and central India.", "Unknown Broker"),
        ("BEL-Nov04_2026.pdf", "Kotak Institutional Equities. Kotak estimates.", "Kotak Institutional Equities"),
    ],
)
def test_broker_is_not_taken_from_covered_company(filename: str, text: str, expected: str) -> None:
    assert fetch_reports.infer_broker_from_filename(filename, text) == expected


def test_stored_reports_are_repaired_on_next_run() -> None:
    matchers = fetch_reports.load_watchlist_matchers()
    rows = [
        {"id": "1", "filename": "Pick of the Week_LT Foods Ltd..pdf", "tickers": ["LT"], "broker": "ICICI Securities"},
        {"id": "2", "filename": "Tata Motors PV.pdf", "tickers": ["TMCV", "TMPV"], "broker": "Dolat Capital"},
        {"id": "3", "filename": "HDFC-Bank-Q2FY27.pdf", "tickers": ["HDFCBANK"], "broker": "UBS"},
        {"id": "4", "filename": "old.pdf", "tickers": ["REMOVEDCO"], "broker": "Emkay Global"},
    ]
    out = fetch_reports._repair_stored_reports(rows, matchers)
    assert [(r["id"], r["tickers"], r["broker"]) for r in out] == [
        ("2", ["TMPV"], "Dolat Capital"),
        ("3", ["HDFCBANK"], "Unknown Broker"),
        ("4", ["REMOVEDCO"], "Emkay Global"),
    ]
