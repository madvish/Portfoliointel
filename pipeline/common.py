from __future__ import annotations

import concurrent.futures
import json
import math
import os
import time
from datetime import datetime
from pathlib import Path
from typing import Any, Callable, TypeVar
from zoneinfo import ZoneInfo

import pandas as pd
import yfinance as yf

IST = ZoneInfo("Asia/Kolkata")
ROOT_DIR = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT_DIR / "data"
CONFIG_DIR = Path(__file__).resolve().parent / "config"

T = TypeVar("T")


def now_ist_iso() -> str:
    """Return current time formatted as ISO-8601 in Asia/Kolkata (+05:30)."""
    return datetime.now(IST).replace(microsecond=0).isoformat()


def load_json_safe(path: Path, default: T) -> T:
    """Load JSON from path, returning default if missing or invalid."""
    if not path.exists():
        return default
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return default


def write_json_atomic(path: Path, payload: Any) -> None:
    """Write formatted UTF-8 JSON atomically to avoid partial files."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = path.with_suffix(f"{path.suffix}.tmp")
    tmp_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    os.replace(tmp_path, path)


def run_with_timeout(fn: Callable[[], T], timeout_sec: float) -> T:
    """Execute a callable with a wall-clock timeout."""
    executor = concurrent.futures.ThreadPoolExecutor(max_workers=1)
    future = executor.submit(fn)
    try:
        return future.result(timeout=timeout_sec)
    except concurrent.futures.TimeoutError as exc:
        future.cancel()
        raise TimeoutError(f"Operation timed out after {timeout_sec}s") from exc
    finally:
        executor.shutdown(wait=False, cancel_futures=True)


def with_retries(
    fn: Callable[[], T],
    *,
    retries: int = 2,
    delay_sec: float = 1.0,
    timeout_sec: float | None = 20.0,
) -> T:
    """Run fn with timeout and bounded retries."""
    last_exc: Exception | None = None
    for attempt in range(retries + 1):
        try:
            if timeout_sec is not None:
                return run_with_timeout(fn, timeout_sec)
            return fn()
        except Exception as exc:  # noqa: BLE001
            last_exc = exc
            if attempt < retries:
                time.sleep(delay_sec * (attempt + 1))
    assert last_exc is not None
    raise last_exc


def pct_change(current: float | None, previous: float | None) -> float | None:
    """Compute percentage change safely, returning None when denominator is invalid."""
    if current is None or previous is None or previous == 0:
        return None
    return round(((current - previous) / previous) * 100.0, 2)


def safe_float(val: Any) -> float | None:
    """Convert scalar to rounded float or None if NaN/inf/missing."""
    if val is None or pd.isna(val):
        return None
    num = float(val)
    if math.isnan(num) or math.isinf(num):
        return None
    return round(num, 2)


def fetch_yf_history(symbol: str, *, period: str = "1y", interval: str = "1d") -> pd.DataFrame:
    """Fetch OHLCV history from yfinance with timeout and retry isolation."""
    def _call() -> pd.DataFrame:
        return yf.Ticker(symbol).history(period=period, interval=interval, auto_adjust=False)

    return with_retries(_call, retries=2, delay_sec=1.0, timeout_sec=20.0)


def fetch_yf_market_cap_cr(symbol: str) -> float | None:
    """Fetch market capitalization in INR Crores from yfinance fast_info, or None on failure."""
    def _call() -> float | None:
        fast = yf.Ticker(symbol).fast_info
        raw = getattr(fast, "market_cap", None)
        if raw is None and isinstance(fast, dict):
            raw = fast.get("marketCap") or fast.get("market_cap")
        val = safe_float(raw)
        if val is None or val <= 0:
            return None
        return round(val / 1e7, 2)

    try:
        return run_with_timeout(_call, timeout_sec=10.0)
    except Exception:  # noqa: BLE001
        return None


def fallback_entry(
    key: str,
    previous_map: dict[str, Any],
    value_field: str,
    error_reason: str,
    empty_template: dict[str, Any],
) -> dict[str, Any]:
    """Return previous good snapshot marked stale on fetch error, else an explicit error stub."""
    prev = previous_map.get(key)
    if isinstance(prev, dict) and prev.get(value_field) is not None:
        retained = dict(prev)
        retained["freshness"] = "stale"
        retained["reason"] = f"Fallback to last good snapshot ({error_reason})"
        return retained
    return empty_template


def update_meta(
    dataset_name: str,
    *,
    source: str,
    as_of: str,
    freshness: str,
    count: int,
    reason: str | None = None,
    data_dir: Path = DATA_DIR,
) -> dict[str, Any]:
    """Update one dataset entry in data/meta.json while preserving other datasets."""
    meta_path = data_dir / "meta.json"
    existing = load_json_safe(
        meta_path,
        {
            "source": "pipeline",
            "as_of": as_of,
            "freshness": freshness,
            "datasets": {},
        },
    )
    datasets = existing.get("datasets")
    if not isinstance(datasets, dict):
        datasets = {}

    entry: dict[str, Any] = {
        "source": source,
        "as_of": as_of,
        "freshness": freshness,
        "count": count,
    }
    if reason:
        entry["reason"] = reason

    datasets[dataset_name] = entry
    any_fresh = any(
        isinstance(v, dict) and v.get("freshness") == "fresh" for v in datasets.values()
    )
    updated = {
        "source": "pipeline",
        "as_of": now_ist_iso(),
        "freshness": "fresh" if any_fresh else "stale",
        "datasets": datasets,
    }
    write_json_atomic(meta_path, updated)
    return updated
