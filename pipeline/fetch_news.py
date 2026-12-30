from __future__ import annotations

import argparse
import hashlib
import html
import re
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta
from email.utils import parsedate_to_datetime
from pathlib import Path
from typing import Any
from urllib.parse import parse_qsl, quote_plus, urlencode, urlparse, urlunparse

import requests

from pipeline.common import (
    CONFIG_DIR,
    DATA_DIR,
    IST,
    load_json_safe,
    mask_other_companies,
    now_ist_iso,
    update_meta,
    with_retries,
    write_json_atomic,
)
from pipeline.fetch_prices import load_watchlist_tickers

STATIC_RSS_FEEDS: list[tuple[str, str]] = [
    ("ET Markets", "https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms"),
    ("ET Stocks", "https://economictimes.indiatimes.com/markets/stocks/rssfeeds/2146842.cms"),
    ("Moneycontrol Top", "https://www.moneycontrol.com/rss/MCtopnews.xml"),
    ("Moneycontrol Markets", "https://www.moneycontrol.com/rss/marketreports.xml"),
]

RETENTION_DAYS = 14
MAX_ARTICLES_PER_TICKER = 30
TRACKING_QUERY_PREFIXES = ("utm_", "gaa_", "fbclid", "gclid", "ocid", "ref")
USER_AGENT = "Mozilla/5.0 (compatible; PortfolioIntelBot/1.0)"


def load_aliases(aliases_path: Path | None = None) -> dict[str, list[str]]:
    """Load ticker -> alias strings from pipeline/config/aliases.json."""
    path = aliases_path or (CONFIG_DIR / "aliases.json")
    raw = load_json_safe(path, {})
    if not isinstance(raw, dict):
        return {}
    cleaned: dict[str, list[str]] = {}
    for ticker, aliases in raw.items():
        if isinstance(aliases, list):
            cleaned[str(ticker).strip().upper()] = [
                str(a).strip().lower() for a in aliases if str(a).strip()
            ]
    return cleaned


def normalize_title(title: str) -> str:
    """Normalize headline for deduplication across syndications."""
    text = html.unescape(title).strip()
    # Strip trailing source attribution such as " - Economic Times" or " | Mint"
    text = re.sub(r"\s+[-|]\s+[^-|]{2,45}$", "", text)
    text = re.sub(r"[^a-z0-9\s]+", " ", text.lower())
    return re.sub(r"\s+", " ", text).strip()


def canonical_url(url: str) -> str:
    """Strip tracking query parameters and normalize URL."""
    raw = url.strip()
    if not raw:
        return ""
    try:
        parsed = urlparse(raw)
        kept_query = [
            (k, v)
            for k, v in parse_qsl(parsed.query, keep_blank_values=False)
            if not k.lower().startswith(TRACKING_QUERY_PREFIXES)
        ]
        return urlunparse(
            (
                parsed.scheme.lower() or "https",
                parsed.netloc.lower(),
                parsed.path.rstrip("/"),
                "",
                urlencode(kept_query),
                "",
            )
        )
    except ValueError:
        return raw


def make_article_id(url: str, norm_title: str) -> str:
    """Deterministic short ID for deduplication, caching, and brief citations."""
    key = url or norm_title
    return hashlib.sha256(key.encode("utf-8")).hexdigest()[:12]


def parse_published_ist(raw_date: str | None, fallback_iso: str) -> str:
    """Parse RSS/Atom date string into ISO-8601 IST (+05:30)."""
    if not raw_date or not raw_date.strip():
        return fallback_iso
    cleaned = raw_date.strip()
    try:
        dt = parsedate_to_datetime(cleaned)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=IST)
        return dt.astimezone(IST).replace(microsecond=0).isoformat()
    except (TypeError, ValueError):
        pass
    try:
        dt = datetime.fromisoformat(cleaned.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=IST)
        return dt.astimezone(IST).replace(microsecond=0).isoformat()
    except ValueError:
        return fallback_iso


