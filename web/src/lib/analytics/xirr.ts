export interface Cashflow {
  date: Date;
  amount: number; // negative for outflow (buy), positive for inflow (current value)
}

const MS_PER_YEAR = 365.0 * 24 * 60 * 60 * 1000;

function npv(rate: number, cashflows: Cashflow[], t0: number): number {
  let total = 0;
  for (const cf of cashflows) {
    const years = (cf.date.getTime() - t0) / MS_PER_YEAR;
    total += cf.amount / Math.pow(1 + rate, years);
  }
  return total;
}

function dNpv(rate: number, cashflows: Cashflow[], t0: number): number {
  let total = 0;
  for (const cf of cashflows) {
    const years = (cf.date.getTime() - t0) / MS_PER_YEAR;
    if (years === 0) continue;
    total -= (years * cf.amount) / Math.pow(1 + rate, years + 1);
  }
  return total;
}

/**
 * Compute annualized XIRR (as decimal, e.g. 0.145 = 14.5% p.a.) using Newton-Raphson
 * with bisection fallback. Returns null if cashflows cannot produce a valid IRR.
 */
export function computeXirr(cashflows: Cashflow[]): number | null {
  if (cashflows.length < 2) return null;
  const hasPos = cashflows.some((c) => c.amount > 0);
  const hasNeg = cashflows.some((c) => c.amount < 0);
  if (!hasPos || !hasNeg) return null;

  const sorted = [...cashflows].sort((a, b) => a.date.getTime() - b.date.getTime());
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  if (!first || !last) return null;
  if (last.date.getTime() <= first.date.getTime()) return null;

  const t0 = first.date.getTime();
  let rate = 0.12;

  for (let i = 0; i < 60; i += 1) {
    const f = npv(rate, sorted, t0);
    if (Math.abs(f) < 1e-6) {
      return Number.isFinite(rate) ? rate : null;
    }
    const df = dNpv(rate, sorted, t0);
    if (Math.abs(df) < 1e-10) break;
    const next = rate - f / df;
    if (!Number.isFinite(next) || next <= -0.999) break;
    if (Math.abs(next - rate) < 1e-7) {
      return next;
    }
    rate = next;
  }

  // Bisection fallback across [-0.95, 10.0]
  let lo = -0.95;
  let hi = 10.0;
  let fLo = npv(lo, sorted, t0);
  const fHi = npv(hi, sorted, t0);
  if (Number.isNaN(fLo) || Number.isNaN(fHi) || fLo * fHi > 0) {
    return null;
  }

  for (let i = 0; i < 100; i += 1) {
    const mid = (lo + hi) / 2;
    const fMid = npv(mid, sorted, t0);
    if (Math.abs(fMid) < 1e-6 || (hi - lo) / 2 < 1e-7) {
      return mid;
    }
    if (fLo * fMid <= 0) {
      hi = mid;
    } else {
      lo = mid;
      fLo = fMid;
    }
  }

  return null;
}
