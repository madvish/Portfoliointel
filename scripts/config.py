"""Configuration, market symbol definitions, scoring rules, and pluggable adapters
for the static Morning Analyst Brief generator.
"""
from __future__ import annotations

from datetime import datetime
import json
import os
from pathlib import Path
from typing import Any

import requests

ROOT_DIR = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT_DIR / "data"
SCRIPTS_DIR = Path(__file__).resolve().parent

SCHEMA_VERSION = "2.0.0"

# Groq OpenAI-compatible API settings (key read exclusively from GROQ_API_KEY env var).
# Always verify active model IDs against the Groq Console if deprecations occur.
GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions"
GROQ_MODEL = "llama-3.3-70b-versatile"
GROQ_TEMPERATURE = 0.1
GROQ_TIMEOUT_SEC = 25.0
GROQ_MAX_RETRIES = 1

# Apify API settings (token read exclusively from APIFY_API_TOKEN env var).
APIFY_BASE_URL = "https://api.apify.com/v2"
APIFY_NSE_FLOWS_ACTOR = "cspnair~Indian-algo-trading-data"
APIFY_INDIA_MARKET_ACTOR = "apiguruu~india-stock-market-api"
APIFY_TIMEOUT_SEC = 60.0

# Signal arrow threshold: +/-0.1%
SIGNAL_FLAT_BAND_PCT = 0.1

# Covered equity sectors for Groq Call 2 narrative & sector sentiment breakdown
ALLOWED_SECTORS = ("it", "chemicals", "healthcare", "energy")
SECTOR_DISPLAY_NAMES = {
    "it": "IT Services",
    "chemicals": "Chemicals",
    "healthcare": "Healthcare",
    "energy": "Energy",
}

# Market benchmarks fetched via yfinance (change symbols here without touching pipeline logic)
MARKET_SYMBOLS: list[dict[str, str]] = [
    {"id": "^NSEI", "label": "Nifty 50", "group": "India Equities", "unit": "%"},
    {"id": "^BSESN", "label": "Sensex", "group": "India Equities", "unit": "%"},
    {"id": "^NSEBANK", "label": "Bank Nifty", "group": "India Equities", "unit": "%"},
    {"id": "^INDIAVIX", "label": "India VIX", "group": "India Volatility", "unit": "%"},
    {"id": "^GSPC", "label": "S&P 500", "group": "Global Equities", "unit": "%"},
    {"id": "^IXIC", "label": "Nasdaq Composite", "group": "Global Equities", "unit": "%"},
    {"id": "DX-Y.NYB", "label": "DXY", "group": "FX & Dollar", "unit": "%"},
    {"id": "^TNX", "label": "US 10Y", "group": "Rates", "unit": "bps"},
    {"id": "BZ=F", "label": "Brent Crude", "group": "Commodities", "unit": "%"},
    {"id": "GC=F", "label": "Gold", "group": "Commodities", "unit": "%"},
    {"id": "USDINR=X", "label": "USD / INR", "group": "FX & Dollar", "unit": "%"},
]

# Verified public RSS feeds (no bot-blocked scraping)
RSS_FEEDS: list[dict[str, str]] = [
    {
        "source": "ET Markets",
        "url": "https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms",
    },
    {
        "source": "Moneycontrol",
        "url": "https://www.moneycontrol.com/rss/marketreports.xml",
    },
    {
        "source": "Livemint",
        "url": "https://www.livemint.com/rss/markets",
    },
    {
        "source": "Google News Business (IN)",
        "url": "https://news.google.com/rss/headlines/section/topic/BUSINESS?hl=en-IN&gl=IN&ceid=IN:en",
    },
]

MAX_HEADLINES = 30
HEADLINE_LOOKBACK_HOURS = 24
MAX_HEADLINES_FOR_NARRATIVE = 15

# NSE market holidays (YYYY-MM-DD in IST) skipped cleanly by scheduled GitHub Action.
# Known simplification: skips US/India cross-market calendar alignment edge cases on mixed holidays.
INDIA_HOLIDAYS: set[str] = {
    "2026-01-26",
    "2026-03-03",
    "2026-03-26",
    "2026-03-31",
    "2026-04-03",
    "2026-04-14",
    "2026-05-01",
    "2026-05-28",
    "2026-06-26",
    "2026-09-14",
    "2026-10-02",
    "2026-10-20",
    "2026-11-10",
    "2026-11-24",
    "2026-12-25",
}

