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
  morning_brief.yml     # Morning Analyst Brief: several overnight attempts, publishes once after 06:00 IST
  deploy.yml            # Builds web/dist and deploys to GitHub Pages
docs/
  methodology.md        # GAMMA PI™ + Conviction Score + Consolidation discipline
scripts/
  config.py             # Benchmarks, RSS feeds, thresholds, score rules, Groq model, holidays
  schema.json           # JSON Schema validated before writing brief snapshots
  build_brief.py        # Deterministic metrics, regime scorecard, RSS + Groq brief generator
  requirements.txt      # Minimal dependencies (requests, pandas, yfinance, feedparser, jsonschema)
pipeline/
  config/               # watchlist.json, aliases.json, factor_map.json, llm.json, alias_exclusions.json (similar company names to ignore)
  fetch_prices.py       # yfinance NSE (.NS) LTP, 1D%, 52W, 20D turnover, 1Y closes
  fetch_macro.py        # Nifty, Sensex, VIX, SPX, Nasdaq, DXY, US10Y, Brent, Gold, USDINR (+ optional FRED)
  fetch_news.py         # Google News + ET Markets + Moneycontrol RSS (14d, max 30/ticker, deduped)
  score_news.py         # Event classifier + rule sentiment + optional cached FinBERT (--finbert)
  fetch_forecasts.py    # 3-tier FY27E–FY29E engine (T1 manual CSV > T2 consensus > T3 sector mean-reversion)
  fetch_reports.py      # Telegram sell-side PDF scanner (filename-filtered, pypdf + Groq synthesis)
  config/reports.json   # Channel handle, scan caps, macro/sector filename keywords
  fetch_videos.py       # YouTube Live Stream transcript extractor (yt-dlp + youtube-transcript-api)
  config/videos.json    # Channel @handle/streams monitor configuration
  llm.py                # Provider-agnostic OpenAI-compatible client (Gemini -> OpenRouter -> Groq)
  tests/                # pytest unit test suite for /pipeline
tests/
  test_brief.py         # pytest unit test suite for scripts/build_brief.py
data/
  latest.json           # Latest Morning Analyst Brief snapshot
  index.json            # Archive index of brief dates (newest first)
  YYYY-MM-DD.json       # Daily Morning Analyst Brief archive snapshots
  calendar.json         # Manually maintained macro/earnings catalyst calendar
  *.json                # Static snapshots read by the frontend
  forecasts/manual/     # Place <TICKER>.csv here to override with Tier 1 manual models (_TEMPLATE.csv included)
web/
  src/lib/analytics/    # Pure, unit-tested portfolio, brief regime, XIRR, risk, factor, conviction, alerts
  src/lib/csv/          # Standard + allocation ("Name,Avg. Price,%") CSV parser & exporter
  src/pages/            # Dashboard, Morning Brief, Portfolio, Stock/:ticker, Macro, News, Reports, Videos, Consolidation, Settings
```

---

## Local Development & Verification

### Python Pipeline & Morning Analyst Brief
```bash
pip install -r scripts/requirements.txt
pip install -r pipeline/requirements.txt
pytest tests pipeline/tests
```

Run individual stages manually:
```bash
python scripts/build_brief.py --dry-run   # Numbers + RSS without calling Groq (sets stub narrative)
python scripts/build_brief.py             # Full Morning Analyst Brief (requires GROQ_API_KEY env var)
python -m pipeline.fetch_prices
python -m pipeline.fetch_macro
python -m pipeline.fetch_news
python -m pipeline.score_news             # add --finbert (or ENABLE_FINBERT=true) for Phase 3b FinBERT
python -m pipeline.fetch_forecasts
python -m pipeline.fetch_reports          # Scan Telegram channel PDFs (requires TELEGRAM_* + GROQ_API_KEY)
python scripts/telegram_session.py        # Generate StringSession once locally for GitHub Secrets
python -m pipeline.fetch_videos           # Sync live-stream transcripts (or --url <youtube_url>)
```

### Frontend (`web/`) & Local Static Preview
```bash
cd web
npm install
npm run typecheck
npm test
npm run build
npx vite preview --port 4173 --strictPort
```

If serving `web/dist/` directly with Python (`python -m http.server 4173 --directory web/dist`), build first with `VITE_BASE_PATH=/ npm run build` so asset and `/data/*.json` paths resolve from root `/`.

*(On Windows PowerShell if script policy blocks `npm.ps1`, use `npm.cmd` and `npx.cmd` instead of `npm`/`npx`.)*

---

## GitHub Actions & GitHub Pages Configuration

1. **GitHub Pages**: **Settings → Pages → Source → GitHub Actions**.
   - `deploy.yml` sets `VITE_BASE_PATH="/${GITHUB_REPOSITORY#*/}/"` automatically so subpath routing matches exact repo capitalization.
   - `Data Refresh`, `Morning Analyst Brief`, `Telegram Research Reports`, and `YouTube Live Streams` trigger `deploy.yml` upon completion.
