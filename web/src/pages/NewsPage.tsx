import { PagePlaceholder } from "../components/PagePlaceholder";

export function NewsPage() {
  return (
    <PagePlaceholder
      title="News Intelligence"
      phase="Phase 0 Scaffold"
      description="Deduplicated 14-day RSS feed tagged to watchlist tickers with event classification and sentiment."
      plannedItems={[
        "Phase 3: Google News, ET Markets, and Moneycontrol RSS ingestion",
        "Filters by ticker, sector, event type (results, guidance, USFDA, etc.), and sentiment",
        "Phase 3b (optional): FinBERT headline sentiment scoring behind feature flag",
      ]}
    />
  );
}
