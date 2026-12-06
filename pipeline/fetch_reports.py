from __future__ import annotations

import argparse
import asyncio
import json
import os
import re
import tempfile
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

from pypdf import PdfReader

from pipeline.common import (
    CONFIG_DIR,
    DATA_DIR,
    IST,
    load_json_safe,
    now_ist_iso,
    update_meta,
    write_json_atomic,
)
from pipeline.llm import complete_json

DEFAULT_CHANNEL = "EquityResearchReportsbyMWIZ"

KNOWN_BROKERS: tuple[tuple[str, str], ...] = (
    ("motilal", "Motilal Oswal"),
    ("mofs", "Motilal Oswal"),
    ("kotak", "Kotak Institutional Equities"),
    ("kie", "Kotak Institutional Equities"),
    ("icici", "ICICI Securities"),
    ("isec", "ICICI Securities"),
    ("nuvama", "Nuvama"),
    ("edelweiss", "Nuvama"),
    ("jefferies", "Jefferies"),
    ("nomura", "Nomura"),
    ("goldman", "Goldman Sachs"),
    ("morgan stanley", "Morgan Stanley"),
    ("bofa", "BofA Securities"),
    ("jpmorgan", "J.P. Morgan"),
    ("jp morgan", "J.P. Morgan"),
    ("citi", "Citi"),
    ("ubs", "UBS"),
    ("clsa", "CLSA"),
    ("hsbc", "HSBC"),
    ("macquarie", "Macquarie"),
    ("bernstein", "Bernstein"),
    ("bnp", "BNP Paribas"),
    ("axis", "Axis Securities"),
    ("hdfc sec", "HDFC Securities"),
    ("hdfc_sec", "HDFC Securities"),
    ("emkay", "Emkay Global"),
    ("jm fin", "JM Financial"),
    ("jm_", "JM Financial"),
    ("anand rathi", "Anand Rathi"),
    ("systematix", "Systematix"),
    ("prabhudas", "Prabhudas Lilladher"),
    ("antique", "Antique Stock Broking"),
    ("iifl", "IIFL Securities"),
    ("elara", "Elara Capital"),
    ("dam capital", "DAM Capital"),
    ("sharekhan", "Sharekhan"),
    ("bobcaps", "BOBCAPS"),
    ("sbi sec", "SBI Securities"),
    ("ventura", "Ventura"),
    ("dolat", "Dolat Capital"),
    ("centr", "Centrum"),
    ("investec", "Investec"),
)

STOCK_REPORT_SCHEMA: dict[str, Any] = {
    "type": "object",
    "required": ["broker", "report_date", "title", "rating", "summary", "key_points", "catalysts", "risks"],
    "properties": {
        "broker": {"type": "string"},
        "report_date": {"type": "string"},
        "title": {"type": "string"},
        "rating": {"type": "string"},
        "target_price": {"type": ["number", "null"]},
        "cmp_in_report": {"type": ["number", "null"]},
        "valuation_basis": {"type": "string"},
        "summary": {"type": "string"},
        "detailed_summary": {"type": "string"},
        "financial_highlights": {"type": "array", "items": {"type": "string"}},
        "key_points": {"type": "array", "items": {"type": "string"}},
        "catalysts": {"type": "array", "items": {"type": "string"}},
        "risks": {"type": "array", "items": {"type": "string"}},
    },
}

MACRO_REPORT_SCHEMA: dict[str, Any] = {
    "type": "object",
    "required": ["broker", "report_date", "title", "scope", "sectors", "summary", "key_takeaways", "market_implication"],
    "properties": {
        "broker": {"type": "string"},
        "report_date": {"type": "string"},
        "title": {"type": "string"},
        "scope": {"type": "string"},
        "sectors": {"type": "array", "items": {"type": "string"}},
        "summary": {"type": "string"},
        "detailed_summary": {"type": "string"},
        "key_takeaways": {"type": "array", "items": {"type": "string"}},
        "market_implication": {"type": "string"},
    },
}


