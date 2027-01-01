from __future__ import annotations

import argparse
import csv
import math
import re
from pathlib import Path
from statistics import median
from typing import Any

import pandas as pd
import requests
import yfinance as yf

from pipeline.common import (
    DATA_DIR,
    load_json_safe,
    now_ist_iso,
    pct_change,
    safe_float,
    update_meta,
    with_retries,
    write_json_atomic,
)
from pipeline.fetch_prices import load_watchlist_tickers

FISCAL_YEARS = ("FY27E", "FY28E", "FY29E")
MANUAL_DIR = DATA_DIR / "forecasts" / "manual"
CRORE = 1e7
DEFAULT_SECTOR_CAGR = 0.12
MIN_CAGR = -0.15
MAX_CAGR = 0.35


def _parse_optional_float(raw: str | None) -> float | None:
    if raw is None:
        return None
    cleaned = raw.replace(",", "").replace("₹", "").strip()
    if not cleaned or cleaned.lower() in {"na", "n/a", "null", "none", "-"}:
        return None
    try:
        val = float(cleaned)
        return None if (math.isnan(val) or math.isinf(val)) else round(val, 2)
    except ValueError:
        return None


def _compute_implied_upside(estimates: list[dict[str, Any]], ltp: float | None) -> float | None:
    if ltp is None or ltp <= 0:
        return None
    targets = [e.get("target_price") for e in estimates if e.get("target_price") is not None]
    if not targets:
        return None
    # Prefer the latest horizon target (e.g. FY28E/FY29E) or consensus target
    target = float(targets[-1])
    return pct_change(target, ltp)


def parse_manual_forecast_csv(
    ticker: str,
    csv_path: Path,
    ltp: float | None,
    fallback_as_of: str,
) -> dict[str, Any] | None:
    """Tier 1: Parse manual model CSV at data/forecasts/manual/<TICKER>.csv."""
    if not csv_path.exists():
        return None

    estimates: list[dict[str, Any]] = []
    latest_as_of: str | None = None

    with csv_path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        if not reader.fieldnames:
            return None
        for row in reader:
            fy = str(row.get("fiscal_year") or "").strip().upper()
            if not fy:
                continue
            row_as_of = str(row.get("as_of") or "").strip()
            if row_as_of:
                latest_as_of = row_as_of
            estimates.append(
                {
                    "fiscal_year": fy,
                    "revenue": _parse_optional_float(row.get("revenue")),
                    "ebitda": _parse_optional_float(row.get("ebitda")),
                    "pat": _parse_optional_float(row.get("pat")),
                    "eps": _parse_optional_float(row.get("eps")),
                    "target_price": _parse_optional_float(row.get("target_price")),
                    "note": (row.get("note") or "").strip() or None,
                }
            )

    if not estimates:
        return None

    as_of = latest_as_of or fallback_as_of
    return {
        "ticker": ticker,
        "tier": "T1",
        "confidence_label": "manual-model",
        "implied_upside_pct": _compute_implied_upside(estimates, ltp),
        "estimates": estimates,
        "source": f"manual:{csv_path.name}",
        "as_of": as_of,
        "freshness": "fresh",
        "reason": None,
    }


