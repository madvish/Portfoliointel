from __future__ import annotations

import argparse
import json
import os
import re
import tempfile
import time
from datetime import datetime
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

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
from pipeline.fetch_reports import extract_action_pointers, load_watchlist_matchers
from pipeline.llm import complete_json

GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta"

VIDEO_ANALYSIS_SCHEMA: dict[str, Any] = {
    "type": "object",
    "required": ["action_points", "summary_pointers", "sectors", "market_implication"],
    "properties": {
        "title": {"type": "string"},
        "action_points": {"type": "array", "items": {"type": "string"}},
        "summary_pointers": {"type": "array", "items": {"type": "string"}},
        "sectors": {"type": "array", "items": {"type": "string"}},
        "market_implication": {"type": "string"},
    },
}


def load_videos_config(config_path: Path | None = None) -> dict[str, Any]:
    path = config_path or (CONFIG_DIR / "videos.json")
    return load_json_safe(
        path,
        {
            "channel": "",
            "streams_only": True,
            "max_streams": 15,
            "max_transcript_chars": 18000,
            "lookback_days": 30,
        },
    )


def parse_youtube_video_id(raw: str) -> str | None:
    """Extract an 11-character YouTube video ID from standard, short, live, or embed URLs."""
    val = (raw or "").strip()
    if not val:
        return None
    if re.fullmatch(r"[A-Za-z0-9_-]{11}", val):
        return val
    try:
        parsed = urlparse(val)
    except ValueError:
        return None
    host = parsed.netloc.lower()
    path_parts = [p for p in parsed.path.split("/") if p]
    if "youtu.be" in host and path_parts:
        cand = path_parts[0]
        return cand if re.fullmatch(r"[A-Za-z0-9_-]{11}", cand) else None
    if "youtube.com" in host or "youtube-nocookie.com" in host:
        qs = parse_qs(parsed.query)
        if "v" in qs and qs["v"]:
            cand = qs["v"][0]
            return cand if re.fullmatch(r"[A-Za-z0-9_-]{11}", cand) else None
        for prefix in ("live", "shorts", "embed", "v"):
            if len(path_parts) >= 2 and path_parts[0] == prefix:
                cand = path_parts[1]
                return cand if re.fullmatch(r"[A-Za-z0-9_-]{11}", cand) else None
    return None


def normalize_channel_streams_url(raw_channel: str) -> str:
    """Normalize a channel handle or URL strictly to its /streams tab URL."""
    val = (raw_channel or "").strip().rstrip("/")
    if not val:
        return ""
    if val.startswith("http://") or val.startswith("https://"):
        base = re.sub(r"/(?:videos|streams|shorts|playlists|featured|about)$", "", val, flags=re.I)
        return f"{base}/streams"
    handle = val if val.startswith("@") else f"@{val}"
    return f"https://www.youtube.com/{handle}/streams"


def clean_caption_text(raw_text: str, max_chars: int = 18000) -> str:
    """Clean raw VTT/caption snippets into readable deduplicated transcript text."""
    lines: list[str] = []
    seen_recent: list[str] = []
    for raw_ln in raw_text.splitlines():
        ln = raw_ln.strip()
        if not ln:
            continue
        if ln.upper().startswith(("WEBVTT", "KIND:", "LANGUAGE:")):
            continue
        if re.match(r"^\d{2}:\d{2}(?::\d{2})?[.,]\d{3}\s*-->", ln):
            continue
        if ln.isdigit():
            continue
        ln = re.sub(r"<[^>]+>", " ", ln)
        ln = re.sub(r"\[[^\]]+\]", " ", ln)
        ln = ln.replace(">>", " ")
        ln = re.sub(r"\s+", " ", ln).strip()
        if not ln:
            continue
        if ln in seen_recent[-4:]:
            continue
        seen_recent.append(ln)
        lines.append(ln)

    joined = " ".join(lines)
    joined = re.sub(r"\s+", " ", joined).strip()
    return joined[:max_chars]


