import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { VideoIntelCard } from "../components/VideoIntelCard";
import { fetchDataFile, useAutoRefreshTick } from "../lib/dataClient";
import { formatIstTimestamp, isStale } from "../lib/format";
import {
  BROWSER_LLM_PRESETS,
  isBrowserLlmConfigured,
  loadBrowserLlmConfig,
} from "../lib/storage/browserLlm";
import {
  analyzeVideoInBrowser,
  fetchYouTubeOEmbed,
  loadSavedVideos,
  parseYouTubeVideoId,
  removeSavedVideo,
  saveAnalyzedVideo,
} from "../lib/storage/videos";
import type { VideoIntelItem, VideosPayload } from "../types/data";
import type { Holding } from "../types/portfolio";

interface VideosPageProps {
  holdings: Holding[];
}

export function mergeVideoFeeds(
  saved: VideoIntelItem[],
  synced: VideoIntelItem[],
): VideoIntelItem[] {
  const byVideoId = new Map<string, VideoIntelItem>();
  for (const item of synced) {
    byVideoId.set(item.video_id, item);
  }
  for (const item of saved) {
    byVideoId.set(item.video_id, item);
  }
  return Array.from(byVideoId.values()).sort((a, b) =>
    `${b.published_date}|${b.published_at}`.localeCompare(`${a.published_date}|${a.published_at}`),
  );
}

