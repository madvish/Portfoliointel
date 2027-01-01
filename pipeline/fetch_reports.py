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
    mask_other_companies,
    now_ist_iso,
    update_meta,
    write_json_atomic,
)
from pipeline.llm import complete_json

DEFAULT_CHANNEL = "EquityResearchReportsbyMWIZ"

KNOWN_BROKERS: tuple[tuple[str, str], ...] = (
    ("motilal", "Motilal Oswal"),
    ("mofsl", "Motilal Oswal"),
    ("mofs", "Motilal Oswal"),
    ("kotak", "Kotak Institutional Equities"),
    ("kie", "Kotak Institutional Equities"),
    ("icicidirect", "ICICI Direct"),
    ("icici direct", "ICICI Direct"),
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
    ("citigroup", "Citi"),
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
    ("sharekhan", "Mirae Asset Sharekhan"),
    ("mirae", "Mirae Asset Sharekhan"),
    ("bobcaps", "BOBCAPS"),
    ("sbi sec", "SBI Securities"),
    ("sbicap", "SBICAP Securities"),
    ("ventura", "Ventura"),
    ("dolatcapital", "Dolat Capital"),
    ("dolat", "Dolat Capital"),
    ("geojit", "Geojit"),
    ("plindia", "Prabhudas Lilladher"),
    ("pl capital", "PL Capital"),
    ("idbi", "IDBI Capital"),
    ("nirmal", "Nirmal Bang"),
    ("krchoksey", "KRChoksey"),
    ("phillip", "PhillipCapital"),
    ("philip", "PhillipCapital"),
    ("iiflcap", "IIFL Securities"),
    ("centrum", "Centrum"),
    ("investec", "Investec"),
)

