from __future__ import annotations

import argparse
import hashlib
import json
import re
from pathlib import Path
from typing import Any

from pipeline.common import DATA_DIR, ROOT_DIR, load_json_safe, now_ist_iso, update_meta, write_json_atomic
from pipeline.fetch_prices import load_watchlist_tickers
from pipeline.llm import complete_json, load_llm_config

BASE_SYSTEM_PROMPT = (
    "You are a buy-side/sell-side equity research associate writing a concise morning note "
    "for an Indian-equity portfolio. Use ONLY the supplied data. Cite news ids. Never invent "
    "numbers, targets or dates. Separate what is known from what is inferred. State materiality "
    "(does this change earnings, valuation or thesis?) and flag uncertainty. Plain, precise, no hype."
)

BRIEF_SCHEMA: dict[str, Any] = {
    "type": "object",
    "required": ["macro_summary", "holdings_impact", "risks", "watchlist_actions"],
    "properties": {
        "macro_summary": {"type": "string"},
        "holdings_impact": {
            "type": "array",
            "items": {
                "type": "object",
                "required": ["ticker", "note", "news_ids"],
                "properties": {
                    "ticker": {"type": "string"},
                    "note": {"type": "string"},
                    "news_ids": {"type": "array", "items": {"type": "string"}},
                },
            },
        },
        "risks": {"type": "array", "items": {"type": "string"}},
        "watchlist_actions": {"type": "array", "items": {"type": "string"}},
    },
}

TICKER_NOTE_SCHEMA: dict[str, Any] = {
    "type": "object",
    "required": ["note", "news_ids"],
    "properties": {
        "note": {"type": "string"},
        "news_ids": {"type": "array", "items": {"type": "string"}},
    },
}


def build_system_prompt(voice_path: Path | None = None) -> str:
    """Return the morning-note system prompt, appending docs/voice.md if present."""
    vp = voice_path or (ROOT_DIR / "docs" / "voice.md")
    if vp.exists():
        extra = vp.read_text(encoding="utf-8").strip()
        if extra:
            return f"{BASE_SYSTEM_PROMPT}\n\nAdditional voice rules:\n{extra}"
    return BASE_SYSTEM_PROMPT


def _extract_numeric_tokens(text: str) -> list[str]:
    """Extract numeric tokens outside fiscal-year codes (FY27E) or article IDs."""
    # Ignore FY27E-style labels and Q1..Q4 labels
    masked = re.sub(r"\bFY\d{2}E?\b", " ", text, flags=re.I)
    masked = re.sub(r"\bQ[1-4]\b", " ", masked, flags=re.I)
    # Ignore alphanumeric hashes/IDs that contain letters alongside digits (e.g., 12-char news_ids)
    masked = re.sub(r"\b(?=[a-z0-9]*[a-z])(?=[a-z0-9]*\d)[a-z0-9]+\b", " ", masked, flags=re.I)
    return re.findall(r"(?<![A-Za-z0-9.])\d+(?:,\d{3})*(?:\.\d+)?(?![A-Za-z0-9])", masked)


def _normalize_num_variants(token: str) -> set[str]:
    cleaned = token.replace(",", "").strip()
    variants = {cleaned}
    try:
        val = abs(float(cleaned))
        variants.add(f"{val:.0f}")
        variants.add(f"{val:.1f}")
        variants.add(f"{val:.2f}")
        variants.add(str(val).rstrip("0").rstrip(".") if "." in str(val) else str(val))
    except ValueError:
        pass
    return variants


def collect_allowed_numbers(payload: Any) -> set[str]:
    """Collect all numeric representations present in the input payload."""
    allowed: set[str] = set()
    raw_json = json.dumps(payload, ensure_ascii=False)
    for tok in re.findall(r"\d+(?:,\d{3})*(?:\.\d+)?", raw_json):
        allowed.update(_normalize_num_variants(tok))
    return allowed


def filter_ungrounded_sentences(text: str, allowed_numbers: set[str]) -> str:
    """Drop any sentence containing a figure absent from the supplied input payload."""
    if not text.strip():
        return ""
    sentences = re.split(r"(?<=[.!?])\s+", text.strip())
    kept: list[str] = []
    for sent in sentences:
        tokens = _extract_numeric_tokens(sent)
        if all(_normalize_num_variants(t) & allowed_numbers for t in tokens):
            kept.append(sent.strip())
    return " ".join(kept).strip()


