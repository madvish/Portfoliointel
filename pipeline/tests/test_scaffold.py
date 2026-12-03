from __future__ import annotations

import ast
import json
import sys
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


def test_pipeline_fstrings_compatible_with_python_311() -> None:
    """Guard against PEP 701 backslashes inside f-string {...} expressions (SyntaxError in 3.11)."""
    pipeline_dir = ROOT_DIR / "pipeline"
    for py_file in pipeline_dir.rglob("*.py"):
        source = py_file.read_text(encoding="utf-8")
        tree = ast.parse(source)
        # Python < 3.12 enforces this at parse time; FormattedValue offsets span the whole
        # JoinedStr prior to PEP 701 (3.12), so segment-check only on 3.12+.
        if sys.version_info < (3, 12):
            continue
        for node in ast.walk(tree):
            if isinstance(node, ast.JoinedStr):
                for part in node.values:
                    if isinstance(part, ast.FormattedValue):
                        expr_src = ast.get_source_segment(source, part) or ""
                        assert "\\" not in expr_src, (
                            f"Python 3.11 incompatible backslash in f-string expression at "
                            f"{py_file.name}:{node.lineno}: {expr_src}"
                        )
