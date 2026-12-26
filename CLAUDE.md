# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Energy Price Navigator — fetches, caches, and visualizes Austrian and German electricity spot market prices from the aWATTar API. Deployed as a static site on GitHub Pages.

## Commands

```bash
npm install          # Install dependencies (node-fetch, luxon)
node prefetch.js     # Fetch latest price data and append it to the year files in page/data/
```

There are no test or lint commands configured. The project has no build step — the frontend is vanilla JS served directly.

## Architecture

### Data Pipeline

`prefetch.js` is the core backend script. It runs several times a day via GitHub Actions (scheduled runs often start hours late, hence the redundancy) and always requests data up to the end of the following day:
1. Reads `page/data/<country>/index.json` to find where the existing data ends
2. Fetches newer hourly market prices from `api.awattar.at` / `api.awattar.de` — skipped if the data already covers tomorrow, or covers today before 13:30 CET (published prices never change)
3. Appends them to the year file(s) they fall into via `yearfiles.js`; the workflow commits `page/data/` and deploys to GitHub Pages

`yearfiles.js` reads/writes the yearly data files (`page/data/austria|germany/<year>.json` plus `index.json`). Closed years are never rewritten.

`availableData.js` is a utility to probe the API for the earliest available data point using binary search.

### Frontend

`page/index.html` is the single-page application, with JS split into `page/js/`:
- `format.js` — number and date formatting for the German UI (`formatPrice`, `formatDay`, …)
- `gridfees.js` — loads grid fee data from the gridfees API, maps dates to amendment years and tariff periods
- `pricing.js` — provider fee calculation, electricity tax with date-dependent rates
- `chart.js` — Chart.js stacked bar chart of `displayRows`; hourly x axis shows times and the date at midnight (`hourTickLabel`), current interval in solid colours with a "Jetzt" label (`nowMarkerPlugin`); drag zooms, Ctrl + wheel zooms, Shift + drag pans, double click resets
- `table.js` — paginated data table (50 rows/page) with all price components, rendered from `displayRows`
- `marketdata.js` — `getMarketData(country, start, end)`: loads only the year files the range touches; if they end before the selected end date, `topUpFromApi` loads the missing tail live from the aWATTar API (no request before 13:30 Vienna time if the data already covers today, since day-ahead prices aren't published earlier; after that throttled to one attempt per 5 minutes while nothing new is available)
- `settings.js` — restores/saves country, region, provider, resolution and date range (URL parameters first, then `localStorage`), quick range presets and day shifting; holds the date input helpers
- `summary.js` — summary card: current price with a rating against today's prices, cheapest upcoming 3 h window, average/lowest/highest of the selected range
- `app.js` — init, fetchData, price assembly (`priceRows`, hourly), aggregation into `displayRows` for chart and table (hourly up to 8 days, daily averages up to 400 days, then monthly; overridable with the resolution select), inline messages instead of alerts

No bundler — plain `<script>` tags loaded in dependency order. Chart.js and chartjs-plugin-zoom via CDN.

### Price Calculation Model

Each hourly price is composed of:
- **Market price**: from API (EUR/MWh, converted to ct/kWh by ÷10)
- **Grid fees**: fetched from `https://spotprices.github.io/gridfees/v1/all.json` (Netzebene 7 nicht gemessen), variable cost only: `arbeitspreis + netzverlustentgelt`
- **Provider fees**: aWATTar (1.5 ct/kWh + 3% markup until 2026-03-31; flat 1.5 ct/kWh from 2026-04-01) or SmartEnergy (1.2 ct/kWh flat)
- **Taxes and levies** ("Abgaben"): Elektrizitätsabgabe 1.5 ct/kWh standard, reduced to 0.1 ct/kWh from 2022-04-01 to 2024-12-31 and from 2026-01-01, plus Ökostromförderbeitrag 0.796 ct/kWh (0.737 + 0.059, the same for all years)
- **VAT**: 20 % on the sum of the above (shown as total ÷ 6)

Grid fees, taxes and provider fees are only modelled for Austria. For Germany the page shows the market price only (`marketOnly` in `app.js`): region and provider selects are disabled, and chart and table have just the market column.

Grid fees vary by Austrian region and year. The gridfees API provides tariff-period-aware rates (SHT/SNT/WHT/WNT = summer/winter × high/low tariff) and covers amendments from 2015–2027. From 2026 the format is `{ AP, SNAP }` (SNAP = Apr–Sep 10:00–16:00); from 2027 (SNE-T-V) there is also `WiNAP` (Oct–Mar nights 23:00–05:00, from `winap_valid_from`), and entries can carry `valid_from`/`valid_to` — regions that leave `netzebene_7_nicht_gemessen` mid-year continue under `netzebene_7_gemessen_bis_10kw`. The `spotprices/gridfees` repo is the upstream source.

### CI/CD

`.github/workflows/deploy.yml`: Scheduled several times a day (minute 17, UTC) + manual dispatch. Runs `node prefetch.js`, commits `page/data/`, and deploys `page/` directory to GitHub Pages (one retry if the deploy step fails).

## Key Conventions

- The user interface is German (`lang="de"`, numbers and dates via `format.js` in `de-AT`); code, comments and option values (`Austria`, `Germany`, `None`) stay English
- Controls call `onSettingChanged()` / `onDateChanged()` (not `fetchData()` directly) so the URL and stored settings stay in sync
- Date inputs are whole local days: parse them with `parseDateInputValue` (`new Date("YYYY-MM-DD")` is UTC midnight and drops the first hour)
- All timestamps are Unix milliseconds. The page displays them in the browser's local time; `prefetch.js` uses Luxon with `Europe/Berlin`, and the 13:30 publication check in `marketdata.js` uses `Europe/Vienna` explicitly
- Year file format: `{ segments: [{ start, step, prices: [...] }] }` — each segment is a gapless run of equally long intervals (prices in EUR/MWh); a gap or a different interval length starts a new segment. An entry belongs to the UTC year of its start. In memory, entries are `{ start_timestamp, end_timestamp, marketprice }`
- The decode logic exists twice (`yearfiles.js` for Node, `page/js/marketdata.js` for the browser) because there is no bundler; keep them in sync
- The prefetch script continues at `end_timestamp` from `index.json`; without existing files it fetches up to 20 years of lookback data
- No framework or bundler — frontend JS lives in `page/js/`, loaded as plain script tags
