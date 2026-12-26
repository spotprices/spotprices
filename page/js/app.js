let cachedData = {};
let data = [];

function showLoading() {
    document.getElementById('loading-overlay').classList.add('active');
}

function hideLoading() {
    document.getElementById('loading-overlay').classList.remove('active');
}

window.onload = async () => {
    const today = new Date();
    const tomorrow = new Date();
    tomorrow.setDate(today.getDate() + 1);

    document.getElementById('start-date').value = today.toISOString().split('T')[0];
    document.getElementById('end-date').value = tomorrow.toISOString().split('T')[0];
    adjustChartHeight();
    showLoading();
    await loadGridFees();
    fetchData();
};

function adjustChartHeight() {
    const viewportHeight = window.innerHeight;
    const headerHeight = document.querySelector("h1").offsetHeight;
    const controlsHeight = document.querySelector(".controls").offsetHeight + 40;
    const availableHeight = viewportHeight - headerHeight - controlsHeight - 160;
    document.getElementById('chart-container').style.height = `${Math.max(300, availableHeight)}px`;
}

async function fetchData() {
    const startDate = document.getElementById('start-date').value;
    const endDate = document.getElementById('end-date').value;
    const country = document.getElementById('country').value;

    const startTimestamp = new Date(startDate).getTime();
    const endTimestamp = new Date(new Date(endDate).setHours(23, 59, 59, 999)).getTime() + 1000;

    showLoading();

    if (!cachedData[country]) {
        console.log(`Loading cached data for ${country}...`);
        try {
            const cachedFile = country === "Austria" ? "cached-data-austria.json" : "cached-data-germany.json";
            const response = await fetch(cachedFile);
            if (response.ok) {
                cachedData[country] = (await response.json()).map(({ unit, ...rest }) => rest);
                cacheFileLoaded[country] = cachedData[country].length > 0;
                console.log(`Cached data for ${country} loaded.`);
            } else {
                cachedData[country] = [];
                console.warn(`No cached data found for ${country}.`);
            }
        } catch (error) {
            console.error(`Error loading cached data for ${country}:`, error);
            cachedData[country] = [];
        }
    }

    // The cache is only refreshed a few times a day, so load whatever is missing
    // (typically the day-ahead prices for tomorrow) straight from the aWATTar API.
    await topUpFromApi(country, startTimestamp, endTimestamp);

    const results = cachedData[country].filter(entry =>
        entry.start_timestamp >= startTimestamp && entry.end_timestamp <= endTimestamp
    );

    hideLoading();

    if (results.length === 0) {
        alert("No data available for the selected date range.");
        return;
    }

    data = results;
    currentPage = 1;
    updatePricesWithGridFee();
    updateTable();
    applyFadeIn();
}

const API_URLS = { Austria: "https://api.awattar.at", Germany: "https://api.awattar.de" };
const HOUR_MS = 60 * 60 * 1000;
const TOP_UP_RETRY_MS = 5 * 60 * 1000; // after publication time, while the API has nothing new yet
let cacheFileLoaded = {};
let lastTopUp = {};

const DAY_AHEAD_PUBLICATION_TIME = "13:30"; // Vienna time
const VIENNA_FORMAT = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Vienna', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});

