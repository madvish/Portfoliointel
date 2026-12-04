export type DailySentiment = "positive" | "negative" | "neutral";

/**
 * Classify a daily percentage change into positive (> 0), negative (< 0),
 * or neutral (=== 0, null, undefined, or non-finite).
 */
export function getDailySentiment(changePct: number | null | undefined): DailySentiment {
  if (changePct === null || changePct === undefined || !Number.isFinite(changePct) || changePct === 0) {
    return "neutral";
  }
  return changePct > 0 ? "positive" : "negative";
}

/**
 * Return dynamic card container classes (background, border, subtle ambient glow,
 * and 200ms color transition) driven strictly by daily percentage change.
 */
export function performanceCardClasses(changePct: number | null | undefined): string {
  const sentiment = getDailySentiment(changePct);
  const base = "rounded-xl border transition-all duration-200";

  switch (sentiment) {
    case "positive":
      return `${base} border-emerald-500/40 bg-emerald-50/70 hover:border-emerald-500/60 dark:border-[#176B50] dark:bg-[#10251F] dark:shadow-[0_0_20px_-6px_rgba(32,201,151,0.16)] dark:hover:border-[#20C997]/60`;
    case "negative":
      return `${base} border-rose-500/40 bg-rose-50/70 hover:border-rose-500/60 dark:border-[#713047] dark:bg-[#29151E] dark:shadow-[0_0_20px_-6px_rgba(240,101,117,0.16)] dark:hover:border-[#F06575]/60`;
    default:
      return `${base} border-slate-200 bg-white hover:border-[#8585F5]/40 dark:border-[#263149] dark:bg-[#131E32]`;
  }
}

/**
 * Return semantic indicator text color class for percentage changes and P&L values.
 */
export function performanceTextClass(changePct: number | null | undefined): string {
  const sentiment = getDailySentiment(changePct);

  switch (sentiment) {
    case "positive":
      return "text-emerald-600 dark:text-[#20C997]";
    case "negative":
      return "text-rose-600 dark:text-[#F06575]";
    default:
      return "text-slate-500 dark:text-[#A0AEC0]";
  }
}
