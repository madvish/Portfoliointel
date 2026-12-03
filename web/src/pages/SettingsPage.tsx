import { PagePlaceholder } from "../components/PagePlaceholder";

export function SettingsPage() {
  return (
    <PagePlaceholder
      title="Settings & Diagnostics"
      phase="Phase 0 Scaffold"
      description="Watchlist management, conviction scoring weights, factor mapping, optional browser LLM key, and dataset freshness."
      plannedItems={[
        "Phase 2–5: Conviction weights editor and factor sensitivity map editor",
        "Phase 6: Optional browser-only API key stored exclusively in localStorage",
        "Phase 8: Per-dataset freshness, last error diagnostics, and manual CSV template links",
      ]}
    />
  );
}