def _extract_vtt_subtitles_with_ytdlp(video_url: str, max_chars: int = 18000) -> dict[str, Any]:
    import yt_dlp

    with tempfile.TemporaryDirectory(prefix="yt_subs_") as tmp_dir:
        opts = {
            "quiet": True,
            "no_warnings": True,
            "skip_download": True,
            "writesubtitles": True,
            "writeautomaticsub": True,
            "subtitleslangs": ["en", "en-IN", "en-US", "hi"],
            "subtitlesformat": "vtt",
            "outtmpl": str(Path(tmp_dir) / "%(id)s.%(ext)s"),
        }
        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(video_url, download=False) or {}
            ydl.process_ie_result(info, download=True)
        vtts = sorted(Path(tmp_dir).glob("*.vtt"))
        if not vtts:
            return {"transcript": "", "language": None, "error": "No subtitles found via yt-dlp"}
        raw_vtt = vtts[0].read_text(encoding="utf-8", errors="ignore")
        lang = vtts[0].stem.split(".")[-1] if "." in vtts[0].stem else "en"
        cleaned = clean_caption_text(raw_vtt, max_chars=max_chars)
        return {"transcript": cleaned, "language": lang, "error": None if cleaned else "Empty VTT transcript"}


def fetch_video_transcript(video_id: str, max_chars: int = 18000) -> dict[str, Any]:
    """Fetch transcript via youtube-transcript-api with yt-dlp VTT fallback."""
    url = f"https://www.youtube.com/watch?v={video_id}"
    last_err: str | None = None
    try:
        from youtube_transcript_api import YouTubeTranscriptApi

        api = YouTubeTranscriptApi()
        fetched = api.fetch(video_id, languages=("en-IN", "en", "en-US", "en-GB", "hi"))
        raw_lines = [getattr(seg, "text", "") or (seg.get("text", "") if isinstance(seg, dict) else "") for seg in fetched]
        cleaned = clean_caption_text("\n".join(raw_lines), max_chars=max_chars)
        if cleaned:
            lang = getattr(fetched, "language_code", None) or "en"
            return {"transcript": cleaned, "language": lang, "error": None}
    except Exception as exc:  # noqa: BLE001
        last_err = f"youtube-transcript-api: {exc.__class__.__name__}"

    try:
        vtt_res = _extract_vtt_subtitles_with_ytdlp(url, max_chars=max_chars)
        if vtt_res.get("transcript"):
            return vtt_res
        last_err = vtt_res.get("error") or last_err
    except Exception as exc:  # noqa: BLE001
        last_err = f"{last_err or ''} | yt-dlp: {exc.__class__.__name__}".strip(" |")

    return {"transcript": "", "language": None, "error": last_err or "Transcript unavailable"}


def _extract_date_from_title(title: str) -> str | None:
    m = re.search(
        r"\b(\d{1,2})\s+(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(202\d)\b",
        title,
        flags=re.I,
    )
    if m:
        day, mon, yr = int(m.group(1)), m.group(2)[:3].lower(), int(m.group(3))
        months = {"jan": 1, "feb": 2, "mar": 3, "apr": 4, "may": 5, "jun": 6, "jul": 7, "aug": 8, "sep": 9, "oct": 10, "nov": 11, "dec": 12}
        if mon in months and 1 <= day <= 31:
            return f"{yr:04d}-{months[mon]:02d}-{day:02d}"
    return None


