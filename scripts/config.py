"""Configuration, market symbol definitions, scoring rules, and pluggable adapters
for the static Morning Analyst Brief generator.
"""
from __future__ import annotations

from datetime import datetime
import json
import os
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

import requests

ROOT_DIR = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT_DIR / "data"
SCRIPTS_DIR = Path(__file__).resolve().parent

SCHEMA_VERSION = "2.0.0"

# Groq OpenAI-compatible API settings (key read exclusively from GROQ_API_KEY env var).
# Always verify active model IDs against the Groq Console if deprecations occur.
GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions"
GROQ_MODEL = "openai/gpt-oss-120b"
GROQ_TEMPERATURE = 0.1
GROQ_TIMEOUT_SEC = 25.0
GROQ_MAX_RETRIES = 1

# Fincrux REST API settings (key read exclusively from FINCRUX_API_KEY env var).
# Uses at most 2 requests/day (1 FII + 1 DII) to fit well within free-tier daily quota.
FINCRUX_BASE_URL = "https://api.fincrux.org"
FINCRUX_TIMEOUT_SEC = 30.0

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
    # 2027 weekday holidays per NSE circular NSE/CMTR/78111 (22 Dec 2026)
    "2027-01-26",
    "2027-03-10",
    "2027-03-22",
    "2027-03-26",
    "2027-04-14",
    "2027-04-15",
    "2027-04-19",
    "2027-05-17",
    "2027-06-16",
    "2027-10-29",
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
# Pluggable Data Adapters (Fincrux-backed for FII/DII when FINCRUX_API_KEY is set)
# Documented in README.md — key read strictly from os.environ.
# ---------------------------------------------------------------------------

_LAST_FINCRUX_ERROR: str | None = None


def get_last_fincrux_error() -> str | None:
    """Return non-secret reason from the latest Fincrux adapter call, if it failed."""
    return _LAST_FINCRUX_ERROR


