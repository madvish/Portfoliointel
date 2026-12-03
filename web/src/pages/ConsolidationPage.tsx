import { PagePlaceholder } from "../components/PagePlaceholder";

export function ConsolidationPage() {
  return (
    <PagePlaceholder
      title="Consolidation Lab"
      phase="Phase 0 Scaffold"
      description="Bottom-up toolkit to concentrate 38 holdings into 15–20 high-conviction positions."
      plannedItems={[
        "Phase 7: Rank all holdings by conviction score with Keep / Trim / Exit toggles",
        "Target portfolio count slider (15–20) with before-vs-after sector, HHI, beta, factor exposure, and 3Y return",
        "Flag redundant correlated pairs (> 0.8) and export action plan CSV",
      ]}
    />
  );
}