def load_reports_config(config_path: Path | None = None) -> dict[str, Any]:
    path = config_path or (CONFIG_DIR / "reports.json")
    return load_json_safe(
        path,
        {
            "channel": DEFAULT_CHANNEL,
            "lookback_days": 90,
            "max_messages_per_run": 500,
            "max_backfill_messages": 10000,
            "max_pdf_pages": 12,
            "max_text_chars": 20000,
            "max_stock_reports": 250,
            "max_macro_reports": 100,
            "macro_keywords": ["macro", "economy", "strategy", "rbi", "inflation", "gdp", "fii", "flows"],
            "sector_keywords": ["defence", "industrials", "banking", "pharma", "chemicals", "energy", "auto", "it services"],
        },
    )


def normalize_channel_handle(raw: str | None) -> str:
    val = (raw or DEFAULT_CHANNEL).strip()
    val = re.sub(r"^https?://t\.me/(?:s/)?", "", val, flags=re.I)
    return val.strip("/@").split("/")[0] or DEFAULT_CHANNEL


def load_watchlist_matchers(
    watchlist_path: Path | None = None,
    aliases_path: Path | None = None,
) -> dict[str, list[str]]:
    wl = load_json_safe(watchlist_path or (CONFIG_DIR / "watchlist.json"), {"tickers": []})
    al = load_json_safe(aliases_path or (CONFIG_DIR / "aliases.json"), {})

    terms_by_ticker: dict[str, list[str]] = {}
    for entry in wl.get("tickers", []):
        if isinstance(entry, str):
            ticker = entry.strip().upper()
            name = ""
        elif isinstance(entry, dict):
            ticker = str(entry.get("ticker", "")).strip().upper()
            name = str(entry.get("name", "")).strip()
        else:
            continue
        if not ticker:
            continue
        aliases = set()
        aliases.add(ticker)
        if name:
            cleaned_name = re.sub(r"\s+limited$", "", name, flags=re.I).strip()
            if cleaned_name:
                aliases.add(cleaned_name.lower())
        raw_aliases = al.get(ticker, [])
        if isinstance(raw_aliases, list):
            for a in raw_aliases:
                s = str(a).strip()
                if s:
                    aliases.add(s.lower())
        terms_by_ticker[ticker] = sorted(aliases)
    return terms_by_ticker


def infer_broker_from_filename(filename: str) -> str:
    low = re.sub(r"[_\-\.\+]+", " ", filename.lower())
    for needle, display in KNOWN_BROKERS:
        if needle in low:
            return display
    return "Unknown Broker"


def _normalize_filename_tokens(filename: str) -> str:
    stem = re.sub(r"\.pdf$", "", filename, flags=re.I)
    spaced = re.sub(r"[_\-\.\(\)\[\]/,+]+", " ", stem)
    return re.sub(r"\s+", " ", spaced).strip()