def parse_rss_bytes(xml_bytes: bytes, feed_name: str, fallback_iso: str) -> list[dict[str, str]]:
    """Parse RSS/Atom bytes using feedparser if available, else stdlib ElementTree."""
    try:
        import feedparser  # type: ignore[import-untyped]

        parsed = feedparser.parse(xml_bytes)
        items: list[dict[str, str]] = []
        for entry in getattr(parsed, "entries", []):
            title = html.unescape(str(entry.get("title", "")).strip())
            link = str(entry.get("link", "")).strip()
            summary = html.unescape(re.sub(r"<[^>]+>", " ", str(entry.get("summary", "")))).strip()
            pub_raw = str(entry.get("published", "") or entry.get("updated", "")).strip()
            if title and link:
                items.append(
                    {
                        "title": title,
                        "url": link,
                        "summary": summary,
                        "published_at": parse_published_ist(pub_raw, fallback_iso),
                        "feed_name": feed_name,
                    }
                )
        return items
    except Exception:  # noqa: BLE001
        pass

    try:
        root = ET.fromstring(xml_bytes)
    except ET.ParseError:
        sanitized = re.sub(
            rb"&(?!amp;|lt;|gt;|quot;|apos;|#[0-9]+;|#x[0-9a-fA-F]+;)",
            b"&amp;",
            xml_bytes,
        )
        root = ET.fromstring(sanitized)
    items = []
    # RSS 2.0 <item>
    for item in root.findall(".//item"):
        title = html.unescape((item.findtext("title") or "").strip())
        link = (item.findtext("link") or "").strip()
        desc = html.unescape(re.sub(r"<[^>]+>", " ", item.findtext("description") or "")).strip()
        pub_raw = (item.findtext("pubDate") or "").strip()
        if title and link:
            items.append(
                {
                    "title": title,
                    "url": link,
                    "summary": desc,
                    "published_at": parse_published_ist(pub_raw, fallback_iso),
                    "feed_name": feed_name,
                }
            )
    if items:
        return items

    # Atom <entry>
    ns = {"atom": "http://www.w3.org/2005/Atom"}
    for entry in root.findall(".//atom:entry", ns):
        title = html.unescape((entry.findtext("atom:title", default="", namespaces=ns)).strip())
        link_el = entry.find("atom:link", ns)
        link = (link_el.attrib.get("href", "") if link_el is not None else "").strip()
        summary = html.unescape(
            re.sub(r"<[^>]+>", " ", entry.findtext("atom:summary", default="", namespaces=ns))
        ).strip()
        pub_raw = (
            entry.findtext("atom:published", default="", namespaces=ns)
            or entry.findtext("atom:updated", default="", namespaces=ns)
        ).strip()
        if title and link:
            items.append(
                {
                    "title": title,
                    "url": link,
                    "summary": summary,
                    "published_at": parse_published_ist(pub_raw, fallback_iso),
                    "feed_name": feed_name,
                }
            )
    return items


def fetch_rss_feed(url: str, feed_name: str, fallback_iso: str) -> list[dict[str, str]]:
    """Fetch and parse one RSS URL with timeout and retry isolation."""
    def _call() -> bytes:
        resp = requests.get(url, timeout=12, headers={"User-Agent": USER_AGENT})
        resp.raise_for_status()
        return resp.content

    content = with_retries(_call, retries=1, delay_sec=1.0, timeout_sec=15.0)
    return parse_rss_bytes(content, feed_name, fallback_iso)


def match_tickers(text: str, aliases: dict[str, list[str]]) -> list[str]:
    """Return sorted watchlist tickers whose aliases appear in text with safe boundaries."""
    unescaped = f" {html.unescape(text)} "
    matched: list[str] = []
    for ticker, terms in aliases.items():
        lowered = mask_other_companies(unescaped, ticker).lower()
        for term in terms:
            escaped = re.escape(term)
            pattern = rf"(?<![a-z0-9]){escaped}(?![a-z0-9])"
            if re.search(pattern, lowered):
                matched.append(ticker)
                break
    return sorted(matched)


