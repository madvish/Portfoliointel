import { describe, expect, it } from "vitest";
import { describeHhi, formatInr, formatIstTimestamp, isStale } from "../lib/format";

describe("isStale", () => {
  const now = Date.parse("2026-12-03T16:00:00+05:30");

  it("returns false for fresh data within 24 hours", () => {
    expect(isStale("2026-12-03T15:00:00+05:30", "fresh", now)).toBe(false);
  });

  it("returns true when older than 24 hours even if flag says fresh", () => {
    expect(isStale("2026-12-02T15:59:59+05:30", "fresh", now)).toBe(true);
  });

  it("returns true when freshness flag is stale or error", () => {
    expect(isStale("2026-12-03T15:59:00+05:30", "stale", now)).toBe(true);
    expect(isStale("2026-12-03T15:59:00+05:30", "error", now)).toBe(true);
  });

  it("returns true for missing or invalid timestamps", () => {
    expect(isStale(null, "fresh", now)).toBe(true);
    expect(isStale("not-a-date", "fresh", now)).toBe(true);
  });
});

describe("formatInr", () => {
  it("formats values in lakhs and crores", () => {
    expect(formatInr(1_250_000, "lakh")).toBe("₹12.50 L");
    expect(formatInr(12_500_000, "crore")).toBe("₹1.25 Cr");
  });

  it("returns explicit n/a with reason when missing", () => {
    expect(formatInr(null, "crore", "feed offline")).toBe("n/a (feed offline)");
    expect(formatInr(undefined, "exact")).toBe("n/a");
  });
});

describe("formatIstTimestamp", () => {
  it("formats ISO timestamp in IST", () => {
    expect(formatIstTimestamp("2026-12-03T16:25:00+05:30")).toContain("IST");
  });

  it("handles missing timestamp gracefully", () => {
    expect(formatIstTimestamp(null)).toBe("n/a (missing timestamp)");
  });
});

describe("describeHhi", () => {
  it("computes effective stock count and concentration band", () => {
    expect(describeHhi(500)).toEqual({
      effectiveStocks: 20,
      bandLabel: "Diversified",
      rangesText: "<1k diverse · 1k–1.8k balanced · >2.5k concentrated",
    });
    expect(describeHhi(2000).effectiveStocks).toBe(5);
    expect(describeHhi(2000).bandLabel).toBe("Moderate conc.");
    expect(describeHhi(null).effectiveStocks).toBeNull();
  });
});