def _extract_yf_consensus(ticker: str) -> dict[str, Any] | None:
    """Fetch analyst consensus estimates & price target from yfinance (isolated)."""
    t = yf.Ticker(f"{ticker}.NS")
    rev_est = t.revenue_estimate
    eps_est = t.earnings_estimate
    targets = t.analyst_price_targets

    if rev_est is None or rev_est.empty or eps_est is None or eps_est.empty:
        return None

    target_mean = safe_float(targets.get("mean") if isinstance(targets, dict) else None)
    if target_mean is None and isinstance(targets, dict):
        target_mean = safe_float(targets.get("median"))

    def _row_val(df: pd.DataFrame, period: str, col: str) -> float | None:
        if period not in df.index or col not in df.columns:
            return None
        return safe_float(df.loc[period, col])

    rev_0y = _row_val(rev_est, "0y", "avg")
    rev_1y = _row_val(rev_est, "+1y", "avg")
    eps_0y = _row_val(eps_est, "0y", "avg")
    eps_1y = _row_val(eps_est, "+1y", "avg")

    if rev_0y is None and eps_0y is None:
        return None

    rev_0y_cr = round(rev_0y / CRORE, 2) if rev_0y is not None else None
    rev_1y_cr = round(rev_1y / CRORE, 2) if rev_1y is not None else None

    rev_g = None
    if rev_0y_cr and rev_1y_cr and rev_0y_cr > 0:
        rev_g = max(MIN_CAGR, min(MAX_CAGR, (rev_1y_cr / rev_0y_cr) - 1.0))
    eps_g = None
    if eps_0y and eps_1y and eps_0y > 0:
        eps_g = max(MIN_CAGR, min(MAX_CAGR, (eps_1y / eps_0y) - 1.0))

    rev_2y_cr = round(rev_1y_cr * (1.0 + rev_g), 2) if (rev_1y_cr is not None and rev_g is not None) else None
    eps_2y = round(eps_1y * (1.0 + eps_g), 2) if (eps_1y is not None and eps_g is not None) else None

    n_analysts = _row_val(eps_est, "+1y", "numberOfAnalysts") or _row_val(eps_est, "0y", "numberOfAnalysts")
    analyst_note = f"yfinance consensus ({int(n_analysts)} analysts)" if n_analysts else "yfinance consensus"

    return {
        "source": "yfinance-consensus",
        "estimates": [
            {
                "fiscal_year": FISCAL_YEARS[0],
                "revenue": rev_0y_cr,
                "ebitda": None,
                "pat": None,
                "eps": eps_0y,
                "target_price": None,
                "note": analyst_note,
            },
            {
                "fiscal_year": FISCAL_YEARS[1],
                "revenue": rev_1y_cr,
                "ebitda": None,
                "pat": None,
                "eps": eps_1y,
                "target_price": target_mean,
                "note": analyst_note,
            },
            {
                "fiscal_year": FISCAL_YEARS[2],
                "revenue": rev_2y_cr,
                "ebitda": None,
                "pat": None,
                "eps": eps_2y,
                # Analyst mean targets are ~12-month views, so they are not repeated for FY29E
                "target_price": None,
                "note": "FY29E extrapolated from +1y consensus growth",
            },
        ],
    }


def _scrape_screener_snapshot(ticker: str) -> dict[str, Any] | None:
    """Best-effort isolated Screener.in scraper for trailing financials / CAGR."""
    headers = {"User-Agent": "Mozilla/5.0 (compatible; PortfolioIntelBot/1.0)"}
    for suffix in ("consolidated/", ""):
        url = f"https://www.screener.in/company/{ticker}/{suffix}"
        resp = requests.get(url, timeout=10, headers=headers)
        if resp.status_code == 200 and "Profit &amp; Loss" in resp.text:
            match = re.search(r"Compounded Sales Growth.*?3 Years:\s*</td>\s*<td[^>]*>([-\d.]+)%", resp.text, re.S)
            if match:
                return {"sales_3y_cagr": float(match.group(1)) / 100.0, "source": "screener.in"}
    return None


def fetch_t2_consensus(ticker: str, ltp: float | None, as_of: str) -> dict[str, Any] | None:
    """Tier 2: Isolated best-effort consensus lookup (yfinance analyst estimates)."""
    try:
        raw = with_retries(lambda: _extract_yf_consensus(ticker), retries=1, delay_sec=0.5, timeout_sec=15.0)
    except Exception:  # noqa: BLE001
        raw = None

    if not raw:
        return None

    estimates = raw["estimates"]
    return {
        "ticker": ticker,
        "tier": "T2",
        "confidence_label": "consensus",
        "implied_upside_pct": _compute_implied_upside(estimates, ltp),
        "estimates": estimates,
        "source": raw["source"],
        "as_of": as_of,
        "freshness": "fresh",
        "reason": None,
    }