def list_channel_live_streams(channel_input: str, max_streams: int = 15) -> list[dict[str, Any]]:
    """Fetch metadata for the channel's Live Streams tab using yt-dlp."""
    import yt_dlp

    streams_url = normalize_channel_streams_url(channel_input)
    if not streams_url:
        return []
    opts = {
        "quiet": True,
        "no_warnings": True,
        "skip_download": True,
        "extract_flat": True,
        "playlistend": max_streams,
    }
    with yt_dlp.YoutubeDL(opts) as ydl:
        info = ydl.extract_info(streams_url, download=False) or {}

    channel_title = str(info.get("channel") or info.get("uploader") or channel_input).strip()
    entries = info.get("entries") or []
    streams: list[dict[str, Any]] = []
    for entry in entries:
        if not isinstance(entry, dict):
            continue
        vid = parse_youtube_video_id(str(entry.get("id") or entry.get("url") or ""))
        if not vid:
            continue
        title_str = str(entry.get("title") or f"Live Stream {vid}").strip()
        upload_date = str(entry.get("upload_date") or "").strip()
        if re.fullmatch(r"\d{8}", upload_date):
            pub_date = f"{upload_date[:4]}-{upload_date[4:6]}-{upload_date[6:8]}"
            pub_iso = f"{pub_date}T09:00:00+05:30"
        elif isinstance(entry.get("timestamp"), (int, float)) and float(entry.get("timestamp", 0)) > 0:
            dt = datetime.fromtimestamp(float(entry["timestamp"]), tz=IST)
            pub_date = dt.strftime("%Y-%m-%d")
            pub_iso = dt.replace(microsecond=0).isoformat()
        else:
            title_date = _extract_date_from_title(title_str)
            if title_date:
                pub_date = title_date
                pub_iso = f"{title_date}T19:00:00+05:30"
            else:
                pub_iso = now_ist_iso()
                pub_date = pub_iso[:10]

        streams.append(
            {
                "video_id": vid,
                "url": f"https://www.youtube.com/watch?v={vid}",
                "title": title_str,
                "channel": channel_title,
                "published_date": pub_date,
                "published_at": pub_iso,
                "duration_sec": entry.get("duration"),
                "live_status": str(entry.get("live_status") or "was_live"),
                "source_type": "channel_live_stream",
            }
        )
    return streams[:max_streams]


def fetch_single_video_meta(video_id: str) -> dict[str, Any]:
    url = f"https://www.youtube.com/watch?v={video_id}"
    try:
        import yt_dlp

        opts = {"quiet": True, "no_warnings": True, "skip_download": True}
        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(url, download=False) or {}
        upload_date = str(info.get("upload_date") or "").strip()
        pub_date = (
            f"{upload_date[:4]}-{upload_date[4:6]}-{upload_date[6:8]}"
            if re.fullmatch(r"\d{8}", upload_date)
            else now_ist_iso()[:10]
        )
        return {
            "video_id": video_id,
            "url": url,
            "title": str(info.get("title") or f"YouTube Video {video_id}").strip(),
            "channel": str(info.get("channel") or info.get("uploader") or "YouTube").strip(),
            "published_date": pub_date,
            "published_at": f"{pub_date}T09:00:00+05:30",
            "duration_sec": info.get("duration"),
            "live_status": str(info.get("live_status") or ("was_live" if info.get("was_live") else "vod")),
            "source_type": "manual_url",
        }
    except Exception:  # noqa: BLE001
        now_iso = now_ist_iso()
        return {
            "video_id": video_id,
            "url": url,
            "title": f"YouTube Video {video_id}",
            "channel": "YouTube",
            "published_date": now_iso[:10],
            "published_at": now_iso,
            "duration_sec": None,
            "live_status": "vod",
            "source_type": "manual_url",
        }


