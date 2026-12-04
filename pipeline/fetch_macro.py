from __future__ import annotations

import argparse
import math
import os
from pathlib import Path
from typing import Any

import requests

from pipeline.common import (
    DATA_DIR,
    fallback_entry,
    fetch_yf_history,
    load_json_safe,
    now_ist_iso,
    pct_change,
    safe_float,
    update_meta,
    with_retries,
    write_json_atomic,
)

MACRO_SYMBOLS: list[tuple[str, str]] = [
    ("^NSEI", "Nifty 50"),
    ("^BSESN", "BSE Sensex"),
    ("^INDIAVIX", "India VIX"),
    ("^GSPC", "S&P 500"),
    ("^IXIC", "Nasdaq Composite"),
    ("DX-Y.NYB", "US Dollar Index (DXY)"),
    ("^TNX", "US 10Y Yield"),
    ("BZ=F", "Brent Crude"),
    ("GC=F", "Gold"),
    ("USDINR=X", "USD / INR"),
]

FRED_SERIES: list[tuple[str, str]] = [
    ("DFF", "Fed Funds Effective Rate"),
    ("DGS10", "US 10Y Treasury (FRED)"),
]


def _empty_macro_item(symbol: str, label: str, source: str, as_of: str, reason: str) -> dict[str, Any]:
    return {
        "symbol": symbol,
        "label": label,
        "last": None,
        "change_1d_pct": None,
        "change_1m_pct": None,
        "change_1y_pct": None,
        "sparkline": [],
        "sparkline_1y": [],
        "source": source,
        "as_of": as_of,
        "freshness": "error",
        "reason": reason,
    }


def build_macro_series_item(
    symbol: str,
    label: str,
    closes: list[float],
    as_of: str,
    source: str,
) -> dict[str, Any]:
    """Build a MacroSeriesItem with 1d/1m/1y percentage changes, 30-point sparkline, and 1y series."""
    valid = [round(float(x), 2) for x in closes if x is not None and not math.isnan(float(x))]
    if not valid:
        return _empty_macro_item(
            symbol, label, source, as_of, f"No valid observations returned by {source}"
        )

    last = valid[-1]
    prev_1d = valid[-2] if len(valid) >= 2 else None
    prev_1m = valid[-22] if len(valid) >= 22 else valid[0] if len(valid) >= 2 else None
    prev_1y = valid[0] if len(valid) >= 2 else None

    return {
        "symbol": symbol,
        "label": label,
        "last": last,
        "change_1d_pct": pct_change(last, prev_1d),
        "change_1m_pct": pct_change(last, prev_1m),
        "change_1y_pct": pct_change(last, prev_1y),
        "sparkline": valid[-30:],
        "sparkline_1y": valid,
        "source": source,
        "as_of": as_of,
        "freshness": "fresh",
        "reason": None,
    }


def _fetch_fred_series(series_id: str, label: str, api_key: str, as_of: str) -> dict[str, Any]:
    url = "https://api.stlouisfed.org/fred/series/observations"
    params = {
        "series_id": series_id,
        "api_key": api_key,
        "file_type": "json",
        "sort_order": "desc",
        "limit": "260",
    }

    def _call() -> dict[str, Any]:
        resp = requests.get(url, params=params, timeout=15)
        resp.raise_for_status()
        return resp.json()

    data = with_retries(_call, retries=1, delay_sec=1.0, timeout_sec=18.0)
    observations = data.get("observations", [])
    closes: list[float] = []
    for obs in reversed(observations):
        raw_val = obs.get("value")
        if raw_val in (None, ".", ""):
            continue
        try:
            closes.append(float(raw_val))
        except (TypeError, ValueError):
            continue

    return build_macro_series_item(f"FRED:{series_id}", label, closes, as_of, "fred")


def run_fetch_macro(*, data_dir: Path = DATA_DIR) -> dict[str, Any]:
    """Fetch global/Indian macro benchmarks (yfinance + optional FRED) into data/macro.json."""
    as_of = now_ist_iso()
    macro_path = data_dir / "macro.json"
    existing = load_json_safe(macro_path, {"series": {}})
    previous_series = existing.get("series", {}) if isinstance(existing, dict) else {}

    series: dict[str, Any] = {}
    fresh_count = 0
    errors: list[str] = []

    for symbol, label in MACRO_SYMBOLS:
        try:
            hist = fetch_yf_history(symbol)
            closes = (
                [v for v in (safe_float(x) for x in hist["Close"].dropna().tolist()) if v is not None]
                if hist is not None and not hist.empty and "Close" in hist.columns
                else []
            )
            item = build_macro_series_item(symbol, label, closes, as_of, "yfinance")
            if symbol == "^NSEI" and hist is not None and not hist.empty and "Close" in hist.columns:
                history_1y: list[dict[str, Any]] = []
                for idx, val in hist["Close"].dropna().items():
                    c = safe_float(val)
                    if c is None:
                        continue
                    date_str = idx.strftime("%Y-%m-%d") if hasattr(idx, "strftime") else str(idx)[:10]
                    history_1y.append({"date": date_str, "close": c})
                item["history_1y"] = history_1y
            if item["freshness"] == "fresh":
                fresh_count += 1
                series[symbol] = item
            else:
                reason_msg = item.get("reason") or "No valid observations"
                errors.append(f"{symbol}: {reason_msg}")
                series[symbol] = fallback_entry(
                    symbol,
                    previous_series,
                    "last",
                    reason_msg,
                    item,
                )
        except Exception as exc:  # noqa: BLE001
            err_msg = str(exc) or exc.__class__.__name__
            errors.append(f"{symbol}: {err_msg}")
            series[symbol] = fallback_entry(
                symbol,
                previous_series,
                "last",
                err_msg,
                _empty_macro_item(symbol, label, "yfinance", as_of, err_msg),
            )

    fred_api_key = os.environ.get("FRED_API_KEY", "").strip()
    if fred_api_key:
        for series_id, label in FRED_SERIES:
            key_name = f"FRED:{series_id}"
            try:
                item = _fetch_fred_series(series_id, label, fred_api_key, as_of)
                if item["freshness"] == "fresh":
                    fresh_count += 1
                series[key_name] = item
            except Exception as exc:  # noqa: BLE001
                err_msg = exc.__class__.__name__
                errors.append(f"{key_name}: {err_msg}")
                series[key_name] = fallback_entry(
                    key_name,
                    previous_series,
                    "last",
                    err_msg,
                    _empty_macro_item(key_name, label, "fred", as_of, err_msg),
                )

    overall_freshness = "fresh" if fresh_count > 0 else "stale"
    reason = "; ".join(errors[:3]) if errors else None
    source_summary = "yfinance+fred" if fred_api_key else "yfinance"

    payload = {
        "source": source_summary,
        "as_of": as_of,
        "freshness": overall_freshness,
        "series": series,
    }
    write_json_atomic(macro_path, payload)
    update_meta(
        "macro",
        source=source_summary,
        as_of=as_of,
        freshness=overall_freshness,
        count=len(series),
        reason=reason,
        data_dir=data_dir,
    )
    return payload


def main() -> None:
    parser = argparse.ArgumentParser(description="Fetch global and Indian macro cues.")
    parser.add_argument("--data-dir", type=Path, default=DATA_DIR, help="Output data directory")
    args = parser.parse_args()
    result = run_fetch_macro(data_dir=args.data_dir)
    print(f"macro: {len(result['series'])} series, freshness={result['freshness']}")


if __name__ == "__main__":
    main()