def classify_report_filename(
    filename: str,
    watchlist_matchers: dict[str, list[str]],
    macro_keywords: list[str],
    sector_keywords: list[str],
) -> dict[str, Any]:
    """
    Filter strictly using the PDF filename before downloading.
    Returns: {"category": "stock"|"macro"|"sector"|"discard", "tickers": [...], "matched_terms": [...]}
    """
    if not filename or not filename.lower().strip().endswith(".pdf"):
        return {"category": "discard", "tickers": [], "matched_terms": []}

    raw_clean = _normalize_filename_tokens(filename)
    low_clean = raw_clean.lower()

    matched_tickers: list[str] = []
    matched_terms: list[str] = []

    for ticker, terms in watchlist_matchers.items():
        hit = False
        # Exact ticker symbol check: short <=3 char symbols require uppercase token boundaries
        if len(ticker) <= 3:
            if re.search(rf"(?<![A-Za-z0-9]){re.escape(ticker)}(?![A-Za-z0-9])", raw_clean):
                hit = True
                matched_terms.append(ticker)
        else:
            if re.search(rf"(?<![a-z0-9]){re.escape(ticker.lower())}(?![a-z0-9])", low_clean):
                hit = True
                matched_terms.append(ticker)

        if not hit:
            for term in terms:
                t_low = term.lower().strip()
                if len(t_low) <= 3:
                    # Skip ambiguous lowercase <=3-char aliases unless exact uppercase ticker matched above
                    continue
                if re.search(rf"(?<![a-z0-9]){re.escape(t_low)}(?![a-z0-9])", low_clean):
                    hit = True
                    matched_terms.append(term)
                    break

        if hit:
            matched_tickers.append(ticker)

    if matched_tickers:
        return {
            "category": "stock",
            "tickers": sorted(set(matched_tickers)),
            "matched_terms": matched_terms,
        }

    macro_hits = [
        kw for kw in macro_keywords
        if re.search(rf"(?<![a-z0-9]){re.escape(kw.lower())}(?![a-z0-9])", low_clean)
    ]
    if macro_hits:
        return {
            "category": "macro",
            "tickers": [],
            "matched_terms": macro_hits[:4],
        }

    sector_hits = [
        kw for kw in sector_keywords
        if re.search(rf"(?<![a-z0-9]){re.escape(kw.lower())}(?![a-z0-9])", low_clean)
    ]
    if sector_hits:
        return {
            "category": "sector",
            "tickers": [],
            "matched_terms": sector_hits[:4],
        }

    return {"category": "discard", "tickers": [], "matched_terms": []}


def extract_pdf_text(pdf_path: Path, max_pages: int = 10, max_chars: int = 12000) -> str:
    """Extract clean readable text from the executive summary pages of a PDF (supports AES decryption)."""
    reader = PdfReader(str(pdf_path))
    if getattr(reader, "is_encrypted", False):
        try:
            if reader.decrypt("") == 0:
                return ""
        except Exception:  # noqa: BLE001
            return ""
    chunks: list[str] = []
    total_chars = 0
    for page in reader.pages[:max_pages]:
        text = page.extract_text() or ""
        cleaned = re.sub(r"[ \t]+", " ", text)
        cleaned = re.sub(r"\n{3,}", "\n\n", cleaned).strip()
        if not cleaned:
            continue
        remaining = max_chars - total_chars
        if remaining <= 0:
            break
        chunks.append(cleaned[:remaining])
        total_chars += len(cleaned[:remaining])
    return "\n\n".join(chunks).strip()


def _number_in_source(value: float | None, text: str) -> bool:
    if value is None:
        return True
    normalized = text.replace(",", "")
    candidates = {
        str(int(round(value))),
        f"{value:.1f}",
        f"{value:.2f}",
        str(value).rstrip("0").rstrip("."),
    }
    return any(tok in normalized for tok in candidates if tok)


def _fallback_excerpt(text: str, max_len: int = 320) -> str:
    compact = re.sub(r"\s+", " ", text).strip()
    if len(compact) <= max_len:
        return compact
    return compact[: max_len - 3].rstrip() + "..."