def trim_words(text: str, max_words: int) -> str:
    words = text.split()
    if len(words) <= max_words:
        return text.strip()
    return " ".join(words[:max_words]).rstrip(",;:") + "..."


def _ticker_news_hash(articles: list[dict[str, Any]]) -> str:
    canonical = sorted(
        (str(a.get("id", "")), str(a.get("title", "")), str(a.get("event_type", "")))
        for a in articles
    )
    return hashlib.sha256(json.dumps(canonical).encode("utf-8")).hexdigest()[:16]


def build_llm_input_payload(
    *,
    watchlist: list[dict[str, str]],
    macro: dict[str, Any],
    prices: dict[str, Any],
    news: dict[str, Any],
    forecasts: dict[str, Any],
) -> dict[str, Any]:
    """Build sanitized public input payload (tickers, macro, news, forecasts; NEVER quantities/costs)."""
    macro_series = macro.get("series", {}) if isinstance(macro, dict) else {}
    macro_summary_rows = [
        {
            "symbol": sym,
            "label": item.get("label"),
            "last": item.get("last"),
            "change_1d_pct": item.get("change_1d_pct"),
            "change_1m_pct": item.get("change_1m_pct"),
        }
        for sym, item in macro_series.items()
        if isinstance(item, dict)
    ]

    price_items = prices.get("items", {}) if isinstance(prices, dict) else {}
    forecast_tickers = forecasts.get("tickers", {}) if isinstance(forecasts, dict) else {}

    ticker_rows = []
    for entry in watchlist:
        t = entry["ticker"]
        p = price_items.get(t) or {}
        f = forecast_tickers.get(t) or {}
        ticker_rows.append(
            {
                "ticker": t,
                "sector": entry.get("sector"),
                "ltp": p.get("ltp"),
                "day_change_pct": p.get("day_change_pct"),
                "forecast_tier": f.get("tier"),
                "implied_upside_pct": f.get("implied_upside_pct"),
            }
        )

    articles = news.get("articles", []) if isinstance(news, dict) else []
    # Prioritize non-'other' material events first, up to 35 concise articles
    prioritized = sorted(
        [a for a in articles if isinstance(a, dict)],
        key=lambda a: (0 if a.get("event_type", "other") != "other" else 1, str(a.get("published_at", ""))),
        reverse=False,
    )
    # Keep newest first within priority buckets
    material = [a for a in articles if isinstance(a, dict) and a.get("event_type", "other") != "other"]
    other = [a for a in articles if isinstance(a, dict) and a.get("event_type", "other") == "other"]
    selected_news = (material[:15] + other[:5])[:20] if (material or other) else prioritized[:20]

    news_rows = [
        {
            "id": a.get("id"),
            "title": a.get("title"),
            "tickers": a.get("tickers", []),
            "event_type": a.get("event_type"),
            "sentiment": a.get("sentiment"),
            "published_at": a.get("published_at"),
            "source": a.get("source"),
        }
        for a in selected_news
    ]

    return {
        "as_of": now_ist_iso(),
        "macro": macro_summary_rows,
        "tickers": ticker_rows,
        "news": news_rows,
    }


