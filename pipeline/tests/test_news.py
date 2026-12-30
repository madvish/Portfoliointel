from __future__ import annotations

import json
from datetime import datetime, timedelta
from html import escape
from pathlib import Path

import pytest

from pipeline import fetch_news, score_news
from pipeline.common import IST


def _rss_bytes(items: list[tuple[str, str, str]]) -> bytes:
    entries = "\n".join(
        f"<item><title>{escape(t)}</title><link>{escape(u)}</link><pubDate>{escape(d)}</pubDate></item>"
        for t, u, d in items
    )
    return f'<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel>{entries}</channel></rss>'.encode(
        "utf-8"
    )


def test_dedup_alias_tagging_retention_and_cap(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    now_dt = datetime(2026, 12, 3, 16, 0, tzinfo=IST)
    recent_date = "Thu, 03 Dec 2026 10:00:00 +0530"
    old_date = "Mon, 10 Nov 2026 10:00:00 +0530"

    config_path = tmp_path / "watchlist.json"
    config_path.write_text(
        json.dumps(
            {
                "tickers": [
                    {"ticker": "BEL", "name": "Bharat Electronics", "sector": "Industrials"},
                    {"ticker": "LT", "name": "Larsen & Toubro", "sector": "Industrials"},
                    {"ticker": "SUNPHARMA", "name": "Sun Pharma", "sector": "Healthcare"},
                ]
            }
        ),
        encoding="utf-8",
    )
    aliases_path = tmp_path / "aliases.json"
    aliases_path.write_text(
        json.dumps(
            {
                "BEL": ["bharat electronics", "bel"],
                "LT": ["larsen & toubro", "l&t"],
                "SUNPHARMA": ["sun pharma", "sun pharmaceutical"],
            }
        ),
        encoding="utf-8",
    )

    rss_items: list[tuple[str, str, str]] = [
        # Duplicate across feeds (same title after publisher suffix + utm params)
        ("L&T bags Rs 2,500 cr order win - Economic Times", "https://example.com/lt1?utm_source=x", recent_date),
        ("L&T bags Rs 2,500 cr order win | Mint", "https://example.com/lt1-mirror", recent_date),
        # Word-boundary check: "below" and "belt" must NOT match BEL
        ("Crude falls below $70 as belt tightens", "https://example.com/noise", recent_date),
        # Old (>14 days) must be dropped
        ("Sun Pharma USFDA update", "https://example.com/old", old_date),
    ]
    # Add 35 unique BEL items to verify max 30 per ticker cap
    for idx in range(35):
        pub = (now_dt - timedelta(hours=idx + 1)).strftime("%a, %d %b %Y %H:%M:%S +0530")
        rss_items.append((f"Bharat Electronics contract update #{idx}", f"https://example.com/bel-{idx}", pub))

    raw_xml = _rss_bytes(rss_items)
    monkeypatch.setattr(fetch_news, "STATIC_RSS_FEEDS", [("MockFeed", "https://mock.local/rss")])
    monkeypatch.setattr(
        fetch_news,
        "fetch_rss_feed",
        lambda url, name, fallback: fetch_news.parse_rss_bytes(raw_xml, name, fallback)
        if url == "https://mock.local/rss"
        else [],
    )

    data_dir = tmp_path / "data"
    data_dir.mkdir()
    payload = fetch_news.run_fetch_news(
        config_path=config_path,
        aliases_path=aliases_path,
        data_dir=data_dir,
        now_dt=now_dt,
    )

    articles = payload["articles"]
    bel_articles = [a for a in articles if "BEL" in a["tickers"]]
    lt_articles = [a for a in articles if "LT" in a["tickers"]]
    sun_articles = [a for a in articles if "SUNPHARMA" in a["tickers"]]

    assert len(bel_articles) == 30
    assert len(lt_articles) == 1
    assert len(sun_articles) == 0
    assert all("Crude falls below" not in a["title"] for a in articles)


def test_event_classification_and_rule_sentiment() -> None:
    assert score_news.classify_event_type("Sun Pharma receives USFDA Form 483 observations") == "USFDA"
    assert score_news.classify_event_type("BEL bags Rs 1,200 cr order win") == "order_win"
    assert score_news.classify_event_type("HCL Tech Q3 net profit jumps 12%, beats estimates") == "results"
    assert score_news.classify_event_type("SEBI issues regulatory penalty notice") == "regulatory"

    pos, pos_sig = score_news.score_sentiment_rules("HCL Tech profit jumps and beats estimates, brokerage upgrade")
    neg, neg_sig = score_news.score_sentiment_rules("Pharma company receives USFDA warning letter and import alert")
    assert pos > 0.5 and pos_sig
    assert neg < -0.5 and neg_sig


def test_finbert_scoring_runs_only_on_new_headlines_and_caches(tmp_path: Path) -> None:
    data_dir = tmp_path / "data"
    data_dir.mkdir()
    articles = [
        {"id": "art1", "title": "BEL bags major defence order", "url": "https://e/1", "published_at": "2026-12-03T10:00:00+05:30", "tickers": ["BEL"], "source": "ET"},
        {"id": "art2", "title": "Lupin gets USFDA warning letter", "url": "https://e/2", "published_at": "2026-12-03T09:00:00+05:30", "tickers": ["LUPIN"], "source": "MC"},
    ]
    (data_dir / "news.json").write_text(
        json.dumps({"source": "rss-aggregator", "as_of": "2026-12-03T12:00:00+05:30", "freshness": "fresh", "articles": articles}),
        encoding="utf-8",
    )

    calls: list[str] = []

    def fake_finbert(text: str) -> list[dict[str, object]]:
        calls.append(text)
        if "warning" in text.lower():
            return [{"label": "negative", "score": 0.94}]
        return [{"label": "positive", "score": 0.91}]

    first = score_news.run_score_news(data_dir=data_dir, use_finbert=True, finbert_fn=fake_finbert)
    assert len(calls) == 2
    assert first["articles"][0]["sentiment_method"] == "finbert"
    assert first["articles"][0]["sentiment"] == 0.91
    assert first["articles"][1]["sentiment"] == -0.94

    # Second run with same articles must hit cache and invoke FinBERT 0 times
    calls.clear()
    second = score_news.run_score_news(data_dir=data_dir, use_finbert=True, finbert_fn=fake_finbert)
    assert len(calls) == 0
    assert second["articles"][0]["sentiment"] == 0.91


def test_finbert_failure_falls_back_gracefully_to_rules(tmp_path: Path) -> None:
    data_dir = tmp_path / "data"
    data_dir.mkdir()
    (data_dir / "news.json").write_text(
        json.dumps(
            {
                "source": "rss-aggregator",
                "as_of": "2026-12-03T12:00:00+05:30",
                "freshness": "fresh",
                "articles": [
                    {
                        "id": "art-fail",
                        "title": "ICICI Bank Q3 profit jumps and beats estimates",
                        "url": "https://e/3",
                        "published_at": "2026-12-03T10:00:00+05:30",
                        "tickers": ["ICICIBANK"],
                        "source": "ET",
                    }
                ],
            }
        ),
        encoding="utf-8",
    )

    def broken_finbert(_text: str) -> list[dict[str, object]]:
        raise RuntimeError("model download failed")

    res = score_news.run_score_news(data_dir=data_dir, use_finbert=True, finbert_fn=broken_finbert)
    art = res["articles"][0]
    assert art["sentiment_method"] == "rules"
    assert art["sentiment"] > 0


@pytest.mark.parametrize(
    ("title", "expected"),
    [
        ("Tata Motors Share Price - Live NSE: TMCV Stock Price & Chart - Upstox", True),
        ("HDFC Bank Limited (HDFCBANK.NS) Stock Price, News, Quote & History - Yahoo! Finance Canada", True),
        ("Shriram Finance Limited Market Cap \u2013 NSE:SHRIRAMFIN - TradingView", True),
        ("BHEL Share Price - Upstox", True),
        ("NSE:SBIN Chartbild von SANJAYPATIDAR_ - TradingView", True),
        ("Hindustan Unilever Share Price Falls 2.02% on Weak Trade - Univest", False),
        ("Sun Pharma share price today: stock jumps 4% on USFDA nod", False),
        ("BEL receives orders worth Rs 1,035 crore", False),
    ],
)
def test_quote_pages_are_not_news(title: str, expected: bool) -> None:
    assert fetch_news.is_quote_page(title) is expected


def test_event_keywords_match_whole_words() -> None:
    assert score_news.classify_event_type("Cholamandalam Investment QIP: Equity Shares Issued") == "other"
    assert score_news.classify_event_type("Tata Motors to train their loan staff") == "other"
    assert score_news.classify_event_type("Samvardhana Motherson Postal Ballot Notice Published") == "other"
    assert score_news.classify_event_type("Lupin gets ANDA approval") == "USFDA"
    assert score_news.classify_event_type("BHEL Q3FY27 numbers due") == "results"


def test_match_tickers_ignores_similarly_named_companies() -> None:
    aliases = fetch_news.load_aliases()
    assert fetch_news.match_tickers("L&T Technology Services stock forecast", aliases) == []
    assert fetch_news.match_tickers("NTPC Green Energy update", aliases) == []
    assert fetch_news.match_tickers("NTPC and NTPC Green Energy sign pact", aliases) == ["NTPC"]
