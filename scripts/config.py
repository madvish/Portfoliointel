"""Configuration, market symbol definitions, scoring rules, and pluggable adapters
for the static Morning Analyst Brief generator.
"""
from __future__ import annotations

from pathlib import Path
from typing import Any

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
# Pluggable Data Adapters (not reliably available from yfinance; return None)
# Documented in README.md — swap in licensed feeds or official CSV endpoints.
# ---------------------------------------------------------------------------

def fetch_india_10y() -> dict[str, Any] | None:
    """Adapter for India 10Y G-Sec yield (level %, chg_1d_bps). Returns None by default."""
    return None


def fetch_fii_dii_flows() -> dict[str, Any] | None:
    """Adapter for FII/DII net cash flows (INR Cr, 3D streak label). Returns None by default."""
    return None


def fetch_advance_decline() -> dict[str, Any] | None:
    """Adapter for NSE advance/decline breadth ratio. Returns None by default."""
    return None
