import type { ConsolidationAction } from "../../types/portfolio";

const DECISIONS_KEY = "portfoliointel.consolidationDecisions.v1";
const TARGET_COUNT_KEY = "portfoliointel.consolidationTargetCount.v1";

export function loadConsolidationDecisions(): Record<string, ConsolidationAction> {
  try {
    const raw = window.localStorage.getItem(DECISIONS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, ConsolidationAction> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (v === "keep" || v === "trim" || v === "exit") {
        out[k.toUpperCase()] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function saveConsolidationDecisions(decisions: Record<string, ConsolidationAction>): void {
  try {
    window.localStorage.setItem(DECISIONS_KEY, JSON.stringify(decisions));
  } catch {
    // Ignore storage errors
  }
}

export function loadTargetCount(): number {
  try {
    const raw = window.localStorage.getItem(TARGET_COUNT_KEY);
    const num = raw ? Number(raw) : NaN;
    if (Number.isFinite(num) && num >= 15 && num <= 20) {
      return Math.round(num);
    }
    return 18;
  } catch {
    return 18;
  }
}

export function saveTargetCount(count: number): void {
  try {
    window.localStorage.setItem(TARGET_COUNT_KEY, String(count));
  } catch {
    // Ignore storage errors
  }
}
