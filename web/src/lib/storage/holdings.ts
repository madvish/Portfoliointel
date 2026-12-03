import type { Holding } from "../../types/portfolio";

const HOLDINGS_KEY = "portfoliointel.holdings.v1";
const CAPITAL_HINT_KEY = "portfoliointel.capitalHint.v1";

export function loadHoldings(): Holding[] {
  try {
    const raw = window.localStorage.getItem(HOLDINGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is Holding =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as Holding).ticker === "string" &&
        typeof (item as Holding).quantity === "number" &&
        typeof (item as Holding).avgCost === "number",
    );
  } catch {
    return [];
  }
}

export function saveHoldings(holdings: Holding[]): void {
  try {
    window.localStorage.setItem(HOLDINGS_KEY, JSON.stringify(holdings));
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

export function loadCapitalHint(): number {
  try {
    const raw = window.localStorage.getItem(CAPITAL_HINT_KEY);
    const num = raw ? Number(raw) : NaN;
    return Number.isFinite(num) && num > 0 ? num : 1_000_000;
  } catch {
    return 1_000_000;
  }
}

export function saveCapitalHint(amount: number): void {
  if (!Number.isFinite(amount) || amount <= 0) return;
  try {
    window.localStorage.setItem(CAPITAL_HINT_KEY, String(amount));
  } catch {
    // Ignore storage errors
  }
}
