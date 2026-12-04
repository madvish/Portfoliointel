from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pandas as pd
import pytest

from pipeline import fetch_macro, fetch_prices


def _make_ohlcv(closes: list[float]) -> pd.DataFrame:
    dates = pd.date_range("2026-01-01", periods=len(closes), freq="B")
    return pd.DataFrame(
        {
            "Open": closes,
            "High": [c + 10.0 for c in closes],
            "Low": [c - 10.0 for c in closes],
            "Close": closes,
            "Volume": [100000 for _ in closes],
        },
        index=dates,
    )


def test_fetch_prices_writes_data_and_isolates_failures(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    config_path = tmp_path / "watchlist.json"
    config_path.write_text(
        json.dumps(
            {
                "tickers": [
                    {"ticker": "INFY", "name": "Infosys", "sector": "IT Services"},
                    {"ticker": "TCS", "name": "TCS", "sector": "IT Services"},
                ]
            }
        ),
        encoding="utf-8",
    )
    data_dir = tmp_path / "data"
    data_dir.mkdir()
    # Seed previous good snapshot for TCS so fallback can retain it
    (data_dir / "prices.json").write_text(
        json.dumps(
            {
                "source": "yfinance",
                "as_of": "2026-12-02T15:30:00+05:30",
                "freshness": "fresh",
                "items": {
                    "TCS": {
                        "ticker": "TCS",
                        "symbol": "TCS.NS",
                        "ltp": 4000.0,
                        "day_change_pct": 0.5,
                        "high_52w": 4300.0,
                        "low_52w": 3500.0,
                        "history_1y": [{"date": "2026-12-02", "close": 4000.0}],
                        "source": "yfinance",
                        "as_of": "2026-12-02T15:30:00+05:30",
                        "freshness": "fresh",
                    }
                },
            }
        ),
        encoding="utf-8",
    )

    def fake_hist(symbol: str, **_kwargs: Any) -> pd.DataFrame:
        if symbol == "INFY.NS":
            return _make_ohlcv([1500.0, 1530.0])
        raise RuntimeError("upstream timeout")

    monkeypatch.setattr(fetch_prices, "fetch_yf_history", fake_hist)
    monkeypatch.setattr(
        fetch_prices,
        "fetch_yf_market_cap_cr",
        lambda sym: 620000.0 if sym == "INFY.NS" else None,
    )
    monkeypatch.setattr(
        fetch_prices,
        "fetch_yf_metadata",
        lambda sym: (
            {
                "market_cap_cr": 620000.0,
                "name": "Infosys Ltd",
                "raw_sector": "Technology",
                "raw_industry": "Information Technology Services",
            }
            if sym == "INFY.NS"
            else {"market_cap_cr": None, "name": None, "raw_sector": None, "raw_industry": None}
        ),
    )

    payload = fetch_prices.run_fetch_prices(config_path=config_path, data_dir=data_dir)
    assert payload["freshness"] == "fresh"
    assert payload["as_of"].endswith("+05:30")

    infy = payload["items"]["INFY"]
    assert infy["ltp"] == 1530.0
    assert infy["day_change_pct"] == 2.0
    assert infy["high_52w"] == 1540.0
    assert infy["low_52w"] == 1490.0
    assert infy["market_cap_cr"] == 620000.0
    assert infy["market_cap_bucket"] == "Large"
    assert infy["name"] == "Infosys Ltd"
    assert infy["sector"] == "IT Services"
    assert infy["freshness"] == "fresh"

    assert fetch_prices.normalize_sector("Consumer Cyclical", "Apparel Retail") == "Consumer Discretionary"
    assert fetch_prices.normalize_sector("Basic Materials", "Specialty Chemicals") == "Chemicals"
    assert fetch_prices.normalize_sector("Basic Materials", "Aluminum") == "Metals"
    assert fetch_prices.classify_market_cap_bucket(55000.0) == "Mid"
    assert fetch_prices.classify_market_cap_bucket(20000.0) == "Small"
    assert fetch_prices.classify_market_cap_bucket(1500.0) == "Micro"
    assert fetch_prices.classify_market_cap_bucket(None) == "Unknown"

    tcs = payload["items"]["TCS"]
    assert tcs["ltp"] == 4000.0
    assert tcs["freshness"] == "stale"
    assert "Fallback" in tcs["reason"]

    meta = json.loads((data_dir / "meta.json").read_text(encoding="utf-8"))
    assert meta["datasets"]["prices"]["count"] == 2
    assert meta["datasets"]["prices"]["freshness"] == "fresh"


def test_fetch_macro_handles_optional_fred_and_failures(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    data_dir = tmp_path / "data"
    data_dir.mkdir()

    def fake_hist(symbol: str, **_kwargs: Any) -> pd.DataFrame:
        if symbol == "^NSEI":
            closes = [22000.0 + i * 10.0 for i in range(35)]
            return _make_ohlcv(closes)
        if symbol == "^INDIAVIX":
            return pd.DataFrame()
        raise RuntimeError("network error")

    monkeypatch.setattr(fetch_macro, "fetch_yf_history", fake_hist)
    monkeypatch.delenv("FRED_API_KEY", raising=False)

    payload = fetch_macro.run_fetch_macro(data_dir=data_dir)
    assert payload["source"] == "yfinance"
    assert payload["freshness"] == "fresh"
    assert len(payload["series"]) == len(fetch_macro.MACRO_SYMBOLS)

    nsei = payload["series"]["^NSEI"]
    assert nsei["last"] == 22340.0
    assert nsei["freshness"] == "fresh"
    assert len(nsei["sparkline"]) == 30
    assert len(nsei["sparkline_1y"]) == 35
    assert nsei["change_1d_pct"] is not None
    assert nsei["change_1m_pct"] is not None
    assert nsei["change_1y_pct"] is not None

    vix = payload["series"]["^INDIAVIX"]
    assert vix["last"] is None
    assert vix["freshness"] == "error"
    assert vix["reason"]


def test_fetch_macro_uses_fred_when_key_set(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    data_dir = tmp_path / "data"
    data_dir.mkdir()

    monkeypatch.setattr(
        fetch_macro,
        "fetch_yf_history",
        lambda _sym, **_kw: _make_ohlcv([100.0, 102.0]),
    )
    monkeypatch.setenv("FRED_API_KEY", "secret-test-key")

    class FakeResp:
        def raise_for_status(self) -> None:
            return None

        def json(self) -> dict[str, Any]:
            return {
                "observations": [
                    {"value": "4.50"},
                    {"value": "4.33"},
                    {"value": "."},
                ]
            }

    monkeypatch.setattr(fetch_macro.requests, "get", lambda *a, **kw: FakeResp())

    payload = fetch_macro.run_fetch_macro(data_dir=data_dir)
    assert payload["source"] == "yfinance+fred"
    assert "FRED:DFF" in payload["series"]
    assert payload["series"]["FRED:DFF"]["last"] == 4.5
    raw_written = (data_dir / "macro.json").read_text(encoding="utf-8")
    assert "secret-test-key" not in raw_written


def test_fetch_prices_preserves_cache_on_empty_history(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    config_path = tmp_path / "watchlist.json"
    config_path.write_text(json.dumps({"tickers": [{"ticker": "BEL", "name": "BEL", "sector": "Industrials"}]}), encoding="utf-8")
    data_dir = tmp_path / "data"
    data_dir.mkdir()
    (data_dir / "prices.json").write_text(
        json.dumps({
            "source": "yfinance",
            "as_of": "2026-12-04T13:42:10+05:30",
            "freshness": "fresh",
            "items": {"BEL": {"ticker": "BEL", "symbol": "BEL.NS", "ltp": 419.8, "freshness": "fresh"}},
        }),
        encoding="utf-8",
    )
    monkeypatch.setattr(fetch_prices, "fetch_yf_history", lambda *_a, **_kw: pd.DataFrame())
    monkeypatch.setattr(fetch_prices, "fetch_yf_metadata", lambda *_a, **_kw: {"market_cap_cr": None, "name": None, "raw_sector": None, "raw_industry": None})
    monkeypatch.setattr(fetch_prices, "fetch_yf_market_cap_cr", lambda *_a, **_kw: None)

    payload = fetch_prices.run_fetch_prices(config_path=config_path, data_dir=data_dir)
    assert payload["items"]["BEL"]["ltp"] == 419.8
    assert payload["items"]["BEL"]["freshness"] == "stale"