def build_template_brief(
    input_payload: dict[str, Any],
    *,
    as_of: str,
    freshness: str,
) -> dict[str, Any]:
    """Deterministic analyst-voice brief fallback when LLM providers are unavailable."""
    macro_map = {m["symbol"]: m for m in input_payload.get("macro", []) if "symbol" in m}

    def _fmt_macro(sym: str, fallback_name: str) -> str:
        item = macro_map.get(sym)
        if not item or item.get("last") is None:
            return f"{fallback_name}: n/a"
        chg = item.get("change_1d_pct")
        chg_str = f" ({chg:+.2f}% 1D)" if chg is not None else ""
        return f"{fallback_name} at {item['last']}{chg_str}"

    macro_parts = [
        _fmt_macro("^NSEI", "Nifty 50"),
        _fmt_macro("^INDIAVIX", "India VIX"),
        _fmt_macro("^TNX", "US 10Y"),
        _fmt_macro("BZ=F", "Brent"),
        _fmt_macro("USDINR=X", "USD/INR"),
    ]
    macro_summary = trim_words(
        "Known market backdrop: "
        + "; ".join(macro_parts)
        + ". Inference: near-term positioning should stay anchored to earnings-revising stocks rather than macro beta alone, given limited cross-asset visibility.",
        120,
    )

    news_rows = input_payload.get("news", [])
    by_ticker: dict[str, list[dict[str, Any]]] = {}
    for art in news_rows:
        for t in art.get("tickers", []):
            by_ticker.setdefault(t, []).append(art)

    impacts: list[dict[str, Any]] = []
    for ticker, arts in sorted(
        by_ticker.items(),
        key=lambda kv: (
            0 if any(a.get("event_type") != "other" for a in kv[1]) else 1,
            -len(kv[1]),
        ),
    )[:8]:
        top = arts[0]
        ev = top.get("event_type", "other")
        sent = top.get("sentiment")
        sent_str = f"{sent:+.2f}" if isinstance(sent, (int, float)) else "n/a"
        materiality = (
            "Potentially material to forward estimates pending unit-economics check."
            if ev in {"results", "guidance", "order_win", "M&A", "USFDA", "regulatory"}
            else "Low immediate earnings materiality; monitor for follow-through."
        )
        note = trim_words(
            f"Known: {ev} headline (sentiment {sent_str}). Inference: {materiality}",
            40,
        )
        impacts.append(
            {
                "ticker": ticker,
                "note": note,
                "news_ids": [str(a["id"]) for a in arts[:3] if a.get("id")],
            }
        )

    risks: list[str] = []
    for art in news_rows:
        sent = art.get("sentiment")
        if (isinstance(sent, (int, float)) and sent <= -0.3) or art.get("event_type") in {
            "USFDA",
            "regulatory",
        }:
            tickers_str = "/".join(art.get("tickers", [])) or "Watchlist"
            risks.append(
                f"{tickers_str}: {art.get('event_type')} risk flagged in [{art.get('id')}] (sentiment {sent})."
            )
            if len(risks) >= 4:
                break
    if not risks:
        risks.append("No high-severity negative news triggers detected in current 14-day RSS window; monitor earnings revisions.")

    ticker_rows = [
        r for r in input_payload.get("tickers", []) if isinstance(r.get("implied_upside_pct"), (int, float))
    ]
    ticker_rows.sort(key=lambda r: float(r["implied_upside_pct"]), reverse=True)
    watchlist_actions: list[str] = []
    for row in ticker_rows[:3]:
        watchlist_actions.append(
            f"{row['ticker']}: {row['forecast_tier']} implied upside {row['implied_upside_pct']:+.2f}% vs LTP {row.get('ltp')}; validate variant view and catalyst before sizing."
        )
    if not watchlist_actions:
        watchlist_actions.append("Populate T1/T2 forecasts and verify 14-day catalysts before sizing positions.")

    return {
        "source": "deterministic-template",
        "as_of": as_of,
        "freshness": freshness,
        "generated_by": "template",
        "provider": "none",
        "model": "deterministic-template",
        "macro_summary": macro_summary,
        "holdings_impact": impacts,
        "risks": risks,
        "watchlist_actions": watchlist_actions,
    }


def _sanitize_llm_brief(
    raw_data: dict[str, Any],
    allowed_numbers: set[str],
    *,
    valid_news_ids: set[str],
) -> dict[str, Any]:
    """Enforce number-check grounding, word caps, and valid news_id citations."""
    macro_summary = trim_words(
        filter_ungrounded_sentences(str(raw_data.get("macro_summary", "")), allowed_numbers),
        120,
    )

    impacts: list[dict[str, Any]] = []
    for item in raw_data.get("holdings_impact", []):
        if not isinstance(item, dict):
            continue
        ticker = str(item.get("ticker", "")).strip().upper()
        note = trim_words(
            filter_ungrounded_sentences(str(item.get("note", "")), allowed_numbers),
            40,
        )
        news_ids = [str(nid) for nid in item.get("news_ids", []) if str(nid) in valid_news_ids]
        if ticker and note:
            impacts.append({"ticker": ticker, "note": note, "news_ids": news_ids})

    risks = [
        cleaned
        for r in raw_data.get("risks", [])
        if (cleaned := filter_ungrounded_sentences(str(r), allowed_numbers))
    ]
    actions = [
        cleaned
        for a in raw_data.get("watchlist_actions", [])
        if (cleaned := filter_ungrounded_sentences(str(a), allowed_numbers))
    ]

    return {
        "macro_summary": macro_summary,
        "holdings_impact": impacts,
        "risks": risks,
        "watchlist_actions": actions,
    }


