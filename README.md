# Portfolio Intelligence (NSE)

A personal, static-only portfolio intelligence dashboard for Indian (NSE) equities, powered by GitHub Actions (`/pipeline`) and hosted on GitHub Pages (`/web`).

> **Disclaimer:** This tool provides quantitative and qualitative analysis support only. It is **not** investment advice.

## Architecture
- **`pipeline/`**: Python 3.11 data scripts (run via GitHub Actions cron) writing static JSON envelopes to `data/`.
- **`data/`**: Static JSON snapshots (`prices.json`, `macro.json`, `news.json`, `forecasts.json`, `brief.json`, `brief_cache.json`, `meta.json`) and manual forecast CSVs (`data/forecasts/manual/<TICKER>.csv`).
- **`web/`**: Vite + React + TypeScript (strict) + Tailwind CSS static SPA using `HashRouter`. Personal holdings remain exclusively in browser `localStorage` and local CSV files.

## Local Development

### Python Pipeline Tests
```bash
pip install -r pipeline/requirements.txt
pytest pipeline/tests
```

### Frontend (`web/`)
```bash
cd web
npm install
npm run dev
```

On Windows PowerShell (if script execution policy blocks `npm.ps1`), use `npm.cmd`:
```powershell
cd web
npm.cmd install
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
```

## GitHub Pages Setup
1. In GitHub repo **Settings → Pages**, set **Source** to **GitHub Actions**.
2. In **Settings → Actions → General → Workflow permissions**, enable **Read and write permissions** (required for scheduled data refresh commits starting in Phase 1).
3. `deploy.yml` automatically derives `VITE_BASE_PATH` from `GITHUB_REPOSITORY` (matching exact repo capitalization). Local builds default to `/Portfoliointel/`.
