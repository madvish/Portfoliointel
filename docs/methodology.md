# Portfolio Intelligence Methodology (GAMMA PI™ + Quantitative Scoring)

This document defines the analytical rules used across **Portfolio Intelligence** for Indian (NSE) equities, combining quantitative portfolio risk/conviction scoring with institutional equity research discipline (GAMMA PI™).

> **Disclaimer:** Output is analysis support only, not investment advice.

---

## 1. Core Research Discipline (GAMMA PI™)

1. **Variant View vs. Consensus (`FaVeS™`)**:
   - A stock only outperforms if market expectations adjust toward your forecast or valuation.
   - Separate **Undisputable Facts** (reported numbers, prices), **Views of Others** (Tier-2 consensus, news commentary), and **Your Independent Thesis** (Tier-1 manual CSV models & stock notes).
   - Pure multiple-rerating arguments without earnings differentiation or a structural inflection are flagged as low-conviction.

2. **Materiality Filtering (`EPIC™`)**:
   - Focus strictly on the **1–4 critical factors** per stock capable of moving EPS/EBIT by **≥ 5%** over a **6–18 month** horizon.
   - Filter out high-frequency, low-materiality news ("Vortex" noise) using event-type classification (`results`, `guidance`, `order_win`, `M&A`, `USFDA`, `regulatory`, `management`, `rating_change`) and income-statement leverage intuition (Pricing > Operating Costs > Volume).

3. **Catalysts & Entry Discipline (`TIER™`)**:
   - Cheap valuation without a P&L-traceable catalyst and realistic timing is a value-trap risk (*No Catalyst = No Stock Call*).
   - Check imminent risks (adverse near-term quarter consensus, regulatory/USFDA overhangs, high correlation crowding) before adding exposure.

4. **Valuation Sanity (`SHARE™`)**:
   - Pair every base-case target with **Base / Upside / Downside** context and avoid reverse-engineering multiples.
   - Tier-3 fallback forecasts (`trailing 3Y CAGR` mean-reverted toward sector median) are always marked **"model-generated, low confidence"** and capped within prudent growth/multiple bounds.

---

## 2. Conviction Score (0–100)

Each stock is scored transparently from **0 to 100** as a weighted sum of six components (all weights user-editable in **Settings**, normalized to 100%):

| Component | Default Weight | Input & Measurement | Missing-Data Rule |
| :--- | :---: | :--- | :--- |
| **Upside to Target** | 25% | Implied upside % vs LTP from highest forecast tier (`T1 > T2 > T3`), mapped `-20%..+40%` → `0..100` | Neutral `50` + explicit `n/a` tag |
| **Forecast Growth** | 20% | Projected FY27E→FY29E EPS (or Revenue) CAGR, mapped `-10%..+30%` → `0..100` | Neutral `50` + explicit `n/a` tag |
| **Valuation vs History** | 15% | Current price discount/premium vs 1Y mean close (`(mean_1y - ltp) / mean_1y`), mapped `-25%..+25%` → `0..100` | Neutral `50` + explicit `n/a` tag |
| **News Sentiment Trend** | 15% | 14-day article sentiment (`-1..+1`) with recency tilt (last 7d weighted 1.5×), mapped to `0..100` | Neutral `50` ("No recent news") |
| **6M Momentum** | 15% | 6-month (~126 trading days) total price return, mapped `-30%..+50%` → `0..100` | Neutral `50` + explicit `n/a` tag |
| **Liquidity** | 10% | 20-day average daily NSE turnover (₹ Cr), log-scaled `₹1 Cr .. ₹500+ Cr` → `20..100` | Market-cap fallback or `50` + reason |

---

## 3. Risk, Correlation & Factor Sensitivity

- **Beta vs. Nifty 50**: Computed from aligned 1Y daily simple returns (`Cov(r_stock, r_nifty) / Var(r_nifty)`), requiring ≥ 30 overlapping trading days.
- **Pairwise Correlation Matrix**: Pearson correlation of aligned 1Y daily returns across holdings; pairs with `r > 0.80` are flagged as potential crowding/redundancy candidates in **Macro** and **Consolidation Lab**.
- **Factor Sensitivity (`config/factor_map.json`)**: Maps tickers and sectors to signed factor betas across `crude`, `usdinr`, `us10y`, `nasdaq`, `nifty`, `china_demand`, and `pharma_pricing`, enabling portfolio-level net exposure checks against daily macro moves.

---

## 4. Portfolio Consolidation Discipline (38 → 15–20 Names)

- Rank holdings bottom-up by Conviction Score, inspect overlapping correlated pairs (`r > 0.80`), trim/exit low-conviction or redundant positions, and compare before-vs-after sector weights, Top-5 concentration, HHI, portfolio beta, net factor exposures, and weighted implied upside to target (T2 consensus targets are ~12-month analyst views, not 3-year forecasts).
