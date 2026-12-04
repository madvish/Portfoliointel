import { useEffect, useState } from "react";
import { fetchDataFile, useAutoRefreshTick } from "./dataClient";
import type { MorningBriefPayload } from "../types/data";

export interface MorningBriefState {
  brief: MorningBriefPayload | null;
  archiveDates: string[];
  selectedDate: string;
  selectDate: (date: string) => void;
  loading: boolean;
  error: string | null;
}

export function useMorningBrief(): MorningBriefState {
  const [brief, setBrief] = useState<MorningBriefPayload | null>(null);
  const [archiveDates, setArchiveDates] = useState<string[]>([]);
  const [selectedDate, setSelectedDate] = useState<string>("latest");
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const refreshTick = useAutoRefreshTick();

  useEffect(() => {
    let active = true;
    void fetchDataFile<string[]>("index.json").then((res) => {
      if (!active || !Array.isArray(res.data)) return;
      setArchiveDates(res.data);
    });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  useEffect(() => {
    let active = true;
    setLoading((prev) => prev);
    const filename = selectedDate === "latest" ? "latest.json" : `${selectedDate}.json`;
    void fetchDataFile<MorningBriefPayload>(filename).then((res) => {
      if (!active) return;
      setBrief(res.data);
      setError(res.error);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [selectedDate, refreshTick]);

  return {
    brief,
    archiveDates,
    selectedDate,
    selectDate: setSelectedDate,
    loading,
    error,
  };
}