_SECTOR_QUALIFIERS: tuple[str, ...] = (
    "sector",
    "industry",
    "thematic",
    "review",
    "preview",
    "wrap",
    "outlook",
    "strategy",
    "monitor",
    "brief",
    "compendium",
    "tracker",
    "update",
)
_UNAMBIGUOUS_SECTOR_PHRASES: tuple[str, ...] = (
    "sector update",
    "sector report",
    "oil & gas",
    "oil and gas",
    "capital goods",
    "it services",
    "specialty chemicals",
    "consumer staples",
    "metals n mining",
    "metals & mining",
)
_SINGLE_STOCK_FN_RE = re.compile(
    r"(?:sees\s+\d+%\s+(?:upside|downside)|initiating\s+coverage|result\s+update|investor\s+day|\bltd\b|\blimited\b)",
    re.I,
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


_UNRELIABLE_TEXT_BROKERS = {"UBS", "Citi", "Centrum", "ICICI Securities", "Kotak Institutional Equities"}
_COVERED_COMPANY_RE = re.compile(
    r"\b(?:icici (?:bank|prudential|lombard)|icicibank|kotak (?:mahindra )?bank|kotak mahindra|kotakbank"
    r"|hdfc (?:bank|life|amc)|hdfcbank|axis bank|sbi (?:cards?|life))\b"
)


def infer_broker_from_filename(filename: str, pdf_text: str = "") -> str:
    """Name the publishing broker, ignoring covered companies whose names contain a broker name."""
    for raw in (filename, pdf_text[:8000]):
        low = re.sub(r"[_\-\.\+\s]+", " ", raw.lower())
        low = _COVERED_COMPANY_RE.sub(" ", low)
        counts: dict[str, int] = {}
        for needle, display in KNOWN_BROKERS:
            # Short names need a right boundary too ("citi" vs "cities"); all need a left one ("subsidiary" vs "ubs")
            tail = "(?![a-z0-9])" if len(needle) <= 4 else ""
            hits = len(re.findall(rf"(?<![a-z0-9]){re.escape(needle)}{tail}", low))
            if hits:
                counts[display] = max(counts.get(display, 0), hits)
        if counts:
            return max(counts, key=lambda name: counts[name])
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
        raw_scoped = mask_other_companies(raw_clean, ticker)
        low_scoped = raw_scoped.lower()
        # Exact ticker symbol check: short <=3 char symbols require uppercase token boundaries
        if len(ticker) <= 3:
            if re.search(rf"(?<![A-Za-z0-9]){re.escape(ticker)}(?![A-Za-z0-9])", raw_scoped):
                hit = True
                matched_terms.append(ticker)
        else:
            if re.search(rf"(?<![a-z0-9]){re.escape(ticker.lower())}(?![a-z0-9])", low_scoped):
                hit = True
                matched_terms.append(ticker)

        if not hit:
            for term in terms:
                t_low = term.lower().strip()
                if len(t_low) <= 3:
                    # Skip ambiguous lowercase <=3-char aliases unless exact uppercase ticker matched above
                    continue
                if re.search(rf"(?<![a-z0-9]){re.escape(t_low)}(?![a-z0-9])", low_scoped):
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
    if sector_hits and not _SINGLE_STOCK_FN_RE.search(low_clean):
        has_qualifier = any(
            re.search(rf"(?<![a-z0-9]){re.escape(q)}(?![a-z0-9])", low_clean)
            for q in _SECTOR_QUALIFIERS
        ) or any(phrase in low_clean for phrase in _UNAMBIGUOUS_SECTOR_PHRASES)
        if has_qualifier:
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


def clean_pdf_text_noise(raw_text: str) -> str:
    """Strip Telegram watermark banners, contact/email footers, and OCR clutter."""
    text = raw_text or ""
    noise_patterns = (
        r"ALL\s+FINANCIAL\s+NEWS\s+PAPER'?S.*?MarketsZon[^•\n]*",
        r"CLICK\s+AND\s+JOIN\s+MarketsZon[^•\n]*",
        r"RESEARCH\s+REPORTS,\s*COURSE'?S,\s*BOOKS,\s*IPO,\s*INVESTMENT\s+REPORTS[^•\n]*",
        r"Intentionally\s+Left\s+Blank",
        r"Tel\s*:\s*\+?\d[\d\s\-()]{6,}",
        r"(?:E-?mail|Email)\s*:\s*\S+@\S+",
        r"\b[\w.+-]+@[\w-]+\.[\w.-]+\b",
        r"Please\s+refer\s+to\s+important\s+disclosures[^\n•]*",
    )
    for pat in noise_patterns:
        text = re.sub(pat, " ", text, flags=re.I)
    text = re.sub(r"[ \t]+", " ", text)
    return text.strip()


def _extract_rating_from_text(clean_text: str) -> str:
    head = clean_text[:2500]
    patterns = (
        r"(?:Rating|Recommendation|Reco)\s*[:\-–]\s*(STRONG\s+BUY|BUY|HOLD|SELL|ADD|REDUCE|ACCUMULATE|OUTPERFORM|UNDERPERFORM|OVERWEIGHT|UNDERWEIGHT|NEUTRAL)\b",
        r"[–—\-]\s*(STRONG\s+BUY|BUY|HOLD|SELL|ADD|REDUCE|ACCUMULATE|OUTPERFORM|UNDERPERFORM|OVERWEIGHT|NEUTRAL)\b",
        r"\b(?:202\d)\s+(STRONG\s+BUY|BUY|HOLD|SELL|ADD|REDUCE|ACCUMULATE|OUTPERFORM|UNDERPERFORM|OVERWEIGHT|UNDERWEIGHT|NEUTRAL)\b",
        r"\b(STRONG\s+BUY|BUY|HOLD|SELL|ADD|REDUCE|ACCUMULATE|OUTPERFORM|UNDERPERFORM|OVERWEIGHT|UNDERWEIGHT)\s+(?:Target\s*Price|TP|CMP)\b",
        r"\b(?:Maintain|Reiterate|Retain|Upgrade\s+to|Downgrade\s+to|Initiate(?:\s+coverage)?\s+with(?:\s+a)?)\s+(BUY|HOLD|SELL|ADD|REDUCE|ACCUMULATE|OUTPERFORM|UNDERPERFORM|NEUTRAL)\b",
    )
    for pat in patterns:
        m = re.search(pat, head, flags=re.I)
        if m:
            return re.sub(r"\s+", " ", m.group(1).strip().upper())
    return "Not Rated"


def _parse_num_token(raw: str) -> float | None:
    try:
        val = float(raw.replace(",", ""))
        if 10.0 <= val <= 250000.0:
            return round(val, 2)
    except ValueError:
        pass
    return None


def _extract_tp_cmp_from_text(clean_text: str) -> tuple[float | None, float | None, str]:
    head = clean_text[:3500]
    tp: float | None = None
    cmp_val: float | None = None
    valuation = ""

    tp_match = re.search(
        r"(?:12\s*-?\s*m(?:onth|th)?\s*TP|Target\s*Price|Target|TP)\s*(?:\([^)]{1,14}\))?\s*[:\-–]?\s*(?:Rs\.?|INR|₹)?\s*([\d,]{2,8}(?:\.\d{1,2})?)\b",
        head,
        flags=re.I,
    )
    if tp_match:
        tp = _parse_num_token(tp_match.group(1))

    cmp_match = re.search(
        r"(?:CMP|Current\s*Market\s*Price|Current\s*Price)\s*(?:\([^)]{1,14}\))?\s*[:\-–]?\s*(?:Rs\.?|INR|₹)?\s*([\d,]{2,8}(?:\.\d{1,2})?)\b",
        head,
        flags=re.I,
    )
    if cmp_match:
        cmp_val = _parse_num_token(cmp_match.group(1))

    val_match = re.search(
        r"(\d+(?:\.\d+)?x\s+FY\d{2,4}[A-Za-z]*\s+(?:EPS|P/E|PE|EV/EBITDA|EV/Ebitda|P/BV?|PBV|ABV|SoTP|SOTP)|\bSOTP\b(?:-based)?)",
        clean_text[:5000],
        flags=re.I,
    )
    if val_match:
        valuation = re.sub(r"\s+", " ", val_match.group(1)).strip()

    return tp, cmp_val, valuation


def _is_informative_pointer(s: str) -> bool:
    if len(s) < 38 or len(s) > 260:
        return False
    low = s.lower()
    skip_phrases = (
        "financial summary",
        "priced as on",
        "market cap",
        "52wk high",
        "shareholding pattern",
        "stock performance",
        "enterprise value",
        "bloomberg",
        "all financial news",
        "marketszon",
        "intentionally left blank",
        "quick snapshot",
        "source:",
        "y/e 31 mar",
        "del value",
        "free float",
        "important disclosures",
        "disclaimer for",
        "securities and exchange commission",
        "rule 15a-6",
        "marco polo securities",
        "non-affiliated broker",
        "registered with the",
        "services agreement",
        "investors are advised to refer",
        "institutional equity research page",
        "the agent of",
        "activities of phillipcapital",
        "exchange act of 1934",
        "broker-dealer",
        "contact at marco polo",
        "quick snapshot",
        "powered by",
    )
    if any(p in low for p in skip_phrases):
        return False
    digits = sum(c.isdigit() for c in s)
    alpha = sum(c.isalpha() for c in s)
    if alpha < 25 or (digits / max(1, len(s))) > 0.35:
        return False
    return True


def _split_clean_candidates(clean_text: str) -> list[str]:
    candidates: list[str] = []
    # Split on explicit bullet symbols first
    bullet_parts = re.split(r"\s*[•▪►❖✔]\s*", clean_text)
    for idx, part in enumerate(bullet_parts):
        part_clean = re.sub(r"\s+", " ", part).strip(" -–:;|")
        if idx > 0 and _is_informative_pointer(part_clean):
            candidates.append(part_clean)
            continue
        # Also split prose chunks into clean analytical sentences
        for sent in re.split(r"(?<=[.!?])\s+(?=[A-Z0-9~])", part_clean):
            s = sent.strip(" -–:;|")
            if _is_informative_pointer(s):
                candidates.append(s)

    deduped: list[str] = []
    seen: set[str] = set()
    for c in candidates:
        norm = re.sub(r"[^a-z0-9]+", "", c.lower())[:55]
        if norm and norm not in seen:
            seen.add(norm)
            deduped.append(c)
    return deduped


def extract_action_pointers(raw_text: str) -> dict[str, Any]:
    """Turn raw PDF text into structured, bulleted action pointers (never a raw paragraph wall)."""
    cleaned = clean_pdf_text_noise(raw_text)
    candidates = _split_clean_candidates(cleaned)

    fin_terms = ("revenue", "ebitda", "pat", "margin", "eps", "y-o-y", "yoy", "qoq", "q-o-q", "cagr", "gdp", "cpi", "inflation", "repo", "bps", "nim", "revpar", "volume", "profit", "fy27", "fy28", "q2fy27")
    cat_terms = ("growth", "expansion", "order", "backlog", "launch", "capex", "guidance", "tailwind", "upside", "recovery", "repricing", "capacity", "outperform", "strong", "boost", "gain", "positiv")
    risk_terms = ("risk", "headwind", "slowdown", "weak", "delay", "pressure", "constraint", "shortage", "uncertain", "pinch", "tightening", "breach", "decline", "tariff", "adverse", "challenge", "elevated")

    financial_highlights: list[str] = []
    catalysts: list[str] = []
    risks: list[str] = []
    for c in candidates:
        low = c.lower()
        if any(t in low for t in fin_terms) and len(financial_highlights) < 4:
            financial_highlights.append(c)
        if any(t in low for t in risk_terms) and len(risks) < 3:
            risks.append(c)
        elif any(t in low for t in cat_terms) and len(catalysts) < 3:
            catalysts.append(c)

    action_pointers = candidates[:7]
    if not action_pointers:
        fallback = _fallback_excerpt(cleaned, 240)
        action_pointers = [fallback] if fallback else ["No readable summary pointers extracted from PDF."]

    summary = " ".join(action_pointers[:2])
    if len(summary) > 360:
        summary = action_pointers[0]

    detailed_summary = "\n".join(f"• {pt}" for pt in action_pointers)
    return {
        "summary": summary,
        "detailed_summary": detailed_summary,
        "key_points": action_pointers[:5],
        "financial_highlights": financial_highlights,
        "catalysts": catalysts,
        "risks": risks,
    }


def _normalize_pointers_to_bullets(raw_detail: str, fallback_points: list[str]) -> str:
    lines = [
        re.sub(r"^[•\-\*\d\.\)\s]+", "", ln).strip()
        for ln in raw_detail.splitlines()
        if ln.strip()
    ]
    if len(lines) <= 1 and len(raw_detail) > 220:
        extracted = extract_action_pointers(raw_detail)
        lines = extracted["key_points"]
    if not lines:
        lines = fallback_points
    return "\n".join(f"• {ln}" for ln in lines[:8] if ln)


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
    broker_guess = infer_broker_from_filename(filename, pdf_text)
    date_default = published_at[:10]
    clean_title = _normalize_filename_tokens(filename)

    sys_prompt = (
        "You are an institutional Indian equity research assistant. Extract ONLY factual details explicitly present "
        "in the provided sell-side PDF excerpt. NEVER invent or extrapolate target prices, ratings, or EPS numbers. "
        "If rating or target_price is not explicitly stated, set rating='Not Rated' and target_price=null. "
        "Include: (1) a concise 1-2 line 'summary', (2) 'detailed_summary' formatted STRICTLY as 5 to 8 concise "
        "bulleted action pointers separated by newlines (e.g. '• Point 1\\n• Point 2') covering Q2FY27/quarterly financials, "
        "segment drivers, guidance, valuation, and risks — NEVER prose paragraphs, (3) 'valuation_basis', and "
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

        key_pts = [str(x).strip() for x in d.get("key_points", [])[:6] if str(x).strip()]
        short_summary = str(d.get("summary") or _fallback_excerpt(pdf_text)).strip()
        raw_detail = str(d.get("detailed_summary") or "").strip()
        detailed_summary = _normalize_pointers_to_bullets(raw_detail, key_pts or [short_summary])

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
            "key_points": key_pts,
            "catalysts": [str(x).strip() for x in d.get("catalysts", [])[:4] if str(x).strip()],
            "risks": [str(x).strip() for x in d.get("risks", [])[:4] if str(x).strip()],
            "ai_synthesized": True,
            "model": llm_res.get("model"),
        }

    # Deterministic structured action-point & valuation fallback (no LLM required)
    cleaned_txt = clean_pdf_text_noise(pdf_text)
    det_rating = _extract_rating_from_text(cleaned_txt)
    det_tp, det_cmp, det_val = _extract_tp_cmp_from_text(cleaned_txt)
    pts = extract_action_pointers(cleaned_txt)

    return {
        "id": f"tg-{message_id}",
        "message_id": message_id,
        "filename": filename,
        "tickers": tickers,
        "broker": broker_guess,
        "report_date": date_default,
        "published_at": published_at,
        "title": clean_title,
        "rating": det_rating,
        "target_price": det_tp,
        "cmp_in_report": det_cmp,
        "valuation_basis": det_val,
        "summary": pts["summary"],
        "detailed_summary": pts["detailed_summary"],
        "financial_highlights": pts["financial_highlights"],
        "key_points": pts["key_points"],
        "catalysts": pts["catalysts"],
        "risks": pts["risks"],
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
    broker_guess = infer_broker_from_filename(filename, pdf_text)
    date_default = published_at[:10]
    clean_title = _normalize_filename_tokens(filename)
    default_scope = "Sector" if category == "sector" else "India Macro"

    sys_prompt = (
        "You are an institutional Indian macro and sector strategist. Summarize ONLY factual takeaways from "
        "the supplied sell-side macro/sector report excerpt. NEVER invent numbers or forecasts not in the text. "
        "Include a concise 1-2 line 'summary' and 'detailed_summary' formatted STRICTLY as 5 to 8 concise bulleted "
        "action pointers separated by newlines (e.g. '• Point 1\\n• Point 2') covering macro data, policy, sector impact, "
        "and positioning — NEVER prose paragraphs. Return strict JSON matching the requested schema."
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
        takeaways = [str(x).strip() for x in d.get("key_takeaways", [])[:6] if str(x).strip()]
        short_summary = str(d.get("summary") or _fallback_excerpt(pdf_text)).strip()
        raw_detail = str(d.get("detailed_summary") or "").strip()
        detailed_summary = _normalize_pointers_to_bullets(raw_detail, takeaways or [short_summary])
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
            "key_takeaways": takeaways,
            "market_implication": str(d.get("market_implication") or "").strip(),
            "ai_synthesized": True,
            "model": llm_res.get("model"),
        }

    cleaned_txt = clean_pdf_text_noise(pdf_text)
    pts = extract_action_pointers(cleaned_txt)
    implication = pts["catalysts"][0] if pts["catalysts"] else (pts["risks"][0] if pts["risks"] else "")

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
        "summary": pts["summary"],
        "detailed_summary": pts["detailed_summary"],
        "key_takeaways": pts["key_points"],
        "market_implication": implication,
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


def _content_fingerprint(item: dict[str, Any]) -> str:
    tickers = ",".join(sorted(item.get("tickers", [])))
    broker = str(item.get("broker", "")).lower().strip()
    detail_alpha = re.sub(r"[^a-z]+", "", str(item.get("detailed_summary") or item.get("summary") or "").lower())[:70]
    if detail_alpha:
        return f"{tickers}|{broker}|{detail_alpha}"
    fn_alpha = re.sub(r"[^a-z]+", "", str(item.get("filename", "")).lower())[:45]
    return f"{tickers}|{broker}|{fn_alpha}|{item.get('report_date', '')}"


def _repair_stored_reports(
    items: list[dict[str, Any]],
    watchlist_matchers: dict[str, list[str]],
) -> list[dict[str, Any]]:
    """Re-check stored rows against current matching rules: drop wrong tickers and unsupported brokers."""
    repaired: list[dict[str, Any]] = []
    for item in items:
        if not isinstance(item, dict):
            continue
        filename = str(item.get("filename", ""))
        fixed = dict(item)
        if "tickers" in item:
            valid = set(classify_report_filename(filename, watchlist_matchers, [], [])["tickers"])
            tickers = [t for t in item["tickers"] if t in valid or t not in watchlist_matchers]
            if not tickers:
                continue
            fixed["tickers"] = tickers
        if not item.get("ai_synthesized"):
            broker = infer_broker_from_filename(filename)
            if broker != "Unknown Broker":
                fixed["broker"] = broker
            elif item.get("broker") in _UNRELIABLE_TEXT_BROKERS:
                # Older rows matched these inside other words or bank names, and the PDF text is not kept
                fixed["broker"] = "Unknown Broker"
        repaired.append(fixed)
    return repaired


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
        key=lambda r: (bool(r.get("ai_synthesized")), str(r.get("report_date", "")), int(r.get("message_id", 0))),
        reverse=True,
    )
    deduped: list[dict[str, Any]] = []
    seen_fp: set[str] = set()
    for item in ordered:
        fp = _content_fingerprint(item)
        if fp in seen_fp:
            continue
        seen_fp.add(fp)
        deduped.append(item)
    deduped.sort(key=lambda r: (str(r.get("report_date", "")), int(r.get("message_id", 0))), reverse=True)
    return deduped[:cap]


def reprocess_existing_reports(
    *,
    config_dir: Path = CONFIG_DIR,
    data_dir: Path = DATA_DIR,
) -> dict[str, Any]:
    """Re-classify filenames, extract bulleted action points & TP/rating cleanly, and deduplicate existing reports.json."""
    reports_path = data_dir / "reports.json"
    cfg = load_reports_config(config_dir / "reports.json")
    watchlist_matchers = load_watchlist_matchers(config_dir / "watchlist.json", config_dir / "aliases.json")
    macro_kw = list(cfg.get("macro_keywords", []))
    sector_kw = list(cfg.get("sector_keywords", []))

    existing = load_json_safe(reports_path, {})
    if not existing:
        return existing

    cleaned_stock: list[dict[str, Any]] = []
    cleaned_macro: list[dict[str, Any]] = []

    for item in existing.get("stock_reports", []):
        if not isinstance(item, dict):
            continue
        fn = str(item.get("filename", ""))
        raw_text = str(item.get("detailed_summary") or item.get("summary") or "")
        match = classify_report_filename(fn, watchlist_matchers, macro_kw, sector_kw)
        if match["category"] != "stock":
            continue
        tickers = match["tickers"]

        if item.get("ai_synthesized"):
            pts = [str(x).strip() for x in item.get("key_points", []) if str(x).strip()]
            item["detailed_summary"] = _normalize_pointers_to_bullets(raw_text, pts)
            item["tickers"] = tickers
            cleaned_stock.append(item)
            continue

        cleaned_txt = clean_pdf_text_noise(raw_text)
        pts = extract_action_pointers(cleaned_txt)
        det_rating = _extract_rating_from_text(cleaned_txt)
        det_tp, det_cmp, det_val = _extract_tp_cmp_from_text(cleaned_txt)
        broker = infer_broker_from_filename(fn, raw_text)
        cleaned_stock.append(
            {
                **item,
                "tickers": tickers,
                "broker": broker if broker != "Unknown Broker" else item.get("broker", "Unknown Broker"),
                "rating": det_rating if det_rating != "Not Rated" else item.get("rating", "Not Rated"),
                "target_price": det_tp if det_tp is not None else item.get("target_price"),
                "cmp_in_report": det_cmp if det_cmp is not None else item.get("cmp_in_report"),
                "valuation_basis": det_val or item.get("valuation_basis", ""),
                "summary": pts["summary"],
                "detailed_summary": pts["detailed_summary"],
                "financial_highlights": pts["financial_highlights"],
                "key_points": pts["key_points"],
                "catalysts": pts["catalysts"],
                "risks": pts["risks"],
            }
        )

    for item in existing.get("macro_reports", []):
        if not isinstance(item, dict):
            continue
        fn = str(item.get("filename", ""))
        match = classify_report_filename(fn, watchlist_matchers, macro_kw, sector_kw)
        if match["category"] == "discard":
            continue
        raw_text = str(item.get("detailed_summary") or item.get("summary") or "")
        if item.get("ai_synthesized"):
            pts = [str(x).strip() for x in item.get("key_takeaways", []) if str(x).strip()]
            item["detailed_summary"] = _normalize_pointers_to_bullets(raw_text, pts)
            cleaned_macro.append(item)
            continue

        cleaned_txt = clean_pdf_text_noise(raw_text)
        pts = extract_action_pointers(cleaned_txt)
        broker = infer_broker_from_filename(fn, raw_text)
        implication = pts["catalysts"][0] if pts["catalysts"] else (pts["risks"][0] if pts["risks"] else "")
        cleaned_macro.append(
            {
                **item,
                "broker": broker if broker != "Unknown Broker" else item.get("broker", "Unknown Broker"),
                "summary": pts["summary"],
                "detailed_summary": pts["detailed_summary"],
                "key_takeaways": pts["key_points"],
                "market_implication": implication or item.get("market_implication", ""),
            }
        )

    merged_stock = _merge_reports(cleaned_stock, [], int(cfg.get("max_stock_reports", 250)))
    merged_macro = _merge_reports(cleaned_macro, [], int(cfg.get("max_macro_reports", 100)))

    payload = {
        **existing,
        "stock_reports": merged_stock,
        "macro_reports": merged_macro,
    }
    write_json_atomic(reports_path, payload)
    update_meta(
        "reports",
        source=str(existing.get("source", "telegram-sellside")),
        as_of=str(existing.get("as_of", now_ist_iso())),
        freshness=str(existing.get("freshness", "fresh")),
        count=len(merged_stock) + len(merged_macro),
        reason=existing.get("reason"),
        data_dir=data_dir,
    )
    return payload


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
        _repair_stored_reports(existing.get("stock_reports", []), watchlist_matchers),
        scan["stock_reports"],
        int(cfg.get("max_stock_reports", 250)),
    )
    merged_macro = _merge_reports(
        _repair_stored_reports(existing.get("macro_reports", []), watchlist_matchers),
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
    parser.add_argument("--reprocess-existing", action="store_true", help="Re-clean, deduplicate, and format action points on existing reports.json")
    args = parser.parse_args()

    if args.reprocess_existing:
        res = reprocess_existing_reports(config_dir=args.config_dir, data_dir=args.data_dir)
    else:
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