def _select_spoken_market_pointers(transcript: str) -> tuple[list[str], list[str], str]:
    banter = (
        "watching from", "hello and welcome", "subscribe", "almost done", "usual suspects",
        "going bankrupt", "wait for a couple", "good evening", "everybody is coming",
        "like share", "hit the bell", "says ", "one life design", "isn't it",
    )
    market_terms = (
        "nifty", "bank nifty", "sensex", "support", "resistance", "level", "target",
        "stop", "call", "put", "oi", "open interest", "fii", "dii", "vix", "expiry",
        "breakout", "rejection", "pattern", "divergence", "bullish", "bearish", "trend",
        "future", "rsi", "margin", "guidance", "ebitda", "revenue", "rbi", "yield",
        "crude", "sector", "buy", "sell", "short", "long", "upside", "downside",
    )
    cleaned = re.sub(r"\[[^\]]+\]", " ", transcript).replace(">>", " ")
    cleaned = re.sub(r"\s+", " ", cleaned).strip()

    scored: list[tuple[int, int, str]] = []
    seen: set[str] = set()
    for idx, raw_sent in enumerate(re.split(r"(?<=[.!?])\s+", cleaned)):
        s = raw_sent.strip(" -–:;|")
        if len(s) < 42 or len(s) > 250 or s.endswith("?"):
            continue
        low = s.lower()
        if any(b in low for b in banter):
            continue
        score = sum(2 for t in market_terms if t in low)
        if re.search(r"\b\d{2,5}(?:\.\d+)?%?\b", s):
            score += 2
        if score < 2:
            continue
        norm = re.sub(r"[^a-z0-9]+", "", low)[:50]
        if norm in seen:
            continue
        seen.add(norm)
        scored.append((score, idx, s))

    scored.sort(key=lambda x: (-x[0], x[1]))
    top = [item[2] for item in scored[:6]]
    if not top:
        pts = extract_action_pointers(cleaned)
        top = pts.get("key_points", [])[:5]
    summary_pts = top[:4]
    implication = top[0] if top else ""
    return top, summary_pts, implication


def tag_watchlist_tickers(
    title: str,
    transcript: str,
    watchlist_matchers: dict[str, list[str]],
) -> list[str]:
    raw = f"{title}\n{transcript[:12000]}"
    matched: list[str] = []
    for ticker, terms in watchlist_matchers.items():
        hit = False
        scoped = mask_other_companies(raw, ticker)
        low = scoped.lower()
        if len(ticker) <= 3:
            if re.search(rf"(?<![A-Za-z0-9]){re.escape(ticker)}(?![A-Za-z0-9])", scoped):
                hit = True
        elif re.search(rf"(?<![a-z0-9]){re.escape(ticker.lower())}(?![a-z0-9])", low):
            hit = True
        if not hit:
            for term in terms:
                t_low = term.lower().strip()
                if len(t_low) <= 3:
                    continue
                if re.search(rf"(?<![a-z0-9]){re.escape(t_low)}(?![a-z0-9])", low):
                    hit = True
                    break
        if hit:
            matched.append(ticker)
    return sorted(set(matched))


def _gemini_video_models(api_key: str) -> list[str]:
    """Models to try for video input: the rolling alias first, then what this key can list, newest first."""
    import requests
    from pipeline.llm import rank_gemini_flash_models

    models = ["gemini-flash-latest"]
    try:
        resp = requests.get(
            f"{GEMINI_API_BASE}/models",
            headers={"x-goog-api-key": api_key},
            params={"pageSize": 200},
            timeout=15,
        )
        if resp.ok:
            listed = [
                str(m.get("name", "")).removeprefix("models/")
                for m in resp.json().get("models", [])
                if "generateContent" in (m.get("supportedGenerationMethods") or [])
            ]
            models += rank_gemini_flash_models(listed)
        else:
            print(f"[fetch_videos] gemini model list HTTP {resp.status_code}")
    except Exception as exc:  # noqa: BLE001
        print(f"[fetch_videos] gemini model list error: {exc.__class__.__name__}")
    return list(dict.fromkeys(models))[:4]


