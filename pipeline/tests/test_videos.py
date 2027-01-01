from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest

from pipeline import fetch_videos


def test_parse_youtube_video_id_and_channel_streams_url() -> None:
    assert fetch_videos.parse_youtube_video_id("https://www.youtube.com/watch?v=dQw4w9WgXcQ") == "dQw4w9WgXcQ"
    assert fetch_videos.parse_youtube_video_id("https://youtu.be/dQw4w9WgXcQ?t=42") == "dQw4w9WgXcQ"
    assert fetch_videos.parse_youtube_video_id("https://www.youtube.com/live/dQw4w9WgXcQ") == "dQw4w9WgXcQ"
    assert fetch_videos.parse_youtube_video_id("invalid") is None

    assert fetch_videos.normalize_channel_streams_url("@FinanceChannel") == "https://www.youtube.com/@FinanceChannel/streams"
    assert fetch_videos.normalize_channel_streams_url("https://www.youtube.com/@FinanceChannel/videos") == "https://www.youtube.com/@FinanceChannel/streams"


def test_clean_caption_text_and_ticker_tagging() -> None:
    raw_vtt = (
        "WEBVTT\n\n"
        "00:00:01.000 --> 00:00:04.000\n"
        "<c>Bharat Electronics</c> Q2FY27 order book reached ₹76,000 crore.\n"
        "00:00:04.000 --> 00:00:08.000\n"
        "Bharat Electronics Q2FY27 order book reached ₹76,000 crore.\n"
        "[Music]\n"
        "00:00:08.000 --> 00:00:12.000\n"
        "HDFC Bank margin stability remains a key monitorable.\n"
    )
    cleaned = fetch_videos.clean_caption_text(raw_vtt)
    assert "WEBVTT" not in cleaned
    assert "[Music]" not in cleaned
    assert cleaned.count("Bharat Electronics Q2FY27") == 1

    matchers = {"BEL": ["bharat electronics", "bel"], "HDFCBANK": ["hdfc bank", "hdfcbank"]}
    tickers = fetch_videos.tag_watchlist_tickers("Market Live Wrap", cleaned, matchers)
    assert tickers == ["BEL", "HDFCBANK"]


