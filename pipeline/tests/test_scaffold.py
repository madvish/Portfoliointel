from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = ROOT_DIR / "data"
CONFIG_DIR = ROOT_DIR / "pipeline" / "config"

REQUIRED_DATA_FILES = [
    "meta.json",
    "prices.json",
    "macro.json",
    "news.json",
    "forecasts.json",
    "brief.json",
    "brief_cache.json",
]

VALID_FRESHNESS = {"fresh", "stale", "error"}
FORBIDDEN_HOLDINGS_KEYS = {"quantity", "qty", "cost", "buy_price", "avg_cost", "buy_date"}


def test_required_data_files_have_valid_envelope() -> None:
    for filename in REQUIRED_DATA_FILES:
        path = DATA_DIR / filename
        assert path.exists(), f"Missing data file: {path}"
        payload = json.loads(path.read_text(encoding="utf-8"))

        assert isinstance(payload.get("source"), str) and payload["source"], (
            f"{filename} missing non-empty 'source'"
        )
        as_of = payload.get("as_of")
        assert isinstance(as_of, str) and as_of.endswith("+05:30"), (
            f"{filename} 'as_of' must be an ISO-8601 IST (+05:30) timestamp, got {as_of!r}"
        )
        datetime.fromisoformat(as_of)

        assert payload.get("freshness") in VALID_FRESHNESS, (
            f"{filename} 'freshness' must be one of {VALID_FRESHNESS}"
        )


def test_watchlist_contains_no_private_holding_fields() -> None:
    watchlist_path = CONFIG_DIR / "watchlist.json"
    assert watchlist_path.exists(), "Missing pipeline/config/watchlist.json"
    watchlist = json.loads(watchlist_path.read_text(encoding="utf-8"))
    raw_lower = json.dumps(watchlist).lower()
    for key in FORBIDDEN_HOLDINGS_KEYS:
        assert f'"{key}"' not in raw_lower, f"Forbidden holdings field {key!r} found in watchlist.json"