def _analyze_youtube_url_with_gemini(
    *,
    api_key: str,
    meta: dict[str, Any],
    tickers: list[str],
) -> dict[str, Any] | None:
    """Ask Google Gemini directly via file_uri (bypasses server IP blocks on YouTube captions)."""
    import requests
    from pipeline.llm import _extract_error_detail, clean_model_output

    prompt_text = (
        f"You are an institutional Indian equity & macro strategist. Watch this public YouTube video "
        f"({meta['url']}, title: {meta['title']}) and extract ONLY factual points discussed.\n"
        f"Return STRICT JSON (NO prose paragraphs, NO markdown code fences) with keys:\n"
        f'- "action_points": array of 4-8 crisp actionable market pointers/levels/calls\n'
        f'- "summary_pointers": array of 3-5 concise spoken takeaways\n'
        f'- "transcript_excerpt": concise bulleted spoken transcript highlights\n'
        f'- "tickers": array of NSE ticker symbols discussed (candidate watchlist: {tickers})\n'
        f'- "sectors": array of sectors discussed\n'
        f'- "market_implication": single concise takeaway sentence'
    )

    body = {
        "contents": [
            {
                "role": "user",
                "parts": [
                    {"file_data": {"file_uri": meta["url"]}},
                    {"text": prompt_text},
                ],
            }
        ],
        "generationConfig": {"temperature": 0.2, "responseMimeType": "application/json"},
    }

    headers = {"x-goog-api-key": api_key}
    for model in _gemini_video_models(api_key):
        endpoint = f"{GEMINI_API_BASE}/models/{model}:generateContent"
        try:
            resp = requests.post(endpoint, headers=headers, json=body, timeout=90)
            if resp.status_code in (429, 503):
                time.sleep(2.0)
                resp = requests.post(endpoint, headers=headers, json=body, timeout=90)
            if not resp.ok:
                print(f"[fetch_videos] gemini direct ({model}) HTTP {resp.status_code} {_extract_error_detail(resp)}")
                continue
            payload = resp.json()
            cands = payload.get("candidates") or []
            parts = cands[0].get("content", {}).get("parts", []) if cands else []
            raw_text = str(parts[0].get("text", "")) if parts else ""
            if not raw_text.strip():
                continue
            parsed = json.loads(clean_model_output(raw_text))
            if isinstance(parsed, dict):
                return {"data": parsed, "model": model}
        except Exception as exc:  # noqa: BLE001
            print(f"[fetch_videos] gemini direct ({model}) error: {exc.__class__.__name__}")
            continue
    return None


def synthesize_video_analysis(
    *,
    meta: dict[str, Any],
    transcript: str,
    tickers: list[str],
    config_path: Path | None = None,
) -> dict[str, Any]:
    """Generate structured action-point summary from a YouTube transcript or direct Gemini video URI."""
    sys_prompt = (
        "You are an institutional Indian equity and macro strategist. Analyze ONLY what is explicitly stated "
        "in this YouTube market live stream / video transcript. Produce: (1) 4-8 crisp 'action_points' "
        "(concrete market calls, stock/sector posture, levels, risks, or triggers as short bulleted pointers), "
        "(2) 3-5 'summary_pointers' (short key takeaways), (3) 'sectors' mentioned, and (4) 'market_implication'. "
        "NEVER use prose paragraphs. NEVER fabricate numbers. Return strict JSON."
    )
    user_prompt = json.dumps(
        {
            "title": meta["title"],
            "channel": meta["channel"],
            "published_date": meta["published_date"],
            "matched_watchlist_tickers": tickers,
            "transcript": transcript[:14000],
        },
        ensure_ascii=False,
    )

    llm_res: dict[str, Any] | None = None
    if transcript:
        llm_res = complete_json(sys_prompt, user_prompt, VIDEO_ANALYSIS_SCHEMA, config_path=config_path)
    else:
        gemini_key = os.environ.get("GEMINI_API_KEY", "").strip()
        if gemini_key:
            llm_res = _analyze_youtube_url_with_gemini(api_key=gemini_key, meta=meta, tickers=tickers)

    if llm_res and isinstance(llm_res.get("data"), dict):
        d = llm_res["data"]
        action_pts = [str(x).strip() for x in d.get("action_points", [])[:8] if str(x).strip()]
        summary_pts = [str(x).strip() for x in d.get("summary_pointers", [])[:6] if str(x).strip()]
        sectors = [str(x).strip() for x in d.get("sectors", [])[:5] if str(x).strip()]
        raw_tickers = d.get("tickers", [])
        merged_tickers = sorted(
            set(tickers)
            | {str(t).strip().upper() for t in (raw_tickers if isinstance(raw_tickers, list) else []) if str(t).strip()}
        )
        excerpt = str(d.get("transcript_excerpt") or "").strip()
        final_transcript = transcript or excerpt
        return {
            **meta,
            "id": f"yt-{meta['video_id']}",
            "tickers": merged_tickers,
            "transcript": final_transcript,
            "transcript_chars": len(final_transcript),
            "action_points": action_pts or summary_pts,
            "summary_pointers": summary_pts or action_pts[:4],
            "sectors": sectors,
            "market_implication": str(d.get("market_implication") or "").strip(),
            "ai_synthesized": True,
            "model": llm_res.get("model"),
        }

    # Deterministic spoken-transcript market action extractor (no LLM required)
    if transcript:
        action_pts, summary_pts, implication = _select_spoken_market_pointers(transcript)
    else:
        action_pts = ["Captions unavailable/rate-limited on server; click 'Analyze with AI Key' (Google Gemini in Settings) to summarize this YouTube URL directly in-browser."]
        summary_pts = []
        implication = ""

    return {
        **meta,
        "id": f"yt-{meta['video_id']}",
        "tickers": tickers,
        "transcript": transcript,
        "transcript_chars": len(transcript),
        "action_points": action_pts,
        "summary_pointers": summary_pts,
        "sectors": [],
        "market_implication": implication,
        "ai_synthesized": False,
        "model": None,
    }