def test_run_fetch_videos_unconfigured_and_mocked_stream(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    cfg_dir = tmp_path / "config"
    cfg_dir.mkdir()
    (cfg_dir / "videos.json").write_text('{"channel": "", "streams_only": true, "max_streams": 5}', encoding="utf-8")
    (cfg_dir / "watchlist.json").write_text('{"tickers": [{"ticker": "BEL", "name": "Bharat Electronics"}]}', encoding="utf-8")
    (cfg_dir / "aliases.json").write_text('{"BEL": ["bharat electronics"]}', encoding="utf-8")

    data_dir = tmp_path / "data"
    monkeypatch.delenv("YOUTUBE_CHANNEL", raising=False)
    res_empty = fetch_videos.run_fetch_videos(config_dir=cfg_dir, data_dir=data_dir)
    assert res_empty["freshness"] == "stale"
    assert "not configured" in (res_empty.get("reason") or "")

    monkeypatch.setattr(
        fetch_videos,
        "list_channel_live_streams",
        lambda ch, max_streams=15: [
            {
                "video_id": "abc123XYZ99",
                "url": "https://www.youtube.com/watch?v=abc123XYZ99",
                "title": "Market Closing Live: BEL Defence Order Surge",
                "channel": "DemoMarketLive",
                "published_date": "2026-12-06",
                "published_at": "2026-12-06T16:00:00+05:30",
                "duration_sec": 1800,
                "live_status": "was_live",
                "source_type": "channel_live_stream",
            }
        ],
    )
    monkeypatch.setattr(
        fetch_videos,
        "fetch_video_transcript",
        lambda _vid, max_chars=18000: {
            "transcript": (
                "Bharat Electronics reported strong Q2FY27 EBITDA margin expansion of 140 bps. "
                "Management guided for 15 percent revenue growth with defence backlog visibility over 3 years. "
                "Key risk remains component supply chain delays."
            ),
            "language": "en",
            "error": None,
        },
    )
    monkeypatch.setattr(fetch_videos, "complete_json", lambda *_a, **_kw: None)

    res_ok = fetch_videos.run_fetch_videos(config_dir=cfg_dir, data_dir=data_dir, channel_override="@DemoMarketLive")
    assert res_ok["freshness"] == "fresh"
    assert len(res_ok["videos"]) == 1
    vid = res_ok["videos"][0]
    assert vid["tickers"] == ["BEL"]
    assert len(vid["action_points"]) >= 2
    assert "140 bps" in vid["transcript"]


def test_synthesize_video_analysis_falls_back_to_gemini_url_when_captions_blocked(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-secret")
    monkeypatch.setattr(
        fetch_videos,
        "_analyze_youtube_url_with_gemini",
        lambda **_kw: {
            "model": "gemini-2.5-flash",
            "data": {
                "action_points": ["Watch 25,200 Nifty support", "Prefer private banks over IT"],
                "summary_pointers": ["Index held key moving average"],
                "transcript_excerpt": "Nifty defended 25,200 into closing bell.",
                "tickers": ["HDFCBANK"],
                "sectors": ["Financials"],
                "market_implication": "Constructive bias above 25,200.",
            },
        },
    )

    out = fetch_videos.synthesize_video_analysis(
        meta={
            "video_id": "xyz98765432",
            "url": "https://www.youtube.com/watch?v=xyz98765432",
            "title": "Market Closing Live",
            "channel": "Be Sensibull",
            "published_date": "2026-12-06",
            "published_at": "2026-12-06T19:00:00+05:30",
            "source_type": "channel_live_stream",
        },
        transcript="",
        tickers=[],
    )
    assert out["ai_synthesized"] is True
    assert out["model"] == "gemini-2.5-flash"
    assert "Watch 25,200 Nifty support" in out["action_points"]
    assert out["tickers"] == ["HDFCBANK"]
    assert "25,200" in out["transcript"]


def test_run_fetch_videos_is_stale_when_nothing_was_transcribed(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    meta = {
        "video_id": "xyz98765432",
        "url": "https://www.youtube.com/watch?v=xyz98765432",
        "title": "Nifty outlook",
        "channel": "Be Sensibull",
        "published_date": "2026-12-06",
        "published_at": "2026-12-06T19:00:00+05:30",
    }
    monkeypatch.setattr(fetch_videos, "list_channel_live_streams", lambda *_a, **_k: [meta])
    monkeypatch.setattr(
        fetch_videos, "fetch_video_transcript", lambda *_a, **_k: {"transcript": "", "language": None, "error": "blocked"}
    )
    out = fetch_videos.run_fetch_videos(data_dir=tmp_path, channel_override="BeSensibull")
    assert out["freshness"] == "stale"
    assert "1 of 1" in out["reason"]
    assert len(out["videos"]) == 1


def test_gemini_video_models_puts_latest_alias_first_and_hides_key(monkeypatch: pytest.MonkeyPatch) -> None:
    import requests

    class FakeResp:
        ok = True

        def json(self) -> Any:
            return {
                "models": [
                    {"name": "models/gemini-2.5-flash", "supportedGenerationMethods": ["generateContent"]},
                    {"name": "models/gemini-3.8-flash", "supportedGenerationMethods": ["generateContent"]},
                    {"name": "models/gemini-9-flash", "supportedGenerationMethods": ["embedContent"]},
                ]
            }

    def fake_get(url: str, **kwargs: Any) -> FakeResp:
        assert "secret" not in url and kwargs["headers"]["x-goog-api-key"] == "secret"
        return FakeResp()

    monkeypatch.setattr(requests, "get", fake_get)
    assert fetch_videos._gemini_video_models("secret") == [
        "gemini-flash-latest", "gemini-3.8-flash", "gemini-2.5-flash",
    ]
