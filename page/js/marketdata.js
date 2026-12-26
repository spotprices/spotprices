// Market prices: yearly cache files (data/<country>/<year>.json, written by prefetch.js)
// plus whatever is missing after the end of the cache, loaded live from the aWATTar API.

const API_URLS = { Austria: "https://api.awattar.at", Germany: "https://api.awattar.de" };
const DATA_DIRS = { Austria: "data/austria", Germany: "data/germany" };
const HOUR_MS = 60 * 60 * 1000;
const TOP_UP_RETRY_MS = 5 * 60 * 1000; // after publication time, while the API has nothing new yet

const DAY_AHEAD_PUBLICATION_TIME = "13:30"; // Vienna time
const VIENNA_FORMAT = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Vienna', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});

// Per country, a promise for { index, years: { <year>: Promise<entries> }, live: entries, lastTopUp }
let marketDataState = {};

// Date ("YYYY-MM-DD") and time ("HH:MM") in Vienna for a timestamp, independent of the browser's timezone
function viennaDateTime(timestamp) {
    const parts = Object.fromEntries(VIENNA_FORMAT.formatToParts(timestamp).map(p => [p.type, p.value]));
    return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

async function fetchJson(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Failed to load ${url}: ${response.status} ${response.statusText}`);
    return response.json();
}

// Year file format: { segments: [{ start, step, prices: [...] }] }, each segment a gapless run of intervals
function decodeYearFile(file) {
    const entries = [];
    for (const segment of file.segments) {
        segment.prices.forEach((marketprice, i) => {
            const start = segment.start + i * segment.step;
            entries.push({ start_timestamp: start, end_timestamp: start + segment.step, marketprice });
        });
    }
    return entries;
}

function getCountryState(country) {
    if (!marketDataState[country]) {
        marketDataState[country] = fetchJson(`${DATA_DIRS[country]}/index.json`)
            .catch(error => {
                console.error(`Error loading cached data index for ${country}:`, error);
                return null;
            })
            .then(index => ({ index, years: {}, live: [], lastTopUp: null }));
    }
    return marketDataState[country];
}

// Cached entries of all years (UTC) the range touches. A year that fails to load is left out.
async function loadCachedYears(state, country, startTimestamp, endTimestamp) {
    const firstYear = new Date(startTimestamp).getUTCFullYear();
    const lastYear = new Date(endTimestamp - 1).getUTCFullYear();
    const years = state.index.years.filter(year => year >= firstYear && year <= lastYear);

    const perYear = await Promise.all(years.map(year => {
        if (!state.years[year]) {
            console.log(`Loading cached data ${year} for ${country}...`);
            state.years[year] = fetchJson(`${DATA_DIRS[country]}/${year}.json`).then(decodeYearFile);
        }
        return state.years[year].catch(error => {
            console.error(`Error loading cached data ${year} for ${country}:`, error);
            delete state.years[year];
            return [];
        });
    }));
    return perYear.flat();
}

async function fetchFromApi(country, start, end) {
    const result = await fetchJson(`${API_URLS[country]}/v1/marketdata?start=${start}&end=${end}`);
    return (result.data || [])
        .map(({ unit, ...rest }) => rest)
        .sort((x, y) => x.start_timestamp - y.start_timestamp);
}

// Extend state.live with API data if the cache (plus what was already loaded live) ends before
// endTimestamp. Failures are only logged: the page then shows what the cache has.
async function topUpFromApi(state, country, startTimestamp, endTimestamp) {
    try {
        if (!state.index) {
            // No cache available: work with just the selected range
            console.log(`Fetching API data for ${country}...`);
            state.live = await fetchFromApi(country, startTimestamp, endTimestamp);
            return;
        }

        const knownEnd = () => state.live.length > 0
            ? state.live[state.live.length - 1].end_timestamp
            : state.index.end_timestamp;

        const end = knownEnd();
        // Nothing to do unless at least one full hour is missing
        if (end + HOUR_MS > endTimestamp) return;

        // Tomorrow's prices are published at about 13:30 Vienna time. Before that there is
        // nothing new to get if the data already covers today.
        const now = viennaDateTime(Date.now());
        const lastDay = viennaDateTime(end - 1).date;
        if (now.time < DAY_AHEAD_PUBLICATION_TIME && lastDay >= now.date) return;

        // Don't ask again for a range the API just had nothing new for
        const last = state.lastTopUp;
        if (last && endTimestamp <= last.end && Date.now() - last.at < TOP_UP_RETRY_MS) return;

        // Continue where the data ends so it stays gapless
        console.log(`Fetching missing data for ${country} from API...`);
        const fetched = await fetchFromApi(country, end, endTimestamp);

        // Re-read the end: a parallel request may have extended it in the meantime
        const currentEnd = knownEnd();
        const added = fetched.filter(entry => entry.start_timestamp >= currentEnd);
        state.live = [...state.live, ...added];
        state.lastTopUp = { end: endTimestamp, at: Date.now() };
        console.log(`${added.length} entries added from API for ${country}.`);
    } catch (error) {
        console.error(`Error fetching API data for ${country}:`, error);
    }
}

// All entries { start_timestamp, end_timestamp, marketprice } within [startTimestamp, endTimestamp], sorted
async function getMarketData(country, startTimestamp, endTimestamp) {
    const state = await getCountryState(country);
    const [cached] = await Promise.all([
        state.index ? loadCachedYears(state, country, startTimestamp, endTimestamp) : [],
        topUpFromApi(state, country, startTimestamp, endTimestamp),
    ]);
    return [...cached, ...state.live].filter(entry =>
        entry.start_timestamp >= startTimestamp && entry.end_timestamp <= endTimestamp
    );
}
