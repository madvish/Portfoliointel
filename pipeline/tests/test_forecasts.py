from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from pipeline import fetch_forecasts


def test_t1_manual_csv_wins_and_preserves_missing_cells(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    config_path = tmp_path / "watchlist.json"
    config_path.write_text(
        json.dumps({"tickers": [{"ticker": "BEL", "name": "Bharat Electronics", "sector": "Industrials"}]}),
        encoding="utf-8",
    )
    data_dir = tmp_path / "data"
    manual_dir = data_dir / "forecasts" / "manual"
    manual_dir.mkdir(parents=True)
    (data_dir / "prices.json").write_text(
        json.dumps({"items": {"BEL": {"ltp": 400.0}}}),
        encoding="utf-8",
    )
    (manual_dir / "BEL.csv").write_text(
        "\n".join(
            [
                "fiscal_year,revenue,ebitda,pat,eps,target_price,as_of,note",
                "FY27E,28000,7200,5200,7.10,,2026-12-03T12:00:00+05:30,Base case",
                "FY28E,32000,,6100,8.35,480.00,2026-12-03T12:00:00+05:30,Target based on 57x",
                "FY29E,36000,9400,7000,9.60,520.00,2026-12-03T12:00:00+05:30,",
            ]
        ),
        encoding="utf-8",
    )

    monkeypatch.setattr(fetch_forecasts, "fetch_t2_consensus", lambda *a, **kw: pytest.fail("T2 should not run when T1 exists"))
    payload = fetch_forecasts.run_fetch_forecasts(
        config_path=config_path, manual_dir=manual_dir, data_dir=data_dir
    )

    bel = payload["tickers"]["BEL"]
    assert bel["tier"] == "T1"
    assert bel["confidence_label"] == "manual-model"
    assert bel["implied_upside_pct"] == 30.0  # 520 vs 400
    assert bel["estimates"][1]["ebitda"] is None
    assert bel["estimates"][0]["target_price"] is None


def test_t2_failure_falls_through_to_t3_mean_reversion(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    config_path = tmp_path / "watchlist.json"
    config_path.write_text(
        json.dumps(
            {
                "tickers": [
                    {"ticker": "INFY", "name": "Infosys", "sector": "IT Services"},
                    {"ticker": "HCLTECH", "name": "HCL Tech", "sector": "IT Services"},
                ]
            }
        ),
        encoding="utf-8",
    )
    data_dir = tmp_path / "data"
    manual_dir = data_dir / "forecasts" / "manual"
    manual_dir.mkdir(parents=True)
    (data_dir / "prices.json").write_text(
        json.dumps({"items": {"INFY": {"ltp": 1500.0}, "HCLTECH": {"ltp": 1800.0}}}),
        encoding="utf-8",
    )

    monkeypatch.setattr(fetch_forecasts, "fetch_t2_consensus", lambda *a, **kw: None)

    def fake_fund(ticker: str) -> dict[str, Any]:
        if ticker == "INFY":
            return {
                "rev_latest": 150000.0,
                "rev_cagr": 0.10,
                "ebitda_latest": 35000.0,
                "ebitda_cagr": 0.10,
                "pat_latest": 25000.0,
                "pat_cagr": 0.10,
                "shares_cr": 415.0,
            }
        return {
            "rev_latest": 110000.0,
            "rev_cagr": 0.20,
            "ebitda_latest": 24000.0,
            "ebitda_cagr": 0.20,
            "pat_latest": 16000.0,
            "pat_cagr": 0.20,
            "shares_cr": 271.0,
        }

    monkeypatch.setattr(fetch_forecasts, "extract_trailing_fundamentals", fake_fund)

    payload = fetch_forecasts.run_fetch_forecasts(
        config_path=config_path, manual_dir=manual_dir, data_dir=data_dir
    )

    infy = payload["tickers"]["INFY"]
    assert infy["tier"] == "T3"
    assert infy["confidence_label"] == "model-generated, low confidence"
    assert len(infy["estimates"]) == 3
    assert [e["fiscal_year"] for e in infy["estimates"]] == ["FY27E", "FY28E", "FY29E"]
    # Sector median = 15%; FY27E growth = 0.7*10% + 0.3*15% = 11.5% -> 150000 * 1.115 = 167250
    assert infy["estimates"][0]["revenue"] == pytest.approx(167250.0, rel=1e-3)


def test_missing_fundamentals_returns_na_without_fabricating(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    config_path = tmp_path / "watchlist.json"
    config_path.write_text(
        json.dumps({"tickers": [{"ticker": "NOFUND", "name": "No Fundamentals", "sector": "Energy"}]}),
        encoding="utf-8",
    )
    data_dir = tmp_path / "data"
    manual_dir = data_dir / "forecasts" / "manual"
    manual_dir.mkdir(parents=True)

    monkeypatch.setattr(fetch_forecasts, "fetch_t2_consensus", lambda *a, **kw: None)
    monkeypatch.setattr(fetch_forecasts, "extract_trailing_fundamentals", lambda _t: None)

    payload = fetch_forecasts.run_fetch_forecasts(
        config_path=config_path, manual_dir=manual_dir, data_dir=data_dir
    )
    res = payload["tickers"]["NOFUND"]
    assert res["tier"] == "n/a"
    assert res["estimates"] == []
    assert res["implied_upside_pct"] is None
    assert res["freshness"] == "error"
    assert res["reason"]
