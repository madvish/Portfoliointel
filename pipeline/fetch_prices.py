from __future__ import annotations

import argparse
from pathlib import Path
from typing import Any

import pandas as pd

from pipeline.common import (
    CONFIG_DIR,
    DATA_DIR,
    fallback_entry,
    fetch_yf_history,
    fetch_yf_market_cap_cr,
    load_json_safe,
    now_ist_iso,
    pct_change,
    safe_float,
    update_meta,
    write_json_atomic,
)

# AMFI-style semi-annual Indian equity market-cap cutoffs in INR Crores
# (approx 100th stock ~₹1,05,000 Cr; 250th stock ~₹33,500 Cr).
AMFI_LARGE_CAP_MIN_CR = 105_000.0
AMFI_MID_CAP_MIN_CR = 33_500.0
SMALL_CAP_MIN_CR = 2_500.0


def classify_market_cap_bucket(market_cap_cr: float | None) -> str:
    """Classify INR crore market capitalization into Large/Mid/Small/Micro/Unknown."""
    if market_cap_cr is None or market_cap_cr <= 0:
        return "Unknown"
    if market_cap_cr >= AMFI_LARGE_CAP_MIN_CR:
        return "Large"
    if market_cap_cr >= AMFI_MID_CAP_MIN_CR:
        return "Mid"
    if market_cap_cr >= SMALL_CAP_MIN_CR:
        return "Small"
    return "Micro"


def load_watchlist_tickers(config_path: Path | None = None) -> list[dict[str, str]]:
    """Read watchlist tickers from config/watchlist.json (tickers only, never holdings)."""
    path = config_path or (CONFIG_DIR / "watchlist.json")
    raw = load_json_safe(path, {"tickers": []})
    entries = raw.get("tickers", []) if isinstance(raw, dict) else []
    normalized: list[dict[str, str]] = []
    seen: set[str] = set()

    for entry in entries:
        if isinstance(entry, str):
            ticker = entry.strip().upper()
            name = ticker
            sector = "n/a"
        elif isinstance(entry, dict):
            ticker = str(entry.get("ticker", "")).strip().upper()
            name = str(entry.get("name", ticker)).strip() or ticker
            sector = str(entry.get("sector", "n/a")).strip() or "n/a"
        else:
            continue

        if not ticker or ticker in seen:
            continue
        seen.add(ticker)
        normalized.append({"ticker": ticker, "name": name, "sector": sector})

    return normalized


def _empty_price_item(ticker: str, as_of: str, reason: str) -> dict[str, Any]:
    return {
        "ticker": ticker,
        "symbol": f"{ticker}.NS",
        "ltp": None,
        "day_change_pct": None,
        "high_52w": None,
        "low_52w": None,
        "market_cap_cr": None,
        "market_cap_bucket": "Unknown",
        "history_1y": [],
        "source": "yfinance",
        "as_of": as_of,
        "freshness": "error",
        "reason": reason,
    }


def build_price_item(
    ticker: str,
    hist: pd.DataFrame,
    as_of: str,
    *,
    market_cap_cr: float | None = None,
) -> dict[str, Any]:
    """Convert 1y OHLCV DataFrame into a typed PriceItem payload."""
    if hist is None or hist.empty or "Close" not in hist.columns:
        return _empty_price_item(ticker, as_of, "Empty price history returned by yfinance")

    clean = hist.dropna(subset=["Close"]).copy()
    if clean.empty:
        return _empty_price_item(ticker, as_of, "No valid close prices in 1y window")

    closes = clean["Close"].tolist()
    ltp = safe_float(closes[-1])
    prev_close = safe_float(closes[-2]) if len(closes) >= 2 else None
    day_change_pct = pct_change(ltp, prev_close)

    high_series = clean["High"].dropna() if "High" in clean.columns else clean["Close"]
    low_series = clean["Low"].dropna() if "Low" in clean.columns else clean["Close"]
    high_52w = safe_float(high_series.max()) if not high_series.empty else None
    low_52w = safe_float(low_series.min()) if not low_series.empty else None

    history_1y: list[dict[str, Any]] = []
    for idx, row in clean.iterrows():
        close_val = safe_float(row["Close"])
        if close_val is None:
            continue
        date_str = idx.strftime("%Y-%m-%d") if hasattr(idx, "strftime") else str(idx)[:10]
        history_1y.append({"date": date_str, "close": close_val})

    avg_turnover_cr_20d: float | None = None
    if "Volume" in clean.columns:
        recent = clean.tail(20)
        turnovers = [
            float(r["Close"]) * float(r["Volume"]) / 1e7
            for _, r in recent.iterrows()
            if safe_float(r["Close"]) is not None and safe_float(r["Volume"]) is not None and float(r["Volume"]) > 0
        ]
        if turnovers:
            avg_turnover_cr_20d = round(sum(turnovers) / len(turnovers), 2)

    return {
        "ticker": ticker,
        "symbol": f"{ticker}.NS",
        "ltp": ltp,
        "day_change_pct": day_change_pct,
        "high_52w": high_52w,
        "low_52w": low_52w,
        "avg_turnover_cr_20d": avg_turnover_cr_20d,
        "market_cap_cr": market_cap_cr,
        "market_cap_bucket": classify_market_cap_bucket(market_cap_cr),
        "history_1y": history_1y,
        "source": "yfinance",
        "as_of": as_of,
        "freshness": "fresh" if ltp is not None else "error",
        "reason": None if ltp is not None else "Latest close was NaN",
    }


