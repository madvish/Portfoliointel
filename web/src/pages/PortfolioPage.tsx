import { PagePlaceholder } from "../components/PagePlaceholder";

export function PortfolioPage() {
  return (
    <PagePlaceholder
      title="Portfolio Holdings"
      phase="Phase 0 Scaffold"
      description="Client-side portfolio ledger stored exclusively in browser localStorage with CSV import/export."
      plannedItems={[
        "Sortable holdings table with weight, P&L, day change, and XIRR",
        "CSV import with schema validation, preview, and sample CSV download",
        "CSV export with zero server persistence",
      ]}
    />
  );
}