export function VideosPage({ holdings }: VideosPageProps) {
  const [payload, setPayload] = useState<VideosPayload | null>(null);
  const [savedVideos, setSavedVideos] = useState<VideoIntelItem[]>(() => loadSavedVideos());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [videoUrlInput, setVideoUrlInput] = useState("");
  const [transcriptInput, setTranscriptInput] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [reanalyzingId, setReanalyzingId] = useState<string | null>(null);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [holdingsOnly, setHoldingsOnly] = useState(false);
  const refreshTick = useAutoRefreshTick();

  const browserCfg = loadBrowserLlmConfig();
  const hasBrowserKey = isBrowserLlmConfigured(browserCfg);
  const holdingTickers = useMemo(
    () => Array.from(new Set(holdings.map((h) => h.ticker.trim().toUpperCase()).filter(Boolean))),
    [holdings],
  );
  const holdingSet = useMemo(() => new Set(holdingTickers), [holdingTickers]);

  useEffect(() => {
    let active = true;
    void fetchDataFile<VideosPayload>("videos.json").then((res) => {
      if (!active) return;
      setPayload(res.data);
      setLoadError(res.error);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  const mergedVideos = useMemo(
    () => mergeVideoFeeds(savedVideos, payload?.videos ?? []),
    [savedVideos, payload],
  );

  const filteredVideos = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mergedVideos.filter((v) => {
      if (holdingsOnly && !v.tickers.some((t) => holdingSet.has(t))) return false;
      if (!q) return true;
      return `${v.title} ${v.channel} ${v.tickers.join(" ")} ${v.action_points.join(" ")}`
        .toLowerCase()
        .includes(q);
    });
  }, [mergedVideos, search, holdingsOnly, holdingSet]);

  const handleAnalyzeUrl = async (e: FormEvent) => {
    e.preventDefault();
    setAnalyzeError(null);

    const videoId = parseYouTubeVideoId(videoUrlInput);
    if (!videoId) {
      setAnalyzeError("Enter a valid YouTube video URL (youtube.com/watch?v=..., youtu.be/..., or /live/...).");
      return;
    }

    setAnalyzing(true);
    try {
      const meta = await fetchYouTubeOEmbed(videoId);
      const analyzed = await analyzeVideoInBrowser(browserCfg, {
        videoId,
        url: videoUrlInput.trim(),
        title: meta.title || `YouTube Video ${videoId}`,
        channel: meta.author || "YouTube",
        sourceType: "browser_analyzed",
        transcript: transcriptInput.trim(),
        holdingsTickers: holdingTickers,
      });
      const updated = saveAnalyzedVideo(analyzed);
      setSavedVideos(updated);
      setVideoUrlInput("");
      setTranscriptInput("");
    } catch (err) {
      setAnalyzeError(err instanceof Error ? err.message : "Failed to analyze YouTube video.");
    } finally {
      setAnalyzing(false);
    }
  };

  const handleReanalyzeStream = async (video: VideoIntelItem) => {
    setAnalyzeError(null);
    setReanalyzingId(video.id);
    try {
      const updatedItem = await analyzeVideoInBrowser(browserCfg, {
        videoId: video.video_id,
        url: video.url,
        title: video.title,
        channel: video.channel,
        publishedDate: video.published_date,
        sourceType: video.source_type,
        transcript: video.transcript ?? "",
        holdingsTickers: holdingTickers,
      });
      setSavedVideos(saveAnalyzedVideo(updatedItem));
    } catch (err) {
      setAnalyzeError(err instanceof Error ? err.message : "Failed to re-analyze video.");
    } finally {
      setReanalyzingId(null);
    }
  };

  const handleRemoveSaved = (id: string) => {
    setSavedVideos(removeSavedVideo(id));
  };

  const savedIdSet = useMemo(() => new Set(savedVideos.map((v) => v.id)), [savedVideos]);
  const stale = !payload || isStale(payload.as_of, payload.freshness);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 pb-3.5 dark:border-[#263149]">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-[#E8EDF5]">
            YouTube Video &amp; Live Stream Intelligence
          </h1>
          <p className="mt-1 text-xs font-normal text-slate-500 dark:text-[#A0AEC0]">
            Follow channel live streams ({payload?.channel ? `@${payload.channel}/streams` : "channel not set"}) and analyze pasted YouTube URLs or transcripts in-browser into bulleted action points.
          </p>
        </div>
        {payload ? (
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-[#A0AEC0]">
            {stale ? (
              <span className="rounded-md bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-white">
                STALE
              </span>
            ) : null}
            <span className="num-tabular">as_of: {formatIstTimestamp(payload.as_of)}</span>
          </div>
        ) : null}
      </div>

      <section className="saas-card space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
              Analyze Pasted YouTube Video (In-Browser AI)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-[#A0AEC0]">
              {browserCfg.provider === "gemini"
                ? "Google Gemini selected in Browser Settings: paste any public YouTube URL directly (no transcript paste needed)."
                : "GitHub Secrets stay server-side for scheduled syncs. For instant browser URLs without pasting a transcript, select Google Gemini in Settings and save your key there; for Groq/OpenRouter, paste the transcript below."}
            </p>
          </div>
          <Link
            to="/settings"
            className={`rounded-lg px-2.5 py-1 text-[11px] font-medium ${
              hasBrowserKey
                ? "bg-emerald-500/15 text-emerald-700 dark:bg-[#10251F] dark:text-[#20C997]"
                : "bg-amber-500/15 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300"
            }`}
          >
            {hasBrowserKey
              ? `${BROWSER_LLM_PRESETS[browserCfg.provider].label.split("(")[0]?.trim() ?? BROWSER_LLM_PRESETS[browserCfg.provider].label} · Key Ready`
              : "Configure Browser AI Key →"}
          </Link>
        </div>

        <form onSubmit={handleAnalyzeUrl} className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="url"
              value={videoUrlInput}
              onChange={(e) => setVideoUrlInput(e.target.value)}
              placeholder="Paste YouTube video or live stream URL (https://www.youtube.com/watch?v=...)"
              aria-label="YouTube video URL"
              className="saas-input flex-1 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              disabled={analyzing || !hasBrowserKey}
              className="saas-btn-primary disabled:cursor-not-allowed disabled:opacity-50"
            >
              {analyzing ? "Extracting & Analyzing..." : "Analyze Video"}
            </button>
          </div>

          <textarea
            rows={3}
            value={transcriptInput}
            onChange={(e) => setTranscriptInput(e.target.value)}
            placeholder={
              browserCfg.provider === "gemini"
                ? "Optional: paste transcript text (leave blank for Gemini to watch the YouTube URL directly)"
                : "Paste video transcript here (required for Groq / OpenRouter / Ollama)"
            }
            aria-label="Optional video transcript"
            className="saas-input w-full p-2.5 text-xs"
          />

          {analyzeError ? (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-700 dark:text-[#F06575]">
              {analyzeError}
            </div>
          ) : null}
        </form>
      </section>

      {payload?.reason ? (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-800 dark:text-amber-300">
          <div className="font-semibold">Live Stream Monitor Notice: {payload.reason}</div>
          <p className="mt-1 font-normal">
            Add <code>YOUTUBE_CHANNEL</code> in GitHub <strong>Settings → Secrets and variables → Actions → Variables</strong> (or set <code>channel</code> in <code>pipeline/config/videos.json</code>) and run <strong>Actions → YouTube Live Streams</strong>. On-demand URL analysis above works right away.
          </p>
        </div>
      ) : null}

      <section className="saas-card grid gap-3 p-4 sm:grid-cols-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search video title, channel, action points..."
          className="saas-input px-3 py-2 text-xs sm:col-span-2"
        />
        <label className="saas-card-subtle flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 dark:text-[#E8EDF5]">
          <input
            type="checkbox"
            checked={holdingsOnly}
            onChange={(e) => setHoldingsOnly(e.target.checked)}
            className="accent-[#8585F5]"
          />
          My Holdings Only
        </label>
      </section>

      {loading ? (
        <div className="text-xs text-slate-500 dark:text-[#A0AEC0]">Loading video intelligence...</div>
      ) : loadError && savedVideos.length === 0 ? (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-xs font-medium text-red-600 dark:text-[#F06575]">
          {loadError}
        </div>
      ) : filteredVideos.length === 0 ? (
        <div className="saas-card p-5 text-xs text-slate-500 dark:text-[#A0AEC0]">
          No live streams or analyzed YouTube videos yet. Paste a URL above or configure your channel live stream monitor.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredVideos.map((vid) => (
            <VideoIntelCard
              key={vid.id}
              video={vid}
              analyzing={reanalyzingId === vid.id}
              canAnalyzeWithBrowserKey={hasBrowserKey}
              onReanalyze={handleReanalyzeStream}
              onRemove={savedIdSet.has(vid.id) ? handleRemoveSaved : undefined}
            />
          ))}
        </div>
      )}
    </div>
  );
}
