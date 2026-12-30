from __future__ import annotations

import argparse
import os
import re
from pathlib import Path
from typing import Any, Callable

from pipeline.common import DATA_DIR, load_json_safe, now_ist_iso, update_meta, write_json_atomic

EVENT_RULES: list[tuple[str, tuple[str, ...]]] = [
    (
        "USFDA",
        (
            "usfda",
            "fda",
            "form 483",
            "eir",
            "anda",
            "oai",
            "vai",
            "warning letter",
            "import alert",
        ),
    ),
    (
        "results",
        (
            "q1",
            "q2",
            "q3",
            "q4",
            "quarterly results",
            "net profit",
            "pat ",
            "ebitda",
            "revenue",
            "earnings",
            "margin",
            "results",
        ),
    ),
    (
        "guidance",
        (
            "guidance",
            "outlook",
            "forecast",
            "raises target",
            "cuts forecast",
            "capex plan",
        ),
    ),
    (
        "order_win",
        (
            "order win",
            "bags order",
            "bagged",
            "wins order",
            "contract worth",
            "loa",
            "letter of award",
            "work order",
            "order book",
            "receives order",
            "secured order",
        ),
    ),
    (
        "M&A",
        (
            "acquires",
            "acquisition",
            "merger",
            "demerger",
            "stake sale",
            "buyout",
            "joint venture",
            "jv ",
            "takeover",
        ),
    ),
    (
        "management",
        (
            "ceo",
            "cfo",
            "md ",
            "managing director",
            "resigns",
            "appointed",
            "reappointed",
            "board approves",
            "step down",
        ),
    ),
    (
        "rating_change",
        (
            "upgrade",
            "downgrade",
            "buy rating",
            "sell rating",
            "hold rating",
            "outperform",
            "underperform",
            "target price",
            "initiates coverage",
            "brokerage",
        ),
    ),
    (
        "regulatory",
        (
            "sebi",
            "rbi",
            "cerc",
            "trai",
            "dgca",
            "gst",
            "penalty",
            "fine ",
            "show cause notice",
            "demand notice",
            "penalty notice",
            "tax demand",
            "compliance",
            "regulator",
            "tribunal",
            "nclt",
        ),
    ),
]

POSITIVE_TERMS: dict[str, float] = {
    "beat": 0.45,
    "beats": 0.45,
    "surge": 0.4,
    "surges": 0.4,
    "jump": 0.35,
    "jumps": 0.35,
    "profit rises": 0.45,
    "profit jumps": 0.5,
    "order win": 0.5,
    "bags": 0.35,
    "bagged": 0.4,
    "wins order": 0.5,
    "approval": 0.45,
    "approves": 0.35,
    "eir": 0.45,
    "upgrade": 0.45,
    "upgrades": 0.45,
    "buy rating": 0.4,
    "outperform": 0.4,
    "raises": 0.35,
    "record high": 0.4,
    "expansion": 0.3,
    "strong": 0.25,
    "growth": 0.25,
    "dividend": 0.25,
    "buyback": 0.35,
    "gains": 0.3,
    "rises": 0.3,
    "rallies": 0.4,
    "soars": 0.45,
    "climbs": 0.3,
    "wins": 0.35,
    "secures": 0.35,
    "receives order": 0.45,
    "52 week high": 0.4,
}

NEGATIVE_TERMS: dict[str, float] = {
    "miss": -0.45,
    "misses": -0.45,
    "plunge": -0.5,
    "plunges": -0.5,
    "slump": -0.45,
    "slumps": -0.45,
    "drop": -0.3,
    "drops": -0.3,
    "fall": -0.25,
    "falls": -0.25,
    "profit falls": -0.45,
    "net loss": -0.55,
    "loss": -0.3,
    "form 483": -0.5,
    "warning letter": -0.65,
    "import alert": -0.7,
    "oai": -0.55,
    "observation": -0.3,
    "downgrade": -0.5,
    "downgrades": -0.5,
    "sell rating": -0.45,
    "underperform": -0.4,
    "penalty": -0.45,
    "probe": -0.45,
    "investigation": -0.45,
    "resigns": -0.4,
    "cuts guidance": -0.55,
    "recall": -0.5,
    "weak": -0.3,
    "decline": -0.3,
    "declines": -0.3,
    "tumbles": -0.45,
    "sinks": -0.45,
    "slips": -0.3,
    "slipped": -0.3,
    "lower": -0.2,
    "52 week low": -0.4,
    "gst demand": -0.35,
    "data leak": -0.45,
    "fraud": -0.6,
    "default": -0.5,
}