def run_fetch_prices(
    *,
    config_path: Path | None = None,
    data_dir: Path = DATA_DIR,
) -> dict[str, Any]:
    """Fetch NSE equity prices for watchlist tickers and write data/prices.json."""
    as_of = now_ist_iso()
    prices_path = data_dir / "prices.json"
    existing = load_json_safe(prices_path, {"items": {}})
    previous_items = existing.get("items", {}) if isinstance(existing, dict) else {}

    watchlist = load_watchlist_tickers(config_path)
    items: dict[str, Any] = {}
    fresh_count = 0
    errors: list[str] = []

    for entry in watchlist:
        ticker = entry["ticker"]
        symbol = f"{ticker}.NS"
        try:
            hist = fetch_yf_history(symbol)
            mcap_cr = fetch_yf_market_cap_cr(symbol)
            if mcap_cr is None and isinstance(previous_items.get(ticker), dict):
                prev_mcap = safe_float(previous_items[ticker].get("market_cap_cr"))
                if prev_mcap and prev_mcap > 0:
                    mcap_cr = prev_mcap
            item = build_price_item(ticker, hist, as_of, market_cap_cr=mcap_cr)
            if item["freshness"] == "fresh":
                fresh_count += 1
            elif item.get("reason"):
                errors.append(f"{ticker}: {item['reason']}")
            items[ticker] = item
        except Exception as exc:  # noqa: BLE001
            err_msg = str(exc) or exc.__class__.__name__
            errors.append(f"{ticker}: {err_msg}")
            items[ticker] = fallback_entry(
                ticker,
                previous_items,
                "ltp",
                err_msg,
                _empty_price_item(ticker, as_of, err_msg),
            )

    if not watchlist:
        overall_freshness = "stale"
        reason: str | None = "Watchlist is empty"
    elif fresh_count > 0:
        overall_freshness = "fresh"
        reason = "; ".join(errors[:3]) if errors else None
    else:
        overall_freshness = "stale"
        reason = "; ".join(errors[:3]) if errors else "No fresh tickers fetched"

    payload = {
        "source": "yfinance",
        "as_of": as_of,
        "freshness": overall_freshness,
        "items": items,
    }
    write_json_atomic(prices_path, payload)
    update_meta(
        "prices",
        source="yfinance",
        as_of=as_of,
        freshness=overall_freshness,
        count=len(items),
        reason=reason,
        data_dir=data_dir,
    )
    return payload


def main() -> None:
    parser = argparse.ArgumentParser(description="Fetch NSE equity prices via yfinance.")
    parser.add_argument("--config", type=Path, default=None, help="Path to watchlist.json")
    parser.add_argument("--data-dir", type=Path, default=DATA_DIR, help="Output data directory")
    args = parser.parse_args()
    result = run_fetch_prices(config_path=args.config, data_dir=args.data_dir)
    print(f"prices: {len(result['items'])} tickers, freshness={result['freshness']}")


if __name__ == "__main__":
    main()