def run_build_brief(
    *,
    config_path: Path | None = None,
    llm_config_path: Path | None = None,
    voice_path: Path | None = None,
    data_dir: Path = DATA_DIR,
    complete_fn: Any = complete_json,
) -> dict[str, Any]:
    """Generate daily analyst brief using LLM providers with cache, number-check, and template fallback."""
    as_of = now_ist_iso()
    watchlist = load_watchlist_tickers(config_path)
    macro = load_json_safe(data_dir / "macro.json", {"series": {}, "freshness": "stale"})
    prices = load_json_safe(data_dir / "prices.json", {"items": {}, "freshness": "stale"})
    news = load_json_safe(data_dir / "news.json", {"articles": [], "freshness": "stale"})
    forecasts = load_json_safe(data_dir / "forecasts.json", {"tickers": {}, "freshness": "stale"})
    cache_raw = load_json_safe(data_dir / "brief_cache.json", {"entries": {}})
    cache_entries: dict[str, Any] = (
        cache_raw.get("entries", {}) if isinstance(cache_raw, dict) and isinstance(cache_raw.get("entries"), dict) else {}
    )

    input_payload = build_llm_input_payload(
        watchlist=watchlist,
        macro=macro,
        prices=prices,
        news=news,
        forecasts=forecasts,
    )
    allowed_numbers = collect_allowed_numbers(input_payload)
    valid_news_ids = {str(a["id"]) for a in input_payload["news"] if a.get("id")}

    system_prompt = build_system_prompt(voice_path)
    user_prompt = (
        "Return ONLY a valid JSON object matching this exact schema (use ONLY numbers present in the data; do not invent any counts, dates, horizons, or targets):\n"
        '{"macro_summary":"string (<=120 words)","holdings_impact":[{"ticker":"TICKER","note":"string (<=40 words)","news_ids":["news_id"]}],"risks":["string"],"watchlist_actions":["string"]}\n\n'
        "Supplied data:\n"
        + json.dumps(input_payload, ensure_ascii=False, separators=(",", ":"))
    )

    llm_cfg = load_llm_config(llm_config_path)
    max_per_stock = int(llm_cfg.get("max_per_stock_calls", 10))

    # 1 main brief call
    diagnostics: list[str] = []
    if complete_fn is complete_json:
        llm_res = complete_fn(
            system_prompt,
            user_prompt,
            BRIEF_SCHEMA,
            config_path=llm_config_path,
            diagnostics=diagnostics,
        )
    else:
        llm_res = complete_fn(system_prompt, user_prompt, BRIEF_SCHEMA, config_path=llm_config_path)

    fallback_reason: str | None = None
    if llm_res and isinstance(llm_res.get("data"), dict):
        sanitized = _sanitize_llm_brief(
            llm_res["data"], allowed_numbers, valid_news_ids=valid_news_ids
        )
        if not sanitized["macro_summary"]:
            fallback_reason = "LLM macro_summary stripped by number-check guardrail"
            print(f"brief: {fallback_reason}; falling back to template")
            # If number-check stripped the whole summary, safely fall back to template
            brief = build_template_brief(input_payload, as_of=as_of, freshness="fresh")
        else:
            # Optional per-stock one-liners ONLY for tickers whose news hash changed
            articles_by_ticker: dict[str, list[dict[str, Any]]] = {}
            for art in input_payload["news"]:
                for t in art.get("tickers", []):
                    articles_by_ticker.setdefault(t, []).append(art)

            impact_map = {item["ticker"]: item for item in sanitized["holdings_impact"]}
            calls_used = 0
            for ticker, t_articles in articles_by_ticker.items():
                t_hash = _ticker_news_hash(t_articles)
                cached = cache_entries.get(ticker)
                if isinstance(cached, dict) and cached.get("news_hash") == t_hash:
                    if ticker not in impact_map and cached.get("note"):
                        impact_map[ticker] = {
                            "ticker": ticker,
                            "note": str(cached["note"]),
                            "news_ids": [str(x) for x in cached.get("news_ids", []) if str(x) in valid_news_ids],
                        }
                    continue

                if calls_used >= max_per_stock:
                    continue
                stock_ctx = {
                    "ticker": ticker,
                    "news": t_articles[:5],
                    "price": next((r for r in input_payload["tickers"] if r["ticker"] == ticker), {}),
                }
                stock_allowed = collect_allowed_numbers(stock_ctx)
                stock_res = complete_fn(
                    system_prompt,
                    f'Return ONLY JSON {{"note":"string (<=40 words)","news_ids":["id"]}} for {ticker} using ONLY supplied numbers:\n{json.dumps(stock_ctx)}',
                    TICKER_NOTE_SCHEMA,
                    config_path=llm_config_path,
                )
                calls_used += 1
                if stock_res and isinstance(stock_res.get("data"), dict):
                    cleaned_note = trim_words(
                        filter_ungrounded_sentences(str(stock_res["data"].get("note", "")), stock_allowed),
                        40,
                    )
                    nids = [
                        str(nid)
                        for nid in stock_res["data"].get("news_ids", [])
                        if str(nid) in valid_news_ids
                    ]
                    if cleaned_note:
                        impact_map[ticker] = {"ticker": ticker, "note": cleaned_note, "news_ids": nids}
                        cache_entries[ticker] = {
                            "news_hash": t_hash,
                            "note": cleaned_note,
                            "news_ids": nids,
                            "as_of": as_of,
                            "provider": stock_res.get("provider", llm_res["provider"]),
                            "model": stock_res.get("model", llm_res["model"]),
                        }

            brief = {
                "source": f"llm:{llm_res['provider']}",
                "as_of": as_of,
                "freshness": "fresh",
                "generated_by": "llm",
                "provider": llm_res["provider"],
                "model": llm_res["model"],
                "macro_summary": sanitized["macro_summary"],
                "holdings_impact": list(impact_map.values()),
                "risks": sanitized["risks"],
                "watchlist_actions": sanitized["watchlist_actions"],
            }
    else:
        brief = build_template_brief(input_payload, as_of=as_of, freshness="fresh")

    write_json_atomic(data_dir / "brief.json", brief)
    write_json_atomic(
        data_dir / "brief_cache.json",
        {
            "source": brief["source"],
            "as_of": as_of,
            "freshness": "fresh",
            "entries": cache_entries,
        },
    )
    meta_reason = f"generated_by={brief['generated_by']} ({brief['model']})"
    if fallback_reason:
        meta_reason = f"{meta_reason} | {fallback_reason}"
    elif brief["generated_by"] == "template" and diagnostics:
        meta_reason = f"{meta_reason} | {'; '.join(diagnostics[:3])}"

    update_meta(
        "brief",
        source=str(brief["source"]),
        as_of=as_of,
        freshness=str(brief["freshness"]),
        count=len(brief["holdings_impact"]),
        reason=meta_reason,
        data_dir=data_dir,
    )
    return brief


def main() -> None:
    parser = argparse.ArgumentParser(description="Build daily analyst brief (LLM + template fallback).")
    parser.add_argument("--config", type=Path, default=None, help="Path to watchlist.json")
    parser.add_argument("--llm-config", type=Path, default=None, help="Path to llm.json")
    parser.add_argument("--data-dir", type=Path, default=DATA_DIR, help="Data directory")
    args = parser.parse_args()
    result = run_build_brief(
        config_path=args.config,
        llm_config_path=args.llm_config,
        data_dir=args.data_dir,
    )
    print(
        f"brief: generated_by={result['generated_by']}, provider={result['provider']}, impacts={len(result['holdings_impact'])}"
    )


if __name__ == "__main__":
    main()