// Date ("YYYY-MM-DD") and time ("HH:MM") in Vienna for a timestamp, independent of the browser's timezone
function viennaDateTime(timestamp) {
    const parts = Object.fromEntries(VIENNA_FORMAT.formatToParts(timestamp).map(p => [p.type, p.value]));
    return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

async function fetchMarketData(country, start, end) {
    const response = await fetch(`${API_URLS[country]}/v1/marketdata?start=${start}&end=${end}`);
    if (!response.ok) throw new Error(`Failed to fetch data: ${response.statusText}`);
    const result = await response.json();
    return (result.data || [])
        .map(({ unit, ...rest }) => rest)
        .sort((x, y) => x.start_timestamp - y.start_timestamp);
}

// Extend cachedData[country] with live API data if it ends before endTimestamp.
// Failures are only logged: the page then shows what the cache has.
async function topUpFromApi(country, startTimestamp, endTimestamp) {
    try {
        if (!cacheFileLoaded[country]) {
            // No cache file available: work with just the selected range
            console.log(`Fetching API data for ${country}...`);
            cachedData[country] = await fetchMarketData(country, startTimestamp, endTimestamp);
            return;
        }

        const cache = cachedData[country];
        const cacheEnd = cache[cache.length - 1].end_timestamp;
        // Nothing to do unless at least one full hour is missing
        if (cacheEnd + HOUR_MS > endTimestamp) return;

        // Tomorrow's prices are published at about 13:30 Vienna time. Before that there is
        // nothing new to get if the cache already covers today.
        const now = viennaDateTime(Date.now());
        const cacheLastDay = viennaDateTime(cache[cache.length - 1].start_timestamp).date;
        if (now.time < DAY_AHEAD_PUBLICATION_TIME && cacheLastDay >= now.date) return;

        // Don't ask again for a range the API just had nothing new for
        const last = lastTopUp[country];
        if (last && endTimestamp <= last.end && Date.now() - last.at < TOP_UP_RETRY_MS) return;

        // Continue where the cache ends so it stays gapless
        console.log(`Fetching missing data for ${country} from API...`);
        const fetched = await fetchMarketData(country, cacheEnd, endTimestamp);

        // Re-read the cache end: a parallel request may have extended it in the meantime
        const current = cachedData[country];
        const currentEnd = current[current.length - 1].end_timestamp;
        const added = fetched.filter(entry => entry.start_timestamp >= currentEnd);
        cachedData[country] = [...current, ...added];
        lastTopUp[country] = { end: endTimestamp, at: Date.now() };
        console.log(`${added.length} entries added from API for ${country}.`);
    } catch (error) {
        console.error(`Error fetching API data for ${country}:`, error);
    }
}

function updatePricesWithGridFee() {
    const selectElement = document.getElementById('region');
    const selectedOptionText = selectElement.options[selectElement.selectedIndex].text;
    const provider = document.getElementById('provider').value;

    const marketPrices = data.map(entry => (entry.marketprice * 0.1).toFixed(2));
    const gridFees = data.map(entry => getGridFee(selectedOptionText, entry.start_timestamp));
    const elektrizitatsabgabe = data.map(entry => getElektrizitaetsabgabe(entry.start_timestamp).toFixed(2));
    const timestamps = data.map(entry => entry.start_timestamp);
    const providerFees = calculateProviderFees(marketPrices, provider, timestamps);

    const totalPrices = marketPrices.map((marketPrice, index) =>
        (parseFloat(marketPrice) + gridFees[index] + parseFloat(elektrizitatsabgabe[index]) + parseFloat(providerFees[index])) * 1.2
    );
    const tax = totalPrices.map(totalPrice => totalPrice / 6.0);

    updateCurrentPriceCard(data, marketPrices, gridFees, elektrizitatsabgabe, providerFees, totalPrices);
    renderChart(data, marketPrices, gridFees, elektrizitatsabgabe, providerFees, totalPrices, tax);
}

function updateCurrentPriceCard(data, marketPrices, gridFees, elektrizitatsabgabe, providerFees, totalPrices) {
    const card = document.getElementById('current-price-card');
    const now = new Date();
    const currentHour = now.getHours();
    const currentDay = now.getDate();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    const index = data.findIndex(entry => {
        const d = new Date(entry.start_timestamp);
        return d.getHours() === currentHour && d.getDate() === currentDay &&
               d.getMonth() === currentMonth && d.getFullYear() === currentYear;
    });

    if (index === -1 || isNaN(totalPrices[index])) {
        card.classList.remove('visible');
        return;
    }

    const total = totalPrices[index].toFixed(2);
    const market = parseFloat(marketPrices[index]).toFixed(2);
    const grid = gridFees[index] != null ? gridFees[index].toFixed(2) : '--';
    const elekAbg = parseFloat(elektrizitatsabgabe[index]).toFixed(2);
    const prov = parseFloat(providerFees[index]).toFixed(2);

    document.getElementById('current-price-amount').textContent = total;
    document.getElementById('current-price-breakdown').innerHTML =
        `<span>Market: ${market}</span>` +
        `<span>Grid: ${grid}</span>` +
        `<span>Tax & fees: ${elekAbg}</span>` +
        `<span>Provider: ${prov}</span>`;

    card.classList.add('visible');
}

function applyFadeIn() {
    const elements = [
        document.getElementById('chart-container'),
        document.getElementById('data-table')
    ];
    elements.forEach(el => {
        el.classList.remove('fade-in');
        void el.offsetWidth; // force reflow
        el.classList.add('fade-in');
    });
}

window.addEventListener('resize', adjustChartHeight);
