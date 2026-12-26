# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Energy Price Navigator — fetches, caches, and visualizes Austrian and German electricity spot market prices from the aWATTar API. Deployed as a static site on GitHub Pages.

## Commands

```bash
npm install          # Install dependencies (node-fetch, luxon)
node prefetch.js     # Fetch latest price data and update cached JSON files
```

There are no test or lint commands configured. The project has no build step — the frontend is vanilla JS served directly.

## Architecture

### Data Pipeline

`prefetch.js` is the core backend script. It runs several times a day via GitHub Actions (scheduled runs often start hours late, hence the redundancy) and always requests data up to the end of the following day:
1. Fetches hourly market prices from `api.awattar.at` / `api.awattar.de`
2. Merges new data with existing `page/cached-data-austria.json` and `page/cached-data-germany.json` (deduplicates by timestamp)
3. Writes updated JSON files, commits, and deploys to GitHub Pages

`availableData.js` is a utility to probe the API for the earliest available data point using binary search.

### Frontend

`page/index.html` is the single-page application, with JS split into `page/js/`:
- `gridfees.js` — loads grid fee data from the gridfees API, maps dates to amendment years and tariff periods
- `pricing.js` — provider fee calculation, electricity tax with date-dependent rates
- `chart.js` — Chart.js stacked bar chart rendering, zoom/pan, current-hour highlighting
- `table.js` — paginated data table (50 rows/page)
- `app.js` — init, fetchData, cached data management, price assembly, event wiring. If the cache ends before the selected end date, `topUpFromApi` loads the missing tail live from the aWATTar API (no request before 13:30 Vienna time if the cache already covers today, since day-ahead prices aren't published earlier; after that throttled to one attempt per 5 minutes while nothing new is available)

No bundler — plain `<script>` tags loaded in dependency order. Chart.js and chartjs-plugin-zoom via CDN.

### Price Calculation Model

Each hourly price is composed of:
- **Market price**: from API (EUR/MWh, converted to ct/kWh by ÷10)
- **Grid fees**: fetched from `https://spotprices.github.io/gridfees/v1/all.json` (Netzebene 7 nicht gemessen), variable cost only: `arbeitspreis + netzverlustentgelt`
- **Provider fees**: aWATTar (1.5 ct/kWh + 3% markup until 2026-03-31; flat 1.5 ct/kWh from 2026-04-01) or SmartEnergy (1.2 ct/kWh flat)
- **Electricity tax**: 1.5 ct/kWh standard, with special reduced rates for 2022–2024 and from 2026-01-01 (0.1 ct/kWh)
- **VAT**: calculated as total ÷ 6

Grid fees vary by Austrian region and year. The gridfees API provides tariff-period-aware rates (SHT/SNT/WHT/WNT = summer/winter × high/low tariff) and covers amendments from 2015–2027. From 2026 the format is `{ AP, SNAP }` (SNAP = Apr–Sep 10:00–16:00); from 2027 (SNE-T-V) there is also `WiNAP` (Oct–Mar nights 23:00–05:00, from `winap_valid_from`), and entries can carry `valid_from`/`valid_to` — regions that leave `netzebene_7_nicht_gemessen` mid-year continue under `netzebene_7_gemessen_bis_10kw`. The `spotprices/gridfees` repo is the upstream source.

### CI/CD

`.github/workflows/deploy.yml`: Scheduled several times a day (minute 17, UTC) + manual dispatch. Runs `node prefetch.js`, commits cached data to `backup/`, and deploys `page/` directory to GitHub Pages (one retry if the deploy step fails).

## Key Conventions

- All timestamps are Unix milliseconds; display uses Luxon with `Europe/Berlin` timezone
- Cached data JSON format: array of `{ start_timestamp, end_timestamp, marketprice }` (marketprice in EUR/MWh)
- The prefetch script fetches up to 20 years of lookback data, using the cache's latest timestamp to avoid re-fetching
- No framework or bundler — frontend JS lives in `page/js/`, loaded as plain script tags