def _series_cagr(values_desc: list[float | None]) -> tuple[float | None, float | None]:
    """Compute CAGR from newest-first annual values (latest, oldest) returning (latest, cagr)."""
    clean = [(idx, v) for idx, v in enumerate(values_desc) if v is not None]
    if not clean:
        return None, None
    latest = clean[0][1]
    if len(clean) < 2:
        return latest, None
    oldest_idx, oldest = clean[-1]
    years = oldest_idx - clean[0][0]
    if years <= 0 or oldest is None or latest is None or oldest <= 0 or latest <= 0:
        return latest, None
    cagr = (latest / oldest) ** (1.0 / years) - 1.0
    return latest, max(MIN_CAGR, min(MAX_CAGR, cagr))


def extract_trailing_fundamentals(ticker: str) -> dict[str, Any] | None:
    """Extract trailing annual Revenue, EBITDA, PAT (INR Cr) and share count from yfinance."""
    def _call() -> dict[str, Any] | None:
        t = yf.Ticker(f"{ticker}.NS")
        inc = t.income_stmt
        if inc is None or inc.empty:
            return None

        cols = sorted(list(inc.columns), reverse=True)[:4]

        def _row_values(candidates: tuple[str, ...]) -> list[float | None]:
            for name in candidates:
                if name in inc.index:
                    vals: list[float | None] = []
                    for c in cols:
                        v = safe_float(inc.loc[name, c])
                        vals.append(round(v / CRORE, 2) if v is not None else None)
                    return vals
            return []

        rev_vals = _row_values(("Total Revenue", "Operating Revenue"))
        ebitda_vals = _row_values(("EBITDA", "Normalized EBITDA", "Operating Income"))
        pat_vals = _row_values(("Net Income", "Net Income Common Stockholders"))

        rev_latest, rev_cagr = _series_cagr(rev_vals)
        ebitda_latest, ebitda_cagr = _series_cagr(ebitda_vals)
        pat_latest, pat_cagr = _series_cagr(pat_vals)

        if rev_latest is None and pat_latest is None:
            return None

        shares_raw = None
        for share_row in ("Diluted Average Shares", "Basic Average Shares"):
            if share_row in inc.index and cols:
                shares_raw = safe_float(inc.loc[share_row, cols[0]])
                if shares_raw:
                    break
        if not shares_raw:
            try:
                shares_raw = safe_float(t.fast_info.get("shares"))
            except Exception:  # noqa: BLE001
                shares_raw = None

        shares_cr = round(shares_raw / CRORE, 4) if shares_raw and shares_raw > 0 else None

        return {
            "rev_latest": rev_latest,
            "rev_cagr": rev_cagr,
            "ebitda_latest": ebitda_latest,
            "ebitda_cagr": ebitda_cagr,
            "pat_latest": pat_latest,
            "pat_cagr": pat_cagr,
            "shares_cr": shares_cr,
        }

    return with_retries(_call, retries=1, delay_sec=0.5, timeout_sec=18.0)