# Quote/chart/profile pages that Google News indexes as articles; they carry no news.
_QUOTE_PAGE_RE = re.compile(
    r"\b(?:share|stock) price(?:\s*$|\s*[-,:|(]|\s+(?:today|live|forecast|quote|chart|and chart|&))"
    r"|\boption chain\b|\bincome statement, balance sheet\b"
    r"|\bmarket cap\s*(?:$|[-–—|])"
    r"|\bchartbild\b|\bholding history\b|\bstock analysis\s*(?:$|[-|])"
    r"|\bstock forecast & analyst\b|\bcorporate actions: latest\b",
    re.I,
)
_PRICE_MOVE_RE = re.compile(
    r"\b(?:falls?|fell|drops?|slips?|slumps?|tumbles?|sinks?|declines?|down|lower|rises?|rose|gains?|jumps?|surges?"
    r"|soars?|rall(?:y|ies)|climbs?|up|higher|hits?)\b",
    re.I,
)


def is_quote_page(title: str) -> bool:
    """True for evergreen price/quote pages, unless the headline reports an actual move."""
    text = re.sub(r"\s+", " ", html.unescape(title)).strip()
    return bool(_QUOTE_PAGE_RE.search(text)) and not _PRICE_MOVE_RE.search(text)


def _google_news_rss_url(query: str) -> str:
    return (
        "https://news.google.com/rss/search"
        f"?q={quote_plus(query)}&hl=en-IN&gl=IN&ceid=IN:en"
    )


def deduplicate_and_retain(
    raw_articles: list[dict[str, Any]],
    aliases: dict[str, list[str]],
    *,
    now_dt: datetime,
    as_of: str,
) -> list[dict[str, Any]]:
    """Deduplicate by URL/normalized title, tag tickers, filter 14d, cap 30/ticker."""
    cutoff = now_dt - timedelta(days=RETENTION_DAYS)
    seen_urls: set[str] = set()
    seen_titles: set[str] = set()
    candidates: list[dict[str, Any]] = []

    for art in raw_articles:
        title = str(art.get("title", "")).strip()
        url = canonical_url(str(art.get("url", "")))
        if not title or not url or is_quote_page(title):
            continue

        norm = normalize_title(title)
        if not norm or url in seen_urls or norm in seen_titles:
            continue

        pub_str = str(art.get("published_at") or as_of)
        try:
            pub_dt = datetime.fromisoformat(pub_str)
            if pub_dt.tzinfo is None:
                pub_dt = pub_dt.replace(tzinfo=IST)
        except ValueError:
            pub_dt = now_dt

        if pub_dt < cutoff:
            continue

        summary = str(art.get("summary", ""))
        tagged = match_tickers(f"{title} {summary}", aliases)
        if not tagged:
            continue

        seen_urls.add(url)
        seen_titles.add(norm)
        candidates.append(
            {
                "id": str(art.get("id") or make_article_id(url, norm)),
                "title": title,
                "url": url,
                "published_at": pub_dt.astimezone(IST).replace(microsecond=0).isoformat(),
                "tickers": tagged,
                "event_type": art.get("event_type", "other"),
                "sentiment": art.get("sentiment"),
                "sentiment_method": art.get("sentiment_method"),
                "sentiment_signals": art.get("sentiment_signals", []),
                "source": str(art.get("feed_name") or art.get("source") or "rss"),
                "as_of": as_of,
                "freshness": "fresh",
            }
        )

    candidates.sort(key=lambda item: item["published_at"], reverse=True)

    ticker_counts: dict[str, int] = {}
    retained: list[dict[str, Any]] = []
    for item in candidates:
        kept_tickers: list[str] = []
        for t in item["tickers"]:
            count = ticker_counts.get(t, 0)
            if count < MAX_ARTICLES_PER_TICKER:
                kept_tickers.append(t)
                ticker_counts[t] = count + 1
        if kept_tickers:
            item["tickers"] = kept_tickers
            retained.append(item)

    return retained