def synthesize_stock_report(
    *,
    filename: str,
    tickers: list[str],
    published_at: str,
    pdf_text: str,
    message_id: int,
    config_path: Path | None = None,
) -> dict[str, Any]:
    broker_guess = infer_broker_from_filename(filename)
    date_default = published_at[:10]
    clean_title = _normalize_filename_tokens(filename)

    sys_prompt = (
        "You are an institutional Indian equity research assistant. Extract ONLY factual details explicitly present "
        "in the provided sell-side PDF excerpt. NEVER invent or extrapolate target prices, ratings, or EPS numbers. "
        "If rating or target_price is not explicitly stated, set rating='Not Rated' and target_price=null. "
        "Include: (1) a concise 2-sentence 'summary', (2) a thorough multi-paragraph 'detailed_summary' covering "
        "quarterly results (e.g., Q2FY27 revenue/EBITDA/PAT/margins), segment performance, management guidance, "
        "valuation methodology, and thesis nuances, (3) 'valuation_basis' (e.g., '24x FY28E EPS' or ''), and "
        "(4) factual 'financial_highlights' bullets. Return strict JSON matching the requested schema."
    )
    user_prompt = json.dumps(
        {
            "filename": filename,
            "matched_tickers": tickers,
            "fallback_broker": broker_guess,
            "fallback_date": date_default,
            "pdf_excerpt": pdf_text,
        },
        ensure_ascii=False,
    )

    llm_res = complete_json(sys_prompt, user_prompt, STOCK_REPORT_SCHEMA, config_path=config_path)
    if llm_res and isinstance(llm_res.get("data"), dict):
        d = llm_res["data"]
        tp = d.get("target_price")
        cmp_val = d.get("cmp_in_report")
        # Ground target_price / cmp_in_report strictly against PDF text to prevent hallucination
        if isinstance(tp, (int, float)) and not _number_in_source(float(tp), pdf_text):
            tp = None
        if isinstance(cmp_val, (int, float)) and not _number_in_source(float(cmp_val), pdf_text):
            cmp_val = None

        short_summary = str(d.get("summary") or _fallback_excerpt(pdf_text)).strip()
        detailed_summary = str(d.get("detailed_summary") or short_summary or _fallback_excerpt(pdf_text, 1600)).strip()

        return {
            "id": f"tg-{message_id}",
            "message_id": message_id,
            "filename": filename,
            "tickers": tickers,
            "broker": str(d.get("broker") or broker_guess).strip() or broker_guess,
            "report_date": str(d.get("report_date") or date_default)[:10],
            "published_at": published_at,
            "title": str(d.get("title") or clean_title).strip() or clean_title,
            "rating": str(d.get("rating") or "Not Rated").strip() or "Not Rated",
            "target_price": round(float(tp), 2) if isinstance(tp, (int, float)) else None,
            "cmp_in_report": round(float(cmp_val), 2) if isinstance(cmp_val, (int, float)) else None,
            "valuation_basis": str(d.get("valuation_basis") or "").strip(),
            "summary": short_summary,
            "detailed_summary": detailed_summary,
            "financial_highlights": [str(x).strip() for x in d.get("financial_highlights", [])[:6] if str(x).strip()],
            "key_points": [str(x).strip() for x in d.get("key_points", [])[:6] if str(x).strip()],
            "catalysts": [str(x).strip() for x in d.get("catalysts", [])[:4] if str(x).strip()],
            "risks": [str(x).strip() for x in d.get("risks", [])[:4] if str(x).strip()],
            "ai_synthesized": True,
            "model": llm_res.get("model"),
        }

    return {
        "id": f"tg-{message_id}",
        "message_id": message_id,
        "filename": filename,
        "tickers": tickers,
        "broker": broker_guess,
        "report_date": date_default,
        "published_at": published_at,
        "title": clean_title,
        "rating": "Not Rated",
        "target_price": None,
        "cmp_in_report": None,
        "valuation_basis": "",
        "summary": _fallback_excerpt(pdf_text) or "Extracted text unavailable (LLM skipped/unconfigured).",
        "detailed_summary": _fallback_excerpt(pdf_text, 1600) or "Extracted text unavailable (LLM skipped/unconfigured).",
        "financial_highlights": [],
        "key_points": [],
        "catalysts": [],
        "risks": [],
        "ai_synthesized": False,
        "model": None,
    }