def build_t3_forecast(
    ticker: str,
    sector: str,
    fundamentals: dict[str, Any] | None,
    sector_medians: dict[str, float],
    ltp: float | None,
    as_of: str,
) -> dict[str, Any]:
    """Tier 3: Trailing 3Y CAGR mean-reverted toward sector median (low confidence)."""
    if not fundamentals:
        return {
            "ticker": ticker,
            "tier": "n/a",
            "confidence_label": "unavailable",
            "implied_upside_pct": None,
            "estimates": [],
            "source": "yfinance-trailing-cagr",
            "as_of": as_of,
            "freshness": "error",
            "reason": "Insufficient trailing financial statements to build T3 forecast",
        }

    sec_g = sector_medians.get(sector, DEFAULT_SECTOR_CAGR)

    def _project_metric(latest: float | None, cagr: float | None) -> list[float | None]:
        if latest is None:
            return [None, None, None]
        base_g = cagr if cagr is not None else sec_g
        # Gradual mean-reversion weights toward sector median across FY27E -> FY28E -> FY29E
        weights = (0.70, 0.50, 0.30)
        out: list[float | None] = []
        val = latest
        for w in weights:
            g = max(MIN_CAGR, min(MAX_CAGR, w * base_g + (1.0 - w) * sec_g))
            val = val * (1.0 + g)
            out.append(round(val, 2))
        return out

    rev_proj = _project_metric(fundamentals.get("rev_latest"), fundamentals.get("rev_cagr"))
    ebitda_proj = _project_metric(fundamentals.get("ebitda_latest"), fundamentals.get("ebitda_cagr"))
    pat_proj = _project_metric(fundamentals.get("pat_latest"), fundamentals.get("pat_cagr"))
    shares_cr = fundamentals.get("shares_cr")

    trailing_pat = fundamentals.get("pat_latest")
    trailing_eps = (
        round(trailing_pat / shares_cr, 2)
        if (trailing_pat is not None and shares_cr and shares_cr > 0)
        else None
    )
    trailing_pe = (
        max(8.0, min(45.0, ltp / trailing_eps))
        if (ltp is not None and trailing_eps is not None and trailing_eps > 0)
        else None
    )

    estimates: list[dict[str, Any]] = []
    for idx, fy in enumerate(FISCAL_YEARS):
        pat_i = pat_proj[idx]
        eps_i = round(pat_i / shares_cr, 2) if (pat_i is not None and shares_cr and shares_cr > 0) else None
        target_i = (
            round(eps_i * trailing_pe, 2)
            if (idx >= 1 and eps_i is not None and eps_i > 0 and trailing_pe is not None)
            else None
        )
        estimates.append(
            {
                "fiscal_year": fy,
                "revenue": rev_proj[idx],
                "ebitda": ebitda_proj[idx],
                "pat": pat_i,
                "eps": eps_i,
                "target_price": target_i,
                "note": f"Mean-reverted toward {sector} median ({sec_g * 100:.1f}%)",
            }
        )

    return {
        "ticker": ticker,
        "tier": "T3",
        "confidence_label": "model-generated, low confidence",
        "implied_upside_pct": _compute_implied_upside(estimates, ltp),
        "estimates": estimates,
        "source": "trailing-3y-cagr-mean-reversion",
        "as_of": as_of,
        "freshness": "fresh",
        "reason": None,
    }


