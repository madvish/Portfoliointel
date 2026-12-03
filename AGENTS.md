# Repository Agent Instructions

This repository holds **Portfolio Intelligence**, a personal, static-only web dashboard and Python data pipeline for Indian (NSE) equities.

## Architecture & Hard Constraints
- **Static Hosting Only**: Hosted on GitHub Pages (`web/dist/`). No backend server and no database.
- **Privacy & Secrets**:
  - Holdings (quantities, buy prices, buy dates) live **only** in browser `localStorage` and user-imported/exported CSVs. Never commit personal holdings or `holdings*.csv` / `portfolio*.csv`.
  - The Python pipeline (`/pipeline`) sees tickers only via `pipeline/config/watchlist.json`.
  - API keys and secrets live **only** in GitHub Actions Secrets (for pipeline runs) or browser `localStorage` (optional user-supplied browser key). Never write secrets into code, JSON data files, or logs.
- **Data Envelopes & Freshness**:
  - Every `/data/*.json` payload includes `source`, `as_of` (ISO-8601 in IST `+05:30`), and `freshness`.
  - UI surfaces `as_of` in IST and flags data older than 24 hours as `stale`.
- **Fault Tolerance & Data Integrity**:
  - Each data source in `/pipeline` runs with timeouts, retries, and isolated error handling, falling back to the last good JSON on failure.
  - Never fabricate financial numbers; missing metrics must be represented explicitly with `"n/a"` and a reason.
- **Locale & Disclaimer**:
  - Currency in INR (`₹`) with Indian numbering (`lakh`/`crore` toggle) and IST (`Asia/Kolkata`) timestamps.
  - Output is analysis support only, not investment advice.

## Verification Commands
- **Pipeline tests**: `pytest pipeline/tests`
- **Frontend typecheck**: `cd web && npm run typecheck` (on Windows PowerShell: `npm.cmd run typecheck`)
- **Frontend tests**: `cd web && npm test` (on Windows PowerShell: `npm.cmd test`)
- **Frontend build**: `cd web && npm run build` (on Windows PowerShell: `npm.cmd run build`)

## Vite Base Path
- `web/vite.config.ts` reads `VITE_BASE_PATH` (default `/Portfoliointel/`).
- `.github/workflows/deploy.yml` sets `VITE_BASE_PATH` from `GITHUB_REPOSITORY` so GitHub Pages subpath routing matches the exact repository capitalization.