# Single source of truth for Regime Scoring (mirrored identically in web/src/lib/analytics/morningBriefRegime.ts)
FACTOR_SCORE_MAP: dict[str, dict[str, int]] = {
    "nifty_trend": {"above_200dma": 1, "mixed": 0, "below_200dma": -1, "unknown": 0},
    "vix": {"falling": 1, "flat": 0, "rising": -1, "unknown": 0},
    "dxy_us10y": {"both_falling": 1, "mixed": 0, "both_rising": -1, "unknown": 0},
    "brent": {"falling": 1, "flat": 0, "rising": -1, "unknown": 0},
    "inr": {"appreciating": 1, "stable": 0, "depreciating": -1, "unknown": 0},
    "fii": {"net_buyer": 1, "mixed": 0, "net_seller_3d": -1, "unknown": 0},
    "gold_vs_equity": {"gold_down_equity_up": 1, "flat": 0, "gold_up_equity_down": -1, "unknown": 0},
}

REGIME_THRESHOLDS = {
    "risk_on_min": 4,
    "risk_off_max": -3,
}


def score_regime_from_inputs(score_inputs: dict[str, Any]) -> dict[str, Any]:
    """Deterministic +1 / 0 / -1 factor scorecard & overall regime classification."""
    scores: dict[str, int] = {}
    for factor, mapping in FACTOR_SCORE_MAP.items():
        label = str(score_inputs.get(factor, "unknown") or "unknown")
        scores[factor] = mapping.get(label, 0)

    total = sum(scores.values())
    if total >= REGIME_THRESHOLDS["risk_on_min"]:
        tag = "Risk-On"
    elif total <= REGIME_THRESHOLDS["risk_off_max"]:
        tag = "Risk-Off"
    else:
        tag = "Neutral/Transition"

    return {"tag": tag, "total": total, "scores": scores}


# ---------------------------------------------------------------------------
# Pluggable Data Adapters (Apify-backed when APIFY_API_TOKEN env var is set)
# Documented in README.md — token read strictly from os.environ.
# ---------------------------------------------------------------------------

def _apify_run_sync(
    actor_id: str,
    run_input: dict[str, Any],
    timeout: float = APIFY_TIMEOUT_SEC,
) -> list[dict[str, Any]] | None:
    """Execute an Apify actor synchronously and return dataset items, or None on missing key/error."""
    token = os.environ.get("APIFY_API_TOKEN", "").strip()
    if not token:
        return None
    url = f"{APIFY_BASE_URL}/acts/{actor_id}/run-sync-get-dataset-items"
    try:
        resp = requests.post(
            url,
            headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
            json=run_input,
            timeout=timeout,
        )
        if not resp.ok:
            return None
        payload = resp.json()
        if isinstance(payload, list):
            return [row for row in payload if isinstance(row, dict)]
    except Exception:  # noqa: BLE001
        return None
    return None


def _parse_float(value: Any) -> float | None:
    if value is None or isinstance(value, bool):
        return None
    try:
        cleaned = str(value).replace(",", "").strip()
        if not cleaned:
            return None
        return float(cleaned)
    except ValueError:
        return None