def synthesize_macro_report(
    *,
    filename: str,
    category: str,
    published_at: str,
    pdf_text: str,
    message_id: int,
    config_path: Path | None = None,
) -> dict[str, Any]:
    broker_guess = infer_broker_from_filename(filename)
    date_default = published_at[:10]
    clean_title = _normalize_filename_tokens(filename)
    default_scope = "Sector" if category == "sector" else "India Macro"

    sys_prompt = (
        "You are an institutional Indian macro and sector strategist. Summarize ONLY factual takeaways from "
        "the supplied sell-side macro/sector report excerpt. NEVER invent numbers or forecasts not in the text. "
        "Include both a concise 2-sentence 'summary' and a multi-paragraph 'detailed_summary' covering key macro/policy "
        "indicators, sector impacts, and market positioning nuances. Return strict JSON matching the requested schema."
    )
    user_prompt = json.dumps(
        {
            "filename": filename,
            "category_hint": default_scope,
            "fallback_broker": broker_guess,
            "fallback_date": date_default,
            "pdf_excerpt": pdf_text,
        },
        ensure_ascii=False,
    )

    llm_res = complete_json(sys_prompt, user_prompt, MACRO_REPORT_SCHEMA, config_path=config_path)
    if llm_res and isinstance(llm_res.get("data"), dict):
        d = llm_res["data"]
        short_summary = str(d.get("summary") or _fallback_excerpt(pdf_text)).strip()
        detailed_summary = str(d.get("detailed_summary") or short_summary or _fallback_excerpt(pdf_text, 1600)).strip()
        return {
            "id": f"tg-{message_id}",
            "message_id": message_id,
            "filename": filename,
            "broker": str(d.get("broker") or broker_guess).strip() or broker_guess,
            "report_date": str(d.get("report_date") or date_default)[:10],
            "published_at": published_at,
            "title": str(d.get("title") or clean_title).strip() or clean_title,
            "scope": str(d.get("scope") or default_scope).strip() or default_scope,
            "sectors": [str(s).strip() for s in d.get("sectors", [])[:5] if str(s).strip()],
            "summary": short_summary,
            "detailed_summary": detailed_summary,
            "key_takeaways": [str(x).strip() for x in d.get("key_takeaways", [])[:6] if str(x).strip()],
            "market_implication": str(d.get("market_implication") or "").strip(),
            "ai_synthesized": True,
            "model": llm_res.get("model"),
        }

    return {
        "id": f"tg-{message_id}",
        "message_id": message_id,
        "filename": filename,
        "broker": broker_guess,
        "report_date": date_default,
        "published_at": published_at,
        "title": clean_title,
        "scope": default_scope,
        "sectors": [],
        "summary": _fallback_excerpt(pdf_text) or "Extracted text unavailable (LLM skipped/unconfigured).",
        "detailed_summary": _fallback_excerpt(pdf_text, 1600) or "Extracted text unavailable (LLM skipped/unconfigured).",
        "key_takeaways": [],
        "market_implication": "",
        "ai_synthesized": False,
        "model": None,
    }


def _extract_attachment_filename(message: Any) -> str | None:
    doc = getattr(message, "document", None)
    if doc is not None:
        for attr in getattr(doc, "attributes", []) or []:
            fname = getattr(attr, "file_name", None)
            if isinstance(fname, str) and fname.strip():
                return fname.strip()
    file_obj = getattr(message, "file", None)
    fname = getattr(file_obj, "name", None) if file_obj is not None else None
    if isinstance(fname, str) and fname.strip():
        return fname.strip()
    return None


def _msg_dt_ist(raw_dt: Any) -> datetime:
    if raw_dt is None:
        return datetime.now(IST)
    if getattr(raw_dt, "tzinfo", None) is None:
        return raw_dt.replace(tzinfo=IST)
    return raw_dt.astimezone(IST)


