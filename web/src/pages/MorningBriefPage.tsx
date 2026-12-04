import { DailyBriefCard } from "../components/DailyBriefCard";
import { useMorningBrief } from "../lib/useMorningBrief";

export function MorningBriefPage() {
  const { brief, archiveDates, selectedDate, selectDate, loading, error } = useMorningBrief();

  return (
    <div className="space-y-4">
      <div className="no-print border-b border-slate-200 pb-3.5 dark:border-[#263149]">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-[#E8EDF5]">
          Morning Analyst Brief
        </h1>
        <p className="mt-1 text-xs font-normal text-slate-500 dark:text-[#A0AEC0]">
          Serverless Indian equity morning terminal: cross-asset regime scorecard, z-scores, sector transmission, sentiment, and data gaps.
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
    </div>
  );
}
