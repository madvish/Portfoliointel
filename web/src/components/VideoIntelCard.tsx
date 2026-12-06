import { useState } from "react";
import { Link } from "react-router-dom";
import type { VideoIntelItem } from "../types/data";

interface VideoIntelCardProps {
  video: VideoIntelItem;
  analyzing?: boolean;
  canAnalyzeWithBrowserKey?: boolean;
  onReanalyze?: (video: VideoIntelItem) => void;
  onRemove?: (id: string) => void;
}

export function VideoIntelCard({
  video,
  analyzing = false,
  canAnalyzeWithBrowserKey = false,
  onReanalyze,
  onRemove,
}: VideoIntelCardProps) {
  const [expanded, setExpanded] = useState(false);

  return (
    <article className="saas-card space-y-2.5 p-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-md bg-[#1B1A45] px-2 py-0.5 text-[10px] font-semibold text-[#8585F5]">
            {video.source_type === "channel_live_stream" ? "Live Stream" : "On-Demand URL"}
          </span>
          {video.ai_synthesized ? (
            <span className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:border-[#176B50] dark:bg-[#10251F] dark:text-[#20C997]">
              AI Action Points{video.model ? ` · ${video.model}` : ""}
            </span>
          ) : (
            <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:border-[#263149] dark:bg-[#182238] dark:text-[#A0AEC0]">
              Transcript Pointers
            </span>
          )}
          {video.tickers.map((t) => (
            <Link
              key={t}
              to={`/stock/${t}`}
              className="rounded-md bg-[#8585F5]/15 px-2 py-0.5 text-[10px] font-semibold text-[#6C6CE5] hover:underline dark:text-[#A2A2FF]"
            >
              {t}
            </Link>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] text-slate-500 dark:text-[#A0AEC0] num-tabular">
            {video.channel} · {video.published_date}
          </span>
          {onReanalyze ? (
            <button
              type="button"
              disabled={analyzing || !canAnalyzeWithBrowserKey}
              onClick={() => onReanalyze(video)}
              title={
                canAnalyzeWithBrowserKey
                  ? "Analyze transcript with your Settings browser API key"
                  : "Add a browser API key in Settings first"
              }
              className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[11px] font-medium text-emerald-700 transition hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-50 dark:text-[#20C997]"
            >
              {analyzing
                ? "Analyzing..."
                : video.transcript?.trim()
                  ? "Analyze with AI Key"
                  : "Analyze URL with AI Key"}
            </button>
          ) : null}
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
            className="rounded-md border border-[#8585F5]/40 bg-[#8585F5]/10 px-2.5 py-1 text-[11px] font-medium text-[#6C6CE5] transition hover:bg-[#8585F5]/20 dark:text-[#A2A2FF]"
          >
            {expanded ? "Hide Transcript & Details" : "View Transcript & Details"}
          </button>
          {onRemove ? (
            <button
              type="button"
              onClick={() => onRemove(video.id)}
              aria-label={`Remove ${video.title}`}
              className="rounded-md border border-rose-500/30 px-2 py-1 text-[11px] font-medium text-rose-600 hover:bg-rose-500/10 dark:text-[#F06575]"
            >
              Remove
            </button>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
          {video.title}
        </h3>
        <a
          href={video.url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[11px] font-medium text-[#8585F5] hover:underline"
        >
          Open on YouTube ↗
        </a>
      </div>

      <div>
        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#A0AEC0]">
          Action Points
        </div>
        {video.action_points.length === 0 ? (
          <div className="mt-1 text-xs text-slate-500 dark:text-[#A0AEC0]">
            No action points extracted yet.
          </div>
        ) : (
          <ul className="mt-1.5 space-y-1 text-slate-700 dark:text-[#CBD5E1]">
            {video.action_points.map((pt, i) => (
              <li key={`${i}-${pt}`} className="flex items-start gap-2">
                <span className="mt-0.5 text-[#8585F5]">•</span>
                <span>{pt}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {video.market_implication ? (
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-700 dark:border-[#263149] dark:bg-[#182238] dark:text-[#A0AEC0]">
          <strong className="font-medium text-slate-900 dark:text-[#E8EDF5]">Market Implication:</strong>{" "}
          {video.market_implication}
        </div>
      ) : null}

      {expanded ? (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-[#263149] dark:bg-[#141D30]">
          {video.summary_pointers.length > 0 ? (
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#A0AEC0]">
                Key Pointers
              </div>
              <ul className="mt-1 space-y-1 text-slate-700 dark:text-[#CBD5E1]">
                {video.summary_pointers.map((pt, i) => (
                  <li key={`${i}-${pt}`}>• {pt}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {video.sectors.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {video.sectors.map((sec) => (
                <span
                  key={sec}
                  className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:border-[#263149] dark:bg-[#182238] dark:text-[#A0AEC0]"
                >
                  {sec}
                </span>
              ))}
            </div>
          ) : null}

          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#A0AEC0]">
              Extracted Transcript ({video.transcript_chars ?? video.transcript?.length ?? 0} chars)
            </div>
            <div className="mt-1.5 max-h-60 overflow-y-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-3 text-[11px] leading-relaxed text-slate-700 dark:border-[#263149] dark:bg-[#0D1526] dark:text-[#CBD5E1]">
              {video.transcript?.trim() || video.transcript_error || "Transcript text not stored for this entry."}
            </div>
          </div>
        </div>
      ) : null}
    </article>
  );
}
