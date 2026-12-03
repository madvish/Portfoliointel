# Portfolio Intelligence (NSE)

A personal, static-only portfolio intelligence dashboard and Python data pipeline for Indian (NSE) equities, hosted on **GitHub Pages** and refreshed automatically via **GitHub Actions**.

> **Disclaimer:** Output is quantitative and qualitative analysis support only, **not** investment advice.

---

## Architecture & Privacy Guarantees

- **Static-Only Hosting**: Served from `web/dist/` on GitHub Pages (`HashRouter`, zero backend server, zero database).
- **Zero Personal Data in Git**:
  - Holdings (`quantity`, `avgCost`, `buyDate`), GAMMA PI stock notes, conviction weights, factor overrides, consolidation decisions, and optional browser LLM keys live **exclusively** in browser `localStorage` and local CSV files (`holdings*.csv`, `portfolio*.csv` are ignored by `.gitignore`).
  - The Python pipeline (`/pipeline`) sees public ticker symbols only via `pipeline/config/watchlist.json`.
- **Zero Secrets in Code or Logs**:
  - Pipeline keys (`GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `GROQ_API_KEY`, `FRED_API_KEY`) live only in **GitHub Actions Secrets**.
- **Data Envelopes & Freshness**:
  - Every `/data/*.json` payload carries `source`, `as_of` (ISO-8601 IST `+05:30`), and `freshness`. Data older than **24 hours** or errored is flagged with a red `STALE` badge and surfaced in Dashboard alerts.

---

## Repository Layout

```text
.github/workflows/
  data-refresh.yml      # NSE 30-min market-hours cron + post-close run (UTC)
  deploy.yml            # Builds web/dist and deploys to GitHub Pages
docs/
  methodology.md        # GAMMA PI™ + Conviction Score + Consolidation discipline
pipeline/
  config/               # watchlist.json, aliases.json, factor_map.json, llm.json
  fetch_prices.py       # yfinance NSE (.NS) LTP, 1D%, 52W, 20D turnover, 1Y closes
  fetch_macro.py        # Nifty, Sensex, VIX, SPX, Nasdaq, DXY, US10Y, Brent, Gold, USDINR (+ optional FRED)
  fetch_news.py         # Google News + ET Markets + Moneycontrol RSS (14d, max 30/ticker, deduped)
  score_news.py         # Event classifier + rule sentiment + optional cached FinBERT (--finbert)
  fetch_forecasts.py    # 3-tier FY27E–FY29E engine (T1 manual CSV > T2 consensus > T3 sector mean-reversion)
  llm.py                # Provider-agnostic OpenAI-compatible client (Gemini -> OpenRouter -> Groq)
  build_brief.py        # Morning note with number-check guardrail, brief_cache, and template fallback
  tests/                # pytest unit test suite
data/
  *.json                # Static snapshots read by the frontend
  forecasts/manual/     # Place <TICKER>.csv here to override with Tier 1 manual models (_TEMPLATE.csv included)
web/
  src/lib/analytics/    # Pure, unit-tested portfolio, XIRR, risk, factor, conviction, alerts, consolidation
  src/lib/csv/          # Standard + allocation ("Name,Avg. Price,%") CSV parser & exporter
  src/pages/            # Dashboard, Portfolio, Stock/:ticker, Macro, News, Consolidation, Settings
```

---

## Local Development & Verification

### Python Pipeline
```bash
pip install -r pipeline/requirements.txt
pytest pipeline/tests
```

Run individual pipeline stages manually:
```bash
python -m pipeline.fetch_prices
python -m pipeline.fetch_macro
python -m pipeline.fetch_news
python -m pipeline.score_news        # add --finbert (or ENABLE_FINBERT=true) for Phase 3b FinBERT
python -m pipeline.fetch_forecasts
python -m pipeline.build_brief
```

### Frontend (`web/`)
```bash
cd web
npm install
npm run typecheck
npm test
npm run build
```

*(On Windows PowerShell if script policy blocks `npm.ps1`, use `npm.cmd` instead of `npm`.)*

---

## GitHub Actions & GitHub Pages Configuration

1. **GitHub Pages**: **Settings → Pages → Source → GitHub Actions**.
   - `deploy.yml` sets `VITE_BASE_PATH="/${GITHUB_REPOSITORY#*/}/"` automatically so subpath routing matches exact repo capitalization.
2. **Workflow Permissions**: **Settings → Actions → General → Workflow permissions → Read and write permissions** (allows `data-refresh.yml` to commit updated `data/*.json` snapshots only on change).
3. **Optional Secrets** (**Settings → Secrets and variables → Actions**):
   - `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `GROQ_API_KEY` — enables live LLM morning briefs (falls back to deterministic template brief if omitted).
   - `FRED_API_KEY` — enables optional US Treasury/Fed Funds FRED macro series.
4. **Optional Customization**:
   - **FinBERT Sentiment (Phase 3b)**: Add Repository Variable `ENABLE_FINBERT=true` and uncomment `transformers`/`torch` in `pipeline/requirements.txt`.
   - **Analyst Voice**: Add `docs/voice.md` to append your personal writing rules to `build_brief.py`'s system prompt.
   - **Tier-1 Manual Forecasts**: Copy `data/forecasts/manual/_TEMPLATE.csv` to `data/forecasts/manual/<TICKER>.csv`.