def _keyword_pattern(keyword: str) -> str:
    """Match whole words; short acronyms also need a right boundary ("anda" is not in "Cholamandalam")."""
    kw = keyword.strip()
    if re.fullmatch(r"q[1-4]", kw):
        return rf"(?<![a-z0-9]){kw}(?![0-9])"
    tail = "" if len(kw) > 4 else "(?![a-z0-9])"
    return rf"(?<![a-z0-9]){re.escape(kw)}{tail}"


_EVENT_PATTERNS = [
    (event_type, re.compile("|".join(_keyword_pattern(kw) for kw in keywords)))
    for event_type, keywords in EVENT_RULES
]


def classify_event_type(title: str) -> str:
    """Classify a headline into one of the 9 canonical event types."""
    lowered = f" {title.lower()} "
    for event_type, pattern in _EVENT_PATTERNS:
        if pattern.search(lowered):
            return event_type
    return "other"


def score_sentiment_rules(title: str) -> tuple[float, list[str]]:
    """Score headline sentiment in [-1.0, 1.0] using transparent keyword rules."""
    cleaned_title = re.sub(r"[^a-z0-9\s]+", " ", title.lower())
    lowered = f" {cleaned_title} "
    score = 0.0
    signals: list[str] = []

    for term, weight in POSITIVE_TERMS.items():
        if f" {term} " in lowered or (len(term.split()) > 1 and term in lowered):
            score += weight
            signals.append(f"+{term}")

    for term, weight in NEGATIVE_TERMS.items():
        if f" {term} " in lowered or (len(term.split()) > 1 and term in lowered):
            score += weight
            signals.append(f"-{term}")

    clamped = max(-1.0, min(1.0, round(score, 3)))
    return clamped, signals


def _clean_for_finbert(text: str) -> str:
    """Clean headline following finance-ml-forecasting-nlp Unit 4 normalization."""
    cleaned = re.sub(r"[^A-Za-z0-9.,%+\- ]+", " ", text)
    return re.sub(r"\s+", " ", cleaned).strip()


def load_finbert_pipeline(model_name: str = "ProsusAI/finbert") -> Callable[[str], list[dict[str, Any]]]:
    """Lazy-load ProsusAI/finbert inference pipeline (Unit 4 template)."""
    from transformers import AutoModelForSequenceClassification, AutoTokenizer, pipeline

    tok = AutoTokenizer.from_pretrained(model_name)
    mdl = AutoModelForSequenceClassification.from_pretrained(model_name)
    return pipeline("sentiment-analysis", model=mdl, tokenizer=tok)


def _finbert_result_to_score(result: dict[str, Any]) -> tuple[float, str]:
    label = str(result.get("label", "neutral")).lower()
    prob = float(result.get("score", 0.0))
    if label == "positive":
        return round(min(1.0, prob), 3), f"finbert:positive({prob:.2f})"
    if label == "negative":
        return round(-min(1.0, prob), 3), f"finbert:negative({prob:.2f})"
    return 0.0, f"finbert:neutral({prob:.2f})"


