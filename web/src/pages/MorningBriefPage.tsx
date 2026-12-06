import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { DailyBriefCard } from "../components/DailyBriefCard";
import { VideoIntelCard } from "../components/VideoIntelCard";
import { fetchDataFile, useAutoRefreshTick } from "../lib/dataClient";
import { loadSavedVideos } from "../lib/storage/videos";
import { useMorningBrief } from "../lib/useMorningBrief";
import { mergeVideoFeeds } from "./VideosPage";
import type { VideosPayload } from "../types/data";

export function MorningBriefPage() {
  const { brief, archiveDates, selectedDate, selectDate, loading, error } = useMorningBrief();
  const [videosPayload, setVideosPayload] = useState<VideosPayload | null>(null);
  const refreshTick = useAutoRefreshTick();

  useEffect(() => {
    let active = true;
    void fetchDataFile<VideosPayload>("videos.json").then((res) => {
      if (!active) return;
      setVideosPayload(res.data);
    });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  const latestVideos = useMemo(
    () => mergeVideoFeeds(loadSavedVideos(), videosPayload?.videos ?? []).slice(0, 4),
    [videosPayload],
  );

  return (
    <div className="space-y-5">
      <div className="no-print border-b border-slate-200 pb-3.5 dark:border-[#263149]">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-[#E8EDF5]">
          Morning Analyst Brief
        </h1>
        <p className="mt-1 text-xs font-normal text-slate-500 dark:text-[#A0AEC0]">
          Serverless Indian equity morning terminal: cross-asset regime scorecard, z-scores, sector transmission, sentiment, and YouTube live-stream takeaways.
        </p>
      </div>

      <DailyBriefCard
        brief={brief}
        archiveDates={archiveDates}
        selectedDate={selectedDate}
        onSelectDate={selectDate}
        loading={loading}
        error={error}
        showTitle={false}
      />

      <section className="saas-card space-y-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
              YouTube Live Stream &amp; Video Action Points ({latestVideos.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-[#A0AEC0]">
              Recent live streams from {videosPayload?.channel ? `@${videosPayload.channel}/streams` : "configured channel"} and your in-browser analyzed videos.
            </p>
          </div>
          <Link to="/videos" className="text-xs font-medium text-[#8585F5] hover:text-[#9292FF] hover:underline">
            Open Video Intel →
          </Link>
        </div>

        {latestVideos.length === 0 ? (
          <div className="text-xs text-slate-500 dark:text-[#A0AEC0]">
            {videosPayload?.reason || "No live stream transcripts or analyzed videos yet. Open Video Intel to paste a YouTube URL."}
          </div>
        ) : (
          <div className="space-y-3">
            {latestVideos.map((vid) => (
              <VideoIntelCard key={vid.id} video={vid} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