def run_fetch_news(
    *,
    config_path: Path | None = None,
    aliases_path: Path | None = None,
    data_dir: Path = DATA_DIR,
    now_dt: datetime | None = None,
) -> dict[str, Any]:
    """Fetch Google News + ET Markets + Moneycontrol RSS, deduplicate, tag, and retain 14d."""
    current_dt = now_dt or datetime.now(IST).replace(microsecond=0)
    as_of = current_dt.astimezone(IST).replace(microsecond=0).isoformat()
    news_path = data_dir / "news.json"

    existing = load_json_safe(news_path, {"articles": []})
    previous_articles = existing.get("articles", []) if isinstance(existing, dict) else []

    watchlist = load_watchlist_tickers(config_path)
    aliases = load_aliases(aliases_path)
    # Ensure every watchlist ticker has at least its own ticker + name as fallback aliases
    for entry in watchlist:
        t = entry["ticker"]
        if t not in aliases:
            aliases[t] = [t.lower(), entry["name"].lower()]

    fetched: list[dict[str, Any]] = []
    succeeded_feeds = 0
    errors: list[str] = []

    for feed_name, feed_url in STATIC_RSS_FEEDS:
        try:
            items = fetch_rss_feed(feed_url, feed_name, as_of)
            fetched.extend(items)
            succeeded_feeds += 1
        except Exception as exc:  # noqa: BLE001
            errors.append(f"{feed_name}: {exc.__class__.__name__}")

    for entry in watchlist:
        ticker = entry["ticker"]
        company = entry["name"]
        query = f'"{company}" OR {ticker} NSE'
        try:
            items = fetch_rss_feed(_google_news_rss_url(query), f"Google News ({ticker})", as_of)
            fetched.extend(items)
            succeeded_feeds += 1
        except Exception as exc:  # noqa: BLE001
            errors.append(f"GNews-{ticker}: {exc.__class__.__name__}")

    if succeeded_feeds == 0 and previous_articles:
        # Full outage fallback: keep previous articles marked stale
        retained = []
        for art in previous_articles:
            if isinstance(art, dict):
                copy = dict(art)
                copy["freshness"] = "stale"
                retained.append(copy)
        freshness = "stale"
        reason: str | None = "; ".join(errors[:3]) or "All RSS feeds failed"
    else:
        combined = fetched + [a for a in previous_articles if isinstance(a, dict)]
        retained = deduplicate_and_retain(combined, aliases, now_dt=current_dt, as_of=as_of)
        freshness = "fresh" if succeeded_feeds > 0 else "stale"
        reason = "; ".join(errors[:3]) if errors else None

    payload = {
        "source": "rss-aggregator",
        "as_of": as_of,
        "freshness": freshness,
        "articles": retained,
    }
    write_json_atomic(news_path, payload)
    update_meta(
        "news",
        source="rss-aggregator",
        as_of=as_of,
        freshness=freshness,
        count=len(retained),
        reason=reason,
        data_dir=data_dir,
    )
    return payload


def main() -> None:
    parser = argparse.ArgumentParser(description="Fetch and tag NSE news from RSS feeds.")
    parser.add_argument("--config", type=Path, default=None, help="Path to watchlist.json")
    parser.add_argument("--aliases", type=Path, default=None, help="Path to aliases.json")
    parser.add_argument("--data-dir", type=Path, default=DATA_DIR, help="Output data directory")
    args = parser.parse_args()
    result = run_fetch_news(
        config_path=args.config,
        aliases_path=args.aliases,
        data_dir=args.data_dir,
    )
    print(f"news: {len(result['articles'])} articles, freshness={result['freshness']}")


if __name__ == "__main__":
    main()