async def _collect_channel_messages(
    client: Any,
    entity: Any,
    *,
    min_id: int,
    max_msgs: int,
    max_backfill_msgs: int,
    lookback_days: int,
    backfill: bool,
) -> list[Any]:
    cutoff_dt = datetime.now(IST) - timedelta(days=max(1, lookback_days))
    if min_id <= 0 or backfill:
        collected: list[Any] = []
        async for msg in client.iter_messages(entity, limit=max_backfill_msgs):
            raw_dt = getattr(msg, "date", None)
            if raw_dt is not None and _msg_dt_ist(raw_dt) < cutoff_dt:
                break
            collected.append(msg)
        return collected

    messages = await client.get_messages(entity, limit=max_msgs, min_id=min_id)
    return [
        m for m in messages
        if getattr(m, "date", None) is None or _msg_dt_ist(getattr(m, "date", None)) >= cutoff_dt
    ]


async def _scan_channel_async(
    *,
    api_id: int,
    api_hash: str,
    session_str: str,
    channel: str,
    min_id: int,
    cfg: dict[str, Any],
    watchlist_matchers: dict[str, list[str]],
    lookback_days: int = 90,
    backfill: bool = False,
    existing_complete_ids: set[str] | None = None,
    llm_config_path: Path | None = None,
) -> dict[str, Any]:
    from telethon import TelegramClient
    from telethon.sessions import StringSession

    max_msgs = int(cfg.get("max_messages_per_run", 500))
    max_backfill_msgs = int(cfg.get("max_backfill_messages", 10000))
    max_pages = int(cfg.get("max_pdf_pages", 12))
    max_chars = int(cfg.get("max_text_chars", 20000))
    macro_kw = list(cfg.get("macro_keywords", []))
    sector_kw = list(cfg.get("sector_keywords", []))
    skip_ids = existing_complete_ids or set()

    max_stock = int(cfg.get("max_stock_reports", 250))
    max_macro = int(cfg.get("max_macro_reports", 100))

    new_stock_reports: list[dict[str, Any]] = []
    new_macro_reports: list[dict[str, Any]] = []
    scanned = 0
    matched_stock = 0
    matched_macro_sector = 0
    discarded = 0
    unreadable_pdfs = 0
    highest_id = min_id

    async with TelegramClient(StringSession(session_str), api_id, api_hash) as client:
        entity = await client.get_entity(channel)
        messages = await _collect_channel_messages(
            client,
            entity,
            min_id=min_id,
            max_msgs=max_msgs,
            max_backfill_msgs=max_backfill_msgs,
            lookback_days=lookback_days,
            backfill=backfill,
        )

        with tempfile.TemporaryDirectory(prefix="tg_reports_") as tmp_dir_str:
            tmp_dir = Path(tmp_dir_str)
            # Process newest-first so latest Q2FY27 & recent reports fill retention caps first
            for msg in sorted(messages, key=lambda m: getattr(m, "id", 0), reverse=True):
                msg_id = int(getattr(msg, "id", 0))
                if msg_id > highest_id:
                    highest_id = msg_id
                scanned += 1

                if f"tg-{msg_id}" in skip_ids:
                    continue

                filename = _extract_attachment_filename(msg)
                if not filename:
                    discarded += 1
                    continue

                match = classify_report_filename(filename, watchlist_matchers, macro_kw, sector_kw)
                category = match["category"]
                if category == "discard":
                    discarded += 1
                    continue

                if category == "stock" and len(new_stock_reports) >= max_stock:
                    continue
                if category != "stock" and len(new_macro_reports) >= max_macro:
                    continue

                raw_dt = getattr(msg, "date", None)
                pub_iso = _msg_dt_ist(raw_dt).replace(microsecond=0).isoformat() if raw_dt is not None else now_ist_iso()

                safe_name = re.sub(r"[^A-Za-z0-9._-]+", "_", Path(filename).name)
                dest_path = tmp_dir / f"{msg_id}_{safe_name}"
                try:
                    downloaded = await client.download_media(msg, file=str(dest_path))
                    if not downloaded or not Path(downloaded).exists():
                        unreadable_pdfs += 1
                        continue
                    pdf_text = extract_pdf_text(Path(downloaded), max_pages=max_pages, max_chars=max_chars)
                except Exception as pdf_exc:  # noqa: BLE001
                    print(f"[fetch_reports] skipping unreadable PDF {filename} (msg={msg_id}): {pdf_exc.__class__.__name__}")
                    unreadable_pdfs += 1
                    continue
                finally:
                    if dest_path.exists():
                        dest_path.unlink(missing_ok=True)

                if len(pdf_text) < 80:
                    unreadable_pdfs += 1
                    continue

                if category == "stock":
                    matched_stock += 1
                    new_stock_reports.append(
                        synthesize_stock_report(
                            filename=filename,
                            tickers=match["tickers"],
                            published_at=pub_iso,
                            pdf_text=pdf_text,
                            message_id=msg_id,
                            config_path=llm_config_path,
                        )
                    )
                else:
                    matched_macro_sector += 1
                    new_macro_reports.append(
                        synthesize_macro_report(
                            filename=filename,
                            category=category,
                            published_at=pub_iso,
                            pdf_text=pdf_text,
                            message_id=msg_id,
                            config_path=llm_config_path,
                        )
                    )

    return {
        "highest_id": highest_id,
        "scanned": scanned,
        "matched_stock": matched_stock,
        "matched_macro_sector": matched_macro_sector,
        "discarded": discarded,
        "unreadable_pdfs": unreadable_pdfs,
        "stock_reports": new_stock_reports,
        "macro_reports": new_macro_reports,
    }


