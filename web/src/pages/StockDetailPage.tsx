import { useParams } from "react-router-dom";
import { PagePlaceholder } from "../components/PagePlaceholder";

export function StockDetailPage() {
  const { ticker = "N/A" } = useParams<{ ticker: string }>();

  return (
    <PagePlaceholder
      title={`Stock Detail · ${ticker.toUpperCase()}`}
      phase="Phase 0 Scaffold"
      description="Single-stock workspace with price chart, 3-year forecast tiers, news timeline, conviction breakdown, and personal notes."
      plannedItems={[
        "Phase 1/5: TradingView Lightweight Charts 1Y daily close price action",
        "Phase 4: FY27E–FY29E forecast table with T1/T2/T3 tier badge and implied upside",
        "Phase 3: Tagged 14-day stock news timeline with event classification and sentiment",
        "Phase 5/6: Conviction score component breakdown and optional Ask-about-this-stock panel",
      ]}
    />
  );
}