def run_score_news(
    *,
    data_dir: Path = DATA_DIR,
    use_finbert: bool = False,
    finbert_fn: Callable[[str], list[dict[str, Any]]] | None = None,
) -> dict[str, Any]:
    """Classify event_type and score sentiment on data/news.json (rules + optional cached FinBERT)."""
    news_path = data_dir / "news.json"
    cache_path = data_dir / "news_sentiment_cache.json"
    as_of = now_ist_iso()

    payload = load_json_safe(
        news_path,
        {"source": "rss-aggregator", "as_of": as_of, "freshness": "stale", "articles": []},
    )
    articles = payload.get("articles", []) if isinstance(payload, dict) else []

    cache_raw = load_json_safe(cache_path, {"entries": {}})
    cache_entries: dict[str, Any] = (
        cache_raw.get("entries", {}) if isinstance(cache_raw, dict) and isinstance(cache_raw.get("entries"), dict) else {}
    )

    finbert_runner = finbert_fn
    finbert_error: str | None = None

    scored_articles: list[dict[str, Any]] = []
    finbert_cache_hits = 0
    finbert_new_runs = 0

    for art in articles:
        if not isinstance(art, dict):
            continue
        item = dict(art)
        title = str(item.get("title", "")).strip()
        art_id = str(item.get("id", "")).strip()

        item["event_type"] = classify_event_type(title)
        rule_score, rule_signals = score_sentiment_rules(title)
        item["sentiment"] = rule_score
        item["sentiment_method"] = "rules"
        item["sentiment_signals"] = rule_signals

        if use_finbert and title and art_id:
            cached = cache_entries.get(art_id)
            if isinstance(cached, dict) and cached.get("sentiment") is not None:
                item["sentiment"] = float(cached["sentiment"])
                item["sentiment_method"] = "finbert"
                item["sentiment_signals"] = [str(cached.get("signal", "finbert:cached"))]
                finbert_cache_hits += 1
            else:
                try:
                    if finbert_runner is None:
                        finbert_runner = load_finbert_pipeline()
                    preds = finbert_runner(_clean_for_finbert(title))
                    if preds:
                        fb_score, fb_sig = _finbert_result_to_score(preds[0])
                        item["sentiment"] = fb_score
                        item["sentiment_method"] = "finbert"
                        item["sentiment_signals"] = [fb_sig]
                        cache_entries[art_id] = {
                            "sentiment": fb_score,
                            "signal": fb_sig,
                            "as_of": as_of,
                        }
                        finbert_new_runs += 1
                except Exception as exc:  # noqa: BLE001
                    finbert_error = exc.__class__.__name__

        scored_articles.append(item)

    if use_finbert:
        write_json_atomic(
            cache_path,
            {
                "source": "ProsusAI/finbert",
                "as_of": as_of,
                "freshness": "fresh" if finbert_error is None else "stale",
                "entries": cache_entries,
            },
        )

    out_payload = {
        "source": payload.get("source", "rss-aggregator"),
        "as_of": payload.get("as_of", as_of),
        "freshness": payload.get("freshness", "stale"),
        "articles": scored_articles,
    }
    write_json_atomic(news_path, out_payload)

    meta_reason = (
        f"finbert fallback to rules ({finbert_error})"
        if finbert_error
        else (
            f"finbert cached={finbert_cache_hits}, new={finbert_new_runs}"
            if use_finbert
            else None
        )
    )
    update_meta(
        "news",
        source=str(out_payload["source"]),
        as_of=str(out_payload["as_of"]),
        freshness=str(out_payload["freshness"]),
        count=len(scored_articles),
        reason=meta_reason,
        data_dir=data_dir,
    )
    return out_payload


def main() -> None:
    parser = argparse.ArgumentParser(description="Classify and score news sentiment.")
    parser.add_argument("--data-dir", type=Path, default=DATA_DIR, help="Output data directory")
    parser.add_argument(
        "--finbert",
        action="store_true",
        default=os.environ.get("ENABLE_FINBERT", "").strip().lower() in {"1", "true", "yes"},
        help="Enable cached ProsusAI/finbert sentiment scoring (Phase 3b)",
    )
    args = parser.parse_args()
    result = run_score_news(data_dir=args.data_dir, use_finbert=args.finbert)
    print(f"score_news: {len(result['articles'])} articles, finbert={args.finbert}")


if __name__ == "__main__":
    main()