def run_fetch_forecasts(
    *,
    config_path: Path | None = None,
    manual_dir: Path | None = None,
    data_dir: Path = DATA_DIR,
) -> dict[str, Any]:
    """Generate FY27E-FY29E forecasts per ticker using T1 -> T2 -> T3 hierarchy."""
    as_of = now_ist_iso()
    out_path = data_dir / "forecasts.json"
    manual_root = manual_dir or (data_dir / "forecasts" / "manual")
    prices_data = load_json_safe(data_dir / "prices.json", {"items": {}})
    price_items = prices_data.get("items", {}) if isinstance(prices_data, dict) else {}
    existing = load_json_safe(out_path, {"tickers": {}})
    previous_tickers = existing.get("tickers", {}) if isinstance(existing, dict) else {}

    watchlist = load_watchlist_tickers(config_path)
    results: dict[str, Any] = {}
    t3_candidates: list[dict[str, str]] = []
    errors: list[str] = []

    for entry in watchlist:
        ticker = entry["ticker"]
        ltp = safe_float((price_items.get(ticker) or {}).get("ltp"))

        # Tier 1: Manual CSV
        try:
            t1 = parse_manual_forecast_csv(ticker, manual_root / f"{ticker}.csv", ltp, as_of)
            if t1 is not None:
                results[ticker] = t1
                continue
        except Exception as exc:  # noqa: BLE001
            errors.append(f"{ticker} T1: {exc.__class__.__name__}")

        # Tier 2: Consensus (isolated)
        t2 = fetch_t2_consensus(ticker, ltp, as_of)
        if t2 is not None:
            results[ticker] = t2
            continue

        # Defer Tier 3 so we can compute watchlist sector medians across all fundamentals
        t3_candidates.append(entry)

    # Fetch trailing fundamentals for T3 candidates (and optionally reuse for sector medians)
    trailing_by_ticker: dict[str, dict[str, Any] | None] = {}
    sector_cagrs: dict[str, list[float]] = {}
    all_cagrs: list[float] = []

    for entry in t3_candidates:
        ticker = entry["ticker"]
        sector = entry["sector"]
        try:
            fund = extract_trailing_fundamentals(ticker)
        except Exception as exc:  # noqa: BLE001
            errors.append(f"{ticker} T3: {exc.__class__.__name__}")
            fund = None
        trailing_by_ticker[ticker] = fund
        if fund:
            g = fund.get("pat_cagr") if fund.get("pat_cagr") is not None else fund.get("rev_cagr")
            if g is not None:
                sector_cagrs.setdefault(sector, []).append(float(g))
                all_cagrs.append(float(g))

    overall_median = float(median(all_cagrs)) if all_cagrs else DEFAULT_SECTOR_CAGR
    sector_medians = {
        sec: (float(median(vals)) if len(vals) >= 2 else overall_median)
        for sec, vals in sector_cagrs.items()
    }

    for entry in t3_candidates:
        ticker = entry["ticker"]
        sector = entry["sector"]
        ltp = safe_float((price_items.get(ticker) or {}).get("ltp"))
        t3 = build_t3_forecast(
            ticker,
            sector,
            trailing_by_ticker.get(ticker),
            sector_medians,
            ltp,
            as_of,
        )
        if t3["tier"] == "n/a":
            prev = previous_tickers.get(ticker)
            if isinstance(prev, dict) and prev.get("estimates"):
                retained = dict(prev)
                retained["freshness"] = "stale"
                retained["reason"] = "Fallback to previous forecast snapshot"
                results[ticker] = retained
                continue
        results[ticker] = t3

    fresh_count = sum(1 for v in results.values() if v.get("freshness") == "fresh")
    overall_freshness = "fresh" if fresh_count > 0 else "stale"
    reason = "; ".join(errors[:3]) if errors else None

    payload = {
        "source": "forecast-engine-t1-t2-t3",
        "as_of": as_of,
        "freshness": overall_freshness,
        "tickers": results,
    }
    write_json_atomic(out_path, payload)
    update_meta(
        "forecasts",
        source="forecast-engine-t1-t2-t3",
        as_of=as_of,
        freshness=overall_freshness,
        count=len(results),
        reason=reason,
        data_dir=data_dir,
    )
    return payload


def main() -> None:
    parser = argparse.ArgumentParser(description="Build 3-year tiered equity forecasts (T1/T2/T3).")
    parser.add_argument("--config", type=Path, default=None, help="Path to watchlist.json")
    parser.add_argument("--manual-dir", type=Path, default=None, help="Manual forecast CSV folder")
    parser.add_argument("--data-dir", type=Path, default=DATA_DIR, help="Output data directory")
    args = parser.parse_args()
    result = run_fetch_forecasts(
        config_path=args.config,
        manual_dir=args.manual_dir,
        data_dir=args.data_dir,
    )
    tiers = {}
    for v in result["tickers"].values():
        tiers[v["tier"]] = tiers.get(v["tier"], 0) + 1
    print(f"forecasts: {len(result['tickers'])} tickers, tiers={tiers}")


if __name__ == "__main__":
    main()
