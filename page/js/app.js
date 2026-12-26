let data = [];
// One object per entry in data with all price components in ct/kWh (see updatePricesWithGridFee)
let priceRows = [];
// What chart and table show: priceRows as they are, or averaged per day or month for long ranges
let displayRows = [];
let displayResolution = 'hour';
// Grid fees, taxes and provider costs are only known for Austria; Germany shows the market price only
let marketOnly = false;
// Counts fetchData calls so that a slow, outdated request can't overwrite a newer one
let fetchCounter = 0;

function showLoading() {
    document.getElementById('loading-overlay').classList.add('active');
}

function hideLoading() {
    document.getElementById('loading-overlay').classList.remove('active');
}

window.onload = async () => {
    restoreSettings();
    saveSettings();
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

// Show a note in place of the chart and hide everything that needs data
function showMessage(text) {
    data = [];
    priceRows = [];
    displayRows = [];
    clearChart();
    document.getElementById('summary-card').classList.remove('visible');
    document.getElementById('table-section').hidden = true;
    const message = document.getElementById('chart-message');
    message.textContent = text;
    message.hidden = false;
}

function hideMessage() {
    document.getElementById('chart-message').hidden = true;
    document.getElementById('table-section').hidden = false;
}

async function fetchData() {
    const startDate = document.getElementById('start-date').value;
    const endDate = document.getElementById('end-date').value;
    const country = document.getElementById('country').value;
    const requestId = ++fetchCounter;

    marketOnly = country !== "Austria";
    document.getElementById('region').disabled = marketOnly;
    document.getElementById('provider').disabled = marketOnly;

    if (!isDateInputValue(startDate) || !isDateInputValue(endDate)) {
        hideLoading();
        showMessage("Bitte ein Start- und ein Enddatum wählen.");
        return;
    }

    // Whole local days: from 00:00 of the start date to 24:00 of the end date
    const startTimestamp = parseDateInputValue(startDate).getTime();
    const endOfRange = parseDateInputValue(endDate);
    endOfRange.setDate(endOfRange.getDate() + 1);
    const endTimestamp = endOfRange.getTime();

    if (startTimestamp >= endTimestamp) {
        hideLoading();
        showMessage("Das Startdatum liegt nach dem Enddatum.");
        return;
    }

    showLoading();

    const results = await getMarketData(country, startTimestamp, endTimestamp);
    if (requestId !== fetchCounter) return; // a newer request is on its way

    hideLoading();

    if (results.length === 0) {
        showMessage("Für den gewählten Zeitraum gibt es keine Daten.");
        return;
    }

    hideMessage();
    data = results;
    currentPage = 1;
    updatePricesWithGridFee();
    updateTable();
    applyFadeIn();
}

function updatePricesWithGridFee() {
    const selectElement = document.getElementById('region');
    const selectedOptionText = selectElement.value;
    const provider = document.getElementById('provider').value;

    const marketPrices = data.map(entry => (entry.marketprice * 0.1).toFixed(2));
    const timestamps = data.map(entry => entry.start_timestamp);

    let gridFees, elektrizitatsabgabe, providerFees, totalPrices, tax;
    if (marketOnly) {
        gridFees = data.map(() => null);
        elektrizitatsabgabe = data.map(() => (0).toFixed(2));
        providerFees = data.map(() => (0).toFixed(2));
        totalPrices = marketPrices.map(marketPrice => parseFloat(marketPrice));
        tax = data.map(() => 0);
    } else {
        gridFees = data.map(entry => getGridFee(selectedOptionText, entry.start_timestamp));
        elektrizitatsabgabe = data.map(entry => getElektrizitaetsabgabe(entry.start_timestamp).toFixed(2));
        providerFees = calculateProviderFees(marketPrices, provider, timestamps);
        totalPrices = marketPrices.map((marketPrice, index) =>
            (parseFloat(marketPrice) + gridFees[index] + parseFloat(elektrizitatsabgabe[index]) + parseFloat(providerFees[index])) * 1.2
        );
        tax = totalPrices.map(totalPrice => totalPrice / 6.0);
    }

    priceRows = data.map((entry, index) => ({
        start_timestamp: entry.start_timestamp,
        end_timestamp: entry.end_timestamp,
        market: parseFloat(marketPrices[index]),
        grid: gridFees[index],
        levies: parseFloat(elektrizitatsabgabe[index]),
        provider: parseFloat(providerFees[index]),
        vat: tax[index],
        total: totalPrices[index],
    }));

    displayResolution = chooseResolution(priceRows);
    displayRows = aggregateRows(priceRows, displayResolution);

    updateSummaryCard(priceRows, marketOnly);
    renderChart(displayRows, marketOnly, displayResolution);
}

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_HOURLY_DAYS = 8;   // longer ranges show daily averages
const MAX_DAILY_DAYS = 400;  // even longer ranges show monthly averages

// 'hour', 'day' or 'month': the selected resolution, or one that keeps the chart readable
function chooseResolution(rows) {
    const selected = document.getElementById('resolution').value;
    if (selected !== 'auto') return selected;
    const days = (rows[rows.length - 1].end_timestamp - rows[0].start_timestamp) / DAY_MS;
    return days <= MAX_HOURLY_DAYS ? 'hour' : days <= MAX_DAILY_DAYS ? 'day' : 'month';
}

// Average the rows per local day or month, each component weighted by the length of its interval
function aggregateRows(rows, resolution) {
    if (resolution === 'hour') return rows;

    const groups = new Map();
    for (const row of rows) {
        const date = new Date(row.start_timestamp);
        const key = resolution === 'day'
            ? `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
            : `${date.getFullYear()}-${date.getMonth()}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(row);
    }

    return [...groups.values()].map(group => {
        const average = field => {
            let sum = 0, duration = 0;
            for (const row of group) {
                if (row[field] == null || isNaN(row[field])) continue;
                const length = row.end_timestamp - row.start_timestamp;
                sum += row[field] * length;
                duration += length;
            }
            return duration > 0 ? sum / duration : null;
        };
        return {
            start_timestamp: group[0].start_timestamp,
            end_timestamp: group[group.length - 1].end_timestamp,
            market: average('market'),
            grid: average('grid'),
            levies: average('levies'),
            provider: average('provider'),
            vat: average('vat'),
            total: average('total'),
        };
    });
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