def _normalize_indian_date(raw_date: Any) -> str | None:
    if not raw_date:
        return None
    text = str(raw_date).strip()
    for fmt in ("%d-%b-%Y", "%Y-%m-%d", "%d/%m/%Y"):
        try:
            return datetime.strptime(text, fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue
    return None


def _update_fii_history(
    history_path: Path,
    as_of_date: str,
    fii_net_cr: float,
    dii_net_cr: float | None,
    source: str,
) -> list[dict[str, Any]]:
    records: list[dict[str, Any]] = []
    if history_path.exists():
        try:
            loaded = json.loads(history_path.read_text(encoding="utf-8"))
            if isinstance(loaded, list):
                records = [r for r in loaded if isinstance(r, dict) and r.get("date")]
        except Exception:  # noqa: BLE001
            records = []

    by_date = {str(r["date"]): r for r in records}
    by_date[as_of_date] = {
        "date": as_of_date,
        "fii_net_cr": round(fii_net_cr, 2),
        "dii_net_cr": round(dii_net_cr, 2) if dii_net_cr is not None else None,
        "source": source,
    }
    ordered = sorted(by_date.values(), key=lambda r: str(r["date"]), reverse=True)[:30]
    try:
        history_path.parent.mkdir(parents=True, exist_ok=True)
        history_path.write_text(json.dumps(ordered, indent=2) + "\n", encoding="utf-8")
    except Exception:  # noqa: BLE001
        pass
    return ordered


def _classify_fii_streak(ordered_history: list[dict[str, Any]], latest_fii: float) -> str:
    if latest_fii > 0:
        return "net_buyer"
    recent_vals = [
        float(row["fii_net_cr"])
        for row in ordered_history[:3]
        if row.get("fii_net_cr") is not None
    ]
    if len(recent_vals) >= 3 and all(v < 0 for v in recent_vals):
        return "net_seller_3d"
    return "mixed"


def fetch_india_10y() -> dict[str, Any] | None:
    """Adapter for India 10Y G-Sec yield (level %, chg_1d_bps). Returns None by default."""
    return None


def fetch_fii_dii_flows(history_path: Path | None = None) -> dict[str, Any] | None:
    """Fetch FII/DII net cash flows (INR Cr) via Apify and compute 3D regime label."""
    if not os.environ.get("APIFY_API_TOKEN", "").strip():
        return None

    hist_file = history_path or (DATA_DIR / "fii_history.json")
    fii_net: float | None = None
    dii_net: float | None = None
    as_of_iso: str | None = None
    source_name: str | None = None

    # Primary: NSE provisional FII + DII cash market flows
    items = _apify_run_sync(APIFY_NSE_FLOWS_ACTOR, {"dataMode": "realtime", "dataTypes": "fiiDii"})
    if items:
        for row in items:
            if row.get("type") == "fiiDii" and isinstance(row.get("rawData"), list):
                for entry in row["rawData"]:
                    if not isinstance(entry, dict):
                        continue
                    cat = str(entry.get("category", "")).upper()
                    val = _parse_float(entry.get("netValue"))
                    if "FII" in cat or "FPI" in cat:
                        fii_net = val
                        as_of_iso = _normalize_indian_date(entry.get("date")) or as_of_iso
                    elif "DII" in cat:
                        dii_net = val
                        as_of_iso = as_of_iso or _normalize_indian_date(entry.get("date"))
                if fii_net is not None:
                    source_name = f"apify:{APIFY_NSE_FLOWS_ACTOR}"
                    break

    # Fallback: NSDL FII/FPI cash market flow via apiguruu
    if fii_net is None:
        nsdl_items = _apify_run_sync(APIFY_INDIA_MARKET_ACTOR, {"action": "fii_dii"})
        if nsdl_items:
            for entry in nsdl_items:
                val = _parse_float(entry.get("equity_net_cr"))
                if val is not None:
                    fii_net = val
                    as_of_iso = _normalize_indian_date(entry.get("date"))
                    source_name = f"apify:{APIFY_INDIA_MARKET_ACTOR}"
                    break

    if fii_net is None:
        return None

    eff_date = as_of_iso or datetime.now().strftime("%Y-%m-%d")
    history = _update_fii_history(hist_file, eff_date, fii_net, dii_net, source_name or "apify")
    label = _classify_fii_streak(history, fii_net)

    return {
        "label": label,
        "fii_net_cr": round(fii_net, 2),
        "dii_net_cr": round(dii_net, 2) if dii_net is not None else None,
        "as_of": eff_date,
        "source": source_name or "apify",
        "history_days": len(history),
    }


def fetch_advance_decline() -> dict[str, Any] | None:
    """Fetch Nifty 50 advance/decline breadth via Apify (apiguruu~india-stock-market-api)."""
    if not os.environ.get("APIFY_API_TOKEN", "").strip():
        return None

    items = _apify_run_sync(
        APIFY_INDIA_MARKET_ACTOR,
        {"action": "index_constituents", "indexId": "9", "limit": 50},
    )
    if not items:
        return None

    advances = 0
    declines = 0
    unchanged = 0
    for row in items:
        direction = str(row.get("direction", "")).strip()
        chg = _parse_float(row.get("change"))
        if direction == "1" or (direction == "" and chg is not None and chg > 0):
            advances += 1
        elif direction == "-1" or (direction == "" and chg is not None and chg < 0):
            declines += 1
        else:
            unchanged += 1

    if advances + declines == 0:
        return None

    ratio = round(advances / declines, 2) if declines > 0 else float(advances)
    return {
        "advances": advances,
        "declines": declines,
        "unchanged": unchanged,
        "total": len(items),
        "ratio": ratio,
        "index": "NIFTY 50",
        "source": f"apify:{APIFY_INDIA_MARKET_ACTOR}",
    }