def _merge_reports(
    existing: list[dict[str, Any]],
    incoming: list[dict[str, Any]],
    cap: int,
) -> list[dict[str, Any]]:
    by_id: dict[str, dict[str, Any]] = {}
    for item in existing + incoming:
        if isinstance(item, dict) and item.get("id"):
            by_id[str(item["id"])] = item
    ordered = sorted(
        by_id.values(),
        key=lambda r: (str(r.get("report_date", "")), int(r.get("message_id", 0))),
        reverse=True,
    )
    return ordered[:cap]


def run_fetch_reports(
    *,
    config_dir: Path = CONFIG_DIR,
    data_dir: Path = DATA_DIR,
    lookback_days: int | None = None,
    backfill: bool = False,
) -> dict[str, Any]:
    """Scan configured public Telegram channel for sell-side PDFs matching watchlist or macro/sector."""
    as_of = now_ist_iso()
    reports_path = data_dir / "reports.json"
    cfg = load_reports_config(config_dir / "reports.json")
    effective_lookback = int(lookback_days if lookback_days is not None else cfg.get("lookback_days", 90))
    channel = normalize_channel_handle(os.environ.get("TELEGRAM_CHANNEL") or cfg.get("channel"))

    existing = load_json_safe(
        reports_path,
        {
            "source": "telegram-sellside",
            "channel": channel,
            "as_of": as_of,
            "freshness": "stale",
            "last_message_id": 0,
            "stats": {
                "scanned": 0,
                "matched_stock": 0,
                "matched_macro_sector": 0,
                "discarded": 0,
                "lookback_days": effective_lookback,
            },
            "stock_reports": [],
            "macro_reports": [],
        },
    )

    raw_api_id = os.environ.get("TELEGRAM_API_ID", "").strip()
    api_hash = os.environ.get("TELEGRAM_API_HASH", "").strip()
    session_str = os.environ.get("TELEGRAM_SESSION", "").strip()

    if not raw_api_id or not api_hash or not session_str:
        reason = "Telegram secrets missing (TELEGRAM_API_ID/TELEGRAM_API_HASH/TELEGRAM_SESSION)"
        payload = {
            **existing,
            "source": "telegram-sellside",
            "channel": channel,
            "as_of": existing.get("as_of") or as_of,
            "freshness": "stale",
            "reason": reason,
        }
        write_json_atomic(reports_path, payload)
        total = len(payload.get("stock_reports", [])) + len(payload.get("macro_reports", []))
        update_meta("reports", source="telegram-sellside", as_of=as_of, freshness="stale", count=total, reason=reason, data_dir=data_dir)
        return payload

    api_id = int(raw_api_id)
    watchlist_matchers = load_watchlist_matchers(config_dir / "watchlist.json", config_dir / "aliases.json")
    min_id = int(existing.get("last_message_id", 0) or 0)
    llm_cfg = config_dir / "llm.json"
    existing_complete_ids = {
        str(item.get("id"))
        for item in list(existing.get("stock_reports", [])) + list(existing.get("macro_reports", []))
        if isinstance(item, dict)
        and item.get("id")
        and item.get("ai_synthesized")
        and item.get("detailed_summary")
    }

    try:
        scan = asyncio.run(
            _scan_channel_async(
                api_id=api_id,
                api_hash=api_hash,
                session_str=session_str,
                channel=channel,
                min_id=min_id,
                cfg=cfg,
                watchlist_matchers=watchlist_matchers,
                lookback_days=effective_lookback,
                backfill=backfill,
                existing_complete_ids=existing_complete_ids,
                llm_config_path=llm_cfg if llm_cfg.exists() else None,
            )
        )
    except Exception as exc:  # noqa: BLE001
        print(f"[fetch_reports] scan exception: {exc.__class__.__name__}: {exc}")
        reason = f"Telegram scan failed ({exc.__class__.__name__})"
        payload = {
            **existing,
            "source": "telegram-sellside",
            "channel": channel,
            "freshness": "stale",
            "reason": reason,
        }
        write_json_atomic(reports_path, payload)
        total = len(payload.get("stock_reports", [])) + len(payload.get("macro_reports", []))
        update_meta("reports", source="telegram-sellside", as_of=as_of, freshness="stale", count=total, reason=reason, data_dir=data_dir)
        return payload

    merged_stock = _merge_reports(
        list(existing.get("stock_reports", [])),
        scan["stock_reports"],
        int(cfg.get("max_stock_reports", 250)),
    )
    merged_macro = _merge_reports(
        list(existing.get("macro_reports", [])),
        scan["macro_reports"],
        int(cfg.get("max_macro_reports", 100)),
    )
    stats = {
        "scanned": scan["scanned"],
        "matched_stock": scan["matched_stock"],
        "matched_macro_sector": scan["matched_macro_sector"],
        "discarded": scan["discarded"],
        "unreadable_pdfs": scan["unreadable_pdfs"],
        "lookback_days": effective_lookback,
    }
    payload = {
        "source": "telegram-sellside",
        "channel": channel,
        "as_of": as_of,
        "freshness": "fresh",
        "reason": None,
        "last_message_id": max(min_id, int(scan["highest_id"])),
        "stats": stats,
        "stock_reports": merged_stock,
        "macro_reports": merged_macro,
    }
    write_json_atomic(reports_path, payload)
    update_meta(
        "reports",
        source="telegram-sellside",
        as_of=as_of,
        freshness="fresh",
        count=len(merged_stock) + len(merged_macro),
        reason=None,
        data_dir=data_dir,
    )
    return payload


def main() -> None:
    parser = argparse.ArgumentParser(description="Fetch & synthesize sell-side PDF reports from Telegram.")
    parser.add_argument("--config-dir", type=Path, default=CONFIG_DIR)
    parser.add_argument("--data-dir", type=Path, default=DATA_DIR)
    parser.add_argument("--lookback-days", type=int, default=None, help="Scan up to N days back (default from config)")
    parser.add_argument("--backfill", action="store_true", help="Re-scan lookback window skipping already enriched IDs")
    args = parser.parse_args()

    res = run_fetch_reports(
        config_dir=args.config_dir,
        data_dir=args.data_dir,
        lookback_days=args.lookback_days,
        backfill=args.backfill,
    )
    print(
        f"reports: stock={len(res.get('stock_reports', []))} macro={len(res.get('macro_reports', []))} "
        f"freshness={res.get('freshness')}"
    )


if __name__ == "__main__":
    main()