def _merge_videos(existing: list[dict[str, Any]], incoming: list[dict[str, Any]], cap: int = 30) -> list[dict[str, Any]]:
    by_id: dict[str, dict[str, Any]] = {}
    for item in existing + incoming:
        if isinstance(item, dict) and item.get("id"):
            vid = str(item["id"])
            prev = by_id.get(vid)
            # Keep whichever has richer transcript or AI synthesis
            if prev is None or len(str(item.get("transcript", ""))) >= len(str(prev.get("transcript", ""))):
                by_id[vid] = item
    ordered = sorted(
        by_id.values(),
        key=lambda v: (str(v.get("published_date", "")), str(v.get("published_at", "")), str(v.get("id", ""))),
        reverse=True,
    )
    return ordered[:cap]


def run_fetch_videos(
    *,
    config_dir: Path = CONFIG_DIR,
    data_dir: Path = DATA_DIR,
    channel_override: str | None = None,
    video_url: str | None = None,
) -> dict[str, Any]:
    """Sync live-stream transcripts from configured YouTube channel (or analyze a single video URL)."""
    as_of = now_ist_iso()
    videos_path = data_dir / "videos.json"
    cfg = load_videos_config(config_dir / "videos.json")
    channel = (channel_override or os.environ.get("YOUTUBE_CHANNEL") or str(cfg.get("channel", ""))).strip()
    max_streams = int(cfg.get("max_streams", 15))
    max_chars = int(cfg.get("max_transcript_chars", 18000))

    existing = load_json_safe(
        videos_path,
        {
            "source": "youtube-streams",
            "channel": channel,
            "as_of": as_of,
            "freshness": "stale",
            "videos": [],
        },
    )

    if not channel and not video_url:
        reason = "YouTube channel not configured (set YOUTUBE_CHANNEL variable or pipeline/config/videos.json)"
        payload = {
            **existing,
            "source": "youtube-streams",
            "channel": "",
            "as_of": existing.get("as_of") or as_of,
            "freshness": "stale",
            "reason": reason,
        }
        write_json_atomic(videos_path, payload)
        update_meta(
            "videos",
            source="youtube-streams",
            as_of=as_of,
            freshness="stale",
            count=len(payload.get("videos", [])),
            reason=reason,
            data_dir=data_dir,
        )
        return payload

    watchlist_matchers = load_watchlist_matchers(config_dir / "watchlist.json", config_dir / "aliases.json")
    llm_cfg = config_dir / "llm.json"
    existing_by_id = {
        str(v.get("id")): v
        for v in existing.get("videos", [])
        if isinstance(v, dict) and v.get("id")
    }

    try:
        targets: list[dict[str, Any]] = []
        if video_url:
            vid = parse_youtube_video_id(video_url)
            if not vid:
                raise ValueError(f"Invalid YouTube URL: {video_url}")
            targets.append(fetch_single_video_meta(vid))
        if channel:
            targets.extend(list_channel_live_streams(channel, max_streams=max_streams))

        has_any_ai_key = bool(
            os.environ.get("GROQ_API_KEY")
            or os.environ.get("GEMINI_API_KEY")
            or os.environ.get("OPENROUTER_API_KEY")
        )
        incoming: list[dict[str, Any]] = []
        for idx, meta in enumerate(targets):
            item_id = f"yt-{meta['video_id']}"
            prev = existing_by_id.get(item_id)
            if prev and (prev.get("ai_synthesized") or (prev.get("transcript") and not has_any_ai_key)):
                incoming.append(prev)
                continue
            if idx > 0:
                time.sleep(2.0)
            cap_res = fetch_video_transcript(meta["video_id"], max_chars=max_chars)
            transcript = cap_res.get("transcript", "")
            tickers = tag_watchlist_tickers(meta["title"], transcript, watchlist_matchers)
            analyzed = synthesize_video_analysis(
                meta=meta,
                transcript=transcript,
                tickers=tickers,
                config_path=llm_cfg if llm_cfg.exists() else None,
            )
            analyzed["language"] = cap_res.get("language")
            analyzed["transcript_error"] = cap_res.get("error")
            incoming.append(analyzed)

        usable = sum(1 for v in incoming if v.get("transcript") or v.get("ai_synthesized"))
        # Listing titles alone is not a successful sync: surface it as stale instead of "fresh"
        freshness = "fresh" if usable else "stale"
        reason = (
            None
            if usable == len(incoming) and incoming
            else f"No transcript or AI summary for {len(incoming) - usable} of {len(incoming)} latest videos"
        )
        merged = _merge_videos(list(existing.get("videos", [])), incoming, cap=max(max_streams * 2, 30))
        payload = {
            "source": "youtube-streams",
            "channel": channel or str(existing.get("channel", "")),
            "as_of": as_of,
            "freshness": freshness,
            "reason": reason,
            "videos": merged,
        }
        write_json_atomic(videos_path, payload)
        update_meta(
            "videos",
            source="youtube-streams",
            as_of=as_of,
            freshness=freshness,
            count=len(merged),
            reason=reason,
            data_dir=data_dir,
        )
        return payload
    except Exception as exc:  # noqa: BLE001
        reason = f"YouTube stream fetch failed ({exc.__class__.__name__})"
        print(f"[fetch_videos] error: {exc.__class__.__name__}: {exc}")
        payload = {
            **existing,
            "source": "youtube-streams",
            "channel": channel,
            "freshness": "stale",
            "reason": reason,
        }
        write_json_atomic(videos_path, payload)
        update_meta(
            "videos",
            source="youtube-streams",
            as_of=as_of,
            freshness="stale",
            count=len(payload.get("videos", [])),
            reason=reason,
            data_dir=data_dir,
        )
        return payload


def main() -> None:
    parser = argparse.ArgumentParser(description="Fetch live-stream transcripts and action points from YouTube.")
    parser.add_argument("--config-dir", type=Path, default=CONFIG_DIR)
    parser.add_argument("--data-dir", type=Path, default=DATA_DIR)
    parser.add_argument("--channel", type=str, default=None, help="YouTube channel @handle or URL")
    parser.add_argument("--url", type=str, default=None, help="Optional single YouTube video URL to ingest")
    args = parser.parse_args()

    res = run_fetch_videos(
        config_dir=args.config_dir,
        data_dir=args.data_dir,
        channel_override=args.channel,
        video_url=args.url,
    )
    print(f"videos: count={len(res.get('videos', []))} freshness={res.get('freshness')}")


if __name__ == "__main__":
    main()