def _fincrux_get(route: str, params: dict[str, Any] | None = None) -> Any | None:
    """Query Fincrux API safely using FINCRUX_API_KEY; return payload['data'] or None."""
    global _LAST_FINCRUX_ERROR
    api_key = os.environ.get("FINCRUX_API_KEY", "").strip()
    if not api_key:
        _LAST_FINCRUX_ERROR = "FINCRUX_API_KEY not set"
        return None
    query = {k: v for k, v in (params or {}).items() if v is not None}
    query["api_key"] = api_key
    url = f"{FINCRUX_BASE_URL}{route}"
    try:
        resp = requests.get(
            url,
            headers={
                "Accept": "application/json",
                "User-Agent": "fincrux-python/0.3.0",
                "X-Fincrux-Client": "python",
            },
            params=query,
            timeout=FINCRUX_TIMEOUT_SEC,
        )
        try:
            payload = resp.json()
        except Exception:  # noqa: BLE001
            payload = None

        if not resp.ok:
            msg = ""
            if isinstance(payload, dict):
                msg = str(payload.get("message", ""))[:100]
            _LAST_FINCRUX_ERROR = f"HTTP {resp.status_code}{f': {msg}' if msg else ''}"
            return None

        if isinstance(payload, dict):
            if str(payload.get("success", "")).lower() == "false":
                _LAST_FINCRUX_ERROR = f"API error: {str(payload.get('message', ''))[:100]}"
                return None
            if "data" in payload:
                _LAST_FINCRUX_ERROR = None
                return payload.get("data")
        _LAST_FINCRUX_ERROR = "unexpected Fincrux response shape"
    except Exception as exc:  # noqa: BLE001
        _LAST_FINCRUX_ERROR = exc.__class__.__name__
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
    if raw_date is None or isinstance(raw_date, bool):
        return None
    if isinstance(raw_date, (int, float)) or (
        isinstance(raw_date, str) and raw_date.strip().isdigit()
    ):
        try:
            num = float(raw_date)
            sec = num / 1000.0 if num > 1e11 else num
            return datetime.fromtimestamp(sec, ZoneInfo("Asia/Kolkata")).strftime("%Y-%m-%d")
        except (ValueError, OSError, OverflowError):
            return None
    text = str(raw_date).strip()
    if not text:
        return None
    if "T" in text:
        text = text.split("T", 1)[0]
    for fmt in ("%Y-%m-%d", "%d-%b-%Y", "%d-%m-%Y", "%d/%m/%Y"):
        try:
            return datetime.strptime(text, fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue
    return None


def _extract_flow_row(row: dict[str, Any]) -> tuple[str, float] | None:
    date_iso = _normalize_indian_date(
        row.get("time_stamp")
        or row.get("date")
        or row.get("trade_date")
        or row.get("Date")
        or row.get("timestamp")
    )
    if not date_iso:
        return None

    for key in (
        "net",
        "net_value",
        "netValue",
        "net_investment",
        "net_investment_cr",
        "net_purchase",
        "net_amount",
        "fii_net",
        "dii_net",
        "net_cr",
    ):
        val = _parse_float(row.get(key))
        if val is not None:
            return date_iso, round(val, 2)

    buy_val = None
    sell_val = None
    for bkey in ("buy_amount", "gross_purchase", "gross_buy", "buy", "buy_value", "buyValue", "purchase"):
        buy_val = _parse_float(row.get(bkey))
        if buy_val is not None:
            break
    for skey in ("sell_amount", "gross_sales", "gross_sell", "sell", "sell_value", "sellValue", "sales"):
        sell_val = _parse_float(row.get(skey))
        if sell_val is not None:
            break
    if buy_val is not None and sell_val is not None:
        return date_iso, round(buy_val - sell_val, 2)
    return None


def _unwrap_flow_rows(data: Any, preferred_key: str) -> list[dict[str, Any]]:
    if isinstance(data, list):
        return [r for r in data if isinstance(r, dict)]
    if isinstance(data, dict):
        sub = data.get(preferred_key)
        if isinstance(sub, list):
            return [r for r in sub if isinstance(r, dict)]
        if isinstance(sub, dict):
            return _unwrap_flow_rows(sub, "data")
        for val in data.values():
            if isinstance(val, list):
                return [r for r in val if isinstance(r, dict)]
            if isinstance(val, dict):
                nested = _unwrap_flow_rows(val, "data")
                if nested:
                    return nested
    return []


def _merge_fii_history(
    history_path: Path,
    entries: list[dict[str, Any]],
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
    for entry in entries:
        by_date[str(entry["date"])] = entry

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
    """Fetch FII/DII net cash flows (INR Cr) via Fincrux API and compute 3D regime label."""
    global _LAST_FINCRUX_ERROR
    if not os.environ.get("FINCRUX_API_KEY", "").strip():
        _LAST_FINCRUX_ERROR = "FINCRUX_API_KEY not set"
        return None

    fii_payload = _fincrux_get(
        "/api/market/fii",
        {"data_type": "cash", "interval": "1D", "force_update": "false"},
    )
    fii_raw_rows = _unwrap_flow_rows(fii_payload, "cash")
    if not fii_raw_rows:
        if not _LAST_FINCRUX_ERROR:
            keys_hint = list(fii_payload.keys())[:5] if isinstance(fii_payload, dict) else type(fii_payload).__name__
            _LAST_FINCRUX_ERROR = f"no cash FII rows parsed (got {keys_hint})"
        return None

    dii_payload = _fincrux_get(
        "/api/market/dii",
        {"interval": "1D", "force_update": "false"},
    )
    dii_by_date: dict[str, float] = {}
    for row in _unwrap_flow_rows(dii_payload, "dii"):
        parsed = _extract_flow_row(row)
        if parsed:
            dii_by_date[parsed[0]] = parsed[1]

    merged_entries: list[dict[str, Any]] = []
    for row in fii_raw_rows:
        parsed = _extract_flow_row(row)
        if parsed:
            d_iso, fii_val = parsed
            merged_entries.append({
                "date": d_iso,
                "fii_net_cr": fii_val,
                "dii_net_cr": dii_by_date.get(d_iso),
                "source": "fincrux:/api/market/fii+dii",
            })

    if not merged_entries:
        return None

    hist_file = history_path or (DATA_DIR / "fii_history.json")
    ordered = _merge_fii_history(hist_file, merged_entries)
    latest = ordered[0]
    latest_fii = float(latest["fii_net_cr"])
    label = _classify_fii_streak(ordered, latest_fii)

    return {
        "label": label,
        "fii_net_cr": latest_fii,
        "dii_net_cr": latest.get("dii_net_cr"),
        "as_of": latest["date"],
        "source": "fincrux",
        "history_days": len(ordered),
    }


def fetch_advance_decline() -> dict[str, Any] | None:
    """Adapter for NSE advance/decline breadth ratio. Returns None by default."""
    return None
