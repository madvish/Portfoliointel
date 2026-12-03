import type {
  MetaPayload,
  NewsArticle,
  PriceItem,
} from "../../types/data";
import type { Holding } from "../../types/portfolio";
import { isStale } from "../format";
import type { PortfolioSummary } from "./portfolio";

export type AlertSeverity = "critical" | "warning" | "info";

export interface DashboardAlert {
  id: string;
  severity: AlertSeverity;
  title: string;
  detail: string;
  linkTo?: string;
}

export function buildAlerts(input: {
  meta: MetaPayload | null;
  metaError: string | null;
  holdings: Holding[];
  summary: PortfolioSummary;
  prices: Record<string, PriceItem>;
  articles: NewsArticle[];
  nowMs?: number;
}): DashboardAlert[] {
  const { meta, metaError, holdings, summary, prices, articles, nowMs = Date.now() } = input;
  const alerts: DashboardAlert[] = [];

  if (metaError || !meta) {
    alerts.push({
      id: "meta-unavailable",
      severity: "critical",
      title: "Pipeline metadata unavailable",
      detail: metaError ?? "Could not load data/meta.json",
      linkTo: "/settings",
    });
  } else {
    for (const [name, info] of Object.entries(meta.datasets)) {
      if (isStale(info.as_of, info.freshness, nowMs)) {
        alerts.push({
          id: `stale-${name}`,
          severity: "critical",
          title: `Dataset "${name}" is stale`,
          detail: info.reason ?? `Last updated ${info.as_of ?? "n/a"} (>24h or error)`,
          linkTo: "/settings",
        });
      }
    }
  }

  if (summary.unpricedTickers.length > 0) {
    alerts.push({
      id: "unpriced-holdings",
      severity: "warning",
      title: `${summary.unpricedTickers.length} holding(s) missing from prices.json`,
      detail: `Add ${summary.unpricedTickers.slice(0, 5).join(", ")} to pipeline/config/watchlist.json for live LTP.`,
      linkTo: "/portfolio",
    });
  }

  const staleHoldingPrices = holdings
    .map((h) => h.ticker.toUpperCase())
    .filter((t) => {
      const p = prices[t];
      return p && isStale(p.as_of, p.freshness, nowMs);
    });
  if (staleHoldingPrices.length > 0) {
    alerts.push({
      id: "stale-holding-prices",
      severity: "warning",
      title: `${staleHoldingPrices.length} holding price snapshot(s) stale`,
      detail: `Fallback/stale LTP on: ${staleHoldingPrices.slice(0, 5).join(", ")}`,
      linkTo: "/portfolio",
    });
  }

  if (holdings.length > 20) {
    alerts.push({
      id: "consolidation-target",
      severity: "info",
      title: `Portfolio has ${holdings.length} holdings (above 15–20 target)`,
      detail: "Use Consolidation Lab to rank by conviction and trim tail positions.",
      linkTo: "/consolidation",
    });
  }

  if (summary.top5ConcentrationPct !== null && summary.top5ConcentrationPct > 55) {
    alerts.push({
      id: "top5-concentration",
      severity: "warning",
      title: `High Top-5 concentration (${summary.top5ConcentrationPct.toFixed(1)}%)`,
      detail: "Top 5 holdings exceed 55% of portfolio weight.",
      linkTo: "/consolidation",
    });
  }

  const holdingSet = new Set(holdings.map((h) => h.ticker.toUpperCase()));
  const riskNews = articles.filter((a) => {
    const relevant = holdingSet.size === 0 || a.tickers.some((t) => holdingSet.has(t));
    if (!relevant) return false;
    return (
      (a.sentiment !== null && a.sentiment <= -0.3) ||
      a.event_type === "USFDA" ||
      a.event_type === "regulatory"
    );
  });

  for (const art of riskNews.slice(0, 3)) {
    const primaryTicker = art.tickers[0];
    alerts.push({
      id: `news-${art.id}`,
      severity: art.sentiment !== null && art.sentiment <= -0.4 ? "critical" : "warning",
      title: `${art.tickers.join("/")} · ${art.event_type} alert`,
      detail: art.title,
      linkTo: primaryTicker ? `/stock/${primaryTicker}` : "/news",
    });
  }

  return alerts;
}
