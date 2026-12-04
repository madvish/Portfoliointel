import { useEffect, useState } from "react";
import { fetchDataFile } from "./dataClient";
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

  useEffect(() => {
    let active = true;
    void fetchDataFile<string[]>("index.json").then((res) => {
      if (!active || !Array.isArray(res.data)) return;
      setArchiveDates(res.data);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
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
  }, [selectedDate]);

  return {
    brief,
    archiveDates,
    selectedDate,
    selectDate: setSelectedDate,
    loading,
    error,
  };
}