2. **Workflow Permissions**: **Settings → Actions → General → Workflow permissions → Read and write permissions** (allows workflows to commit updated `data/*.json` snapshots only on change).
3. **Secrets** (**Settings → Secrets and variables → Actions**):
   - `GROQ_API_KEY` — used by `scripts/build_brief.py` and `pipeline/fetch_reports.py` in GitHub Actions to generate narrative synthesis and PDF intelligence (never exposed to browser JS).
   - `TELEGRAM_API_ID`, `TELEGRAM_API_HASH`, `TELEGRAM_SESSION` — used by `pipeline/fetch_reports.py` (`.github/workflows/reports-refresh.yml`) to scan public channel `@EquityResearchReportsbyMWIZ` by **filename only**, download matched watchlist-stock and macro/sector PDFs to ephemeral `/tmp`, extract text (`pypdf`), delete PDFs immediately, and write grounded JSON to `data/reports.json`. Generate `TELEGRAM_SESSION` locally via `python scripts/telegram_session.py`. Optional repo variable `TELEGRAM_CHANNEL` overrides the channel handle.
   - `FINCRUX_API_KEY` — used by `scripts/config.py` in GitHub Actions to fetch daily FII/DII net cash flows (`/api/market/fii` + `/api/market/dii`, 2 requests/day within the free-tier limit). Never stored in code or frontend bundles.
   - `FRED_API_KEY` — optional key for `pipeline/fetch_macro.py` US Treasury/Fed Funds series.
4. **Customizing the Morning Analyst Brief**:
   - **Symbols & RSS Feeds**: Edit `MARKET_SYMBOLS` and `RSS_FEEDS` in `scripts/config.py`.
   - **Groq Model**: Default is `openai/gpt-oss-120b` (`GROQ_MODEL` in `scripts/config.py`). Verify active model availability in the Groq console before changing.
   - **Catalyst Calendar**: Edit `data/calendar.json` (upcoming central bank meetings, macro prints, earnings dates). Each entry needs a `date` (`YYYY-MM-DD`) and `event`; undated and past entries are left out of the brief.
   - **Pluggable Adapters (`India 10Y`, `FII/DII Flows`, `Advance/Decline`)**: `fetch_fii_dii_flows()` in `scripts/config.py` reads daily FII/DII cash flows from Fincrux (`api.fincrux.org`) when `FINCRUX_API_KEY` is configured and persists rolling history in `data/fii_history.json` for 3-day seller classification. `fetch_india_10y()` and `fetch_advance_decline()` return `None` by default unless wired to a licensed feed (avoid scraping sites that block automated bots). While returning `None`, they appear as `n/a` and are listed in `data_gaps`.
   - **Holiday Calendar**: `INDIA_HOLIDAYS` in `scripts/config.py` is a simplified list checked when `--respect-holidays` is passed in `morning_brief.yml`. Update annually; US vs. India holiday differences can temporarily cause prior-session carry-over in US/commodity series.
   - **Verification & AI Limitations**: All arithmetic (1D/1W/1M changes, 1Y z-scores, moving averages, 7-factor regime score, sentiment averages) runs deterministically in Python (`scripts/build_brief.py`, mirrored in `web/src/lib/analytics/morningBriefRegime.ts`). Narrative cards carry `"AI-drafted, verify before use"` and are rejected cleanly if numeric traceability against the computed payload fails.
5. **Optional Portfolio Customization**:
   - **FinBERT Sentiment (Phase 3b)**: Add Repository Variable `ENABLE_FINBERT=true` and uncomment `transformers`/`torch` in `pipeline/requirements.txt`.
   - **Tier-1 Manual Forecasts**: Copy `data/forecasts/manual/_TEMPLATE.csv` to `data/forecasts/manual/<TICKER>.csv`.
