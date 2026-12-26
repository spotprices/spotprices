let data = [];
// One object per entry in data with all price components in ct/kWh (see updatePricesWithGridFee)
let priceRows = [];
// Grid fees, taxes and provider costs are only known for Austria; Germany shows the market price only
let marketOnly = false;

// "YYYY-MM-DD" for a date input, in the browser's local time
function toDateInputValue(date) {
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
}

// Local midnight of a "YYYY-MM-DD" date input value (new Date("YYYY-MM-DD") would be UTC midnight)
function parseDateInputValue(value) {
    const [year, month, day] = value.split('-').map(Number);
    return new Date(year, month - 1, day);
}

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

    document.getElementById('start-date').value = toDateInputValue(today);
    document.getElementById('end-date').value = toDateInputValue(tomorrow);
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

    if (!startDate || !endDate) return;

    // Whole local days: from 00:00 of the start date to 24:00 of the end date
    const startTimestamp = parseDateInputValue(startDate).getTime();
    const endOfRange = parseDateInputValue(endDate);
    endOfRange.setDate(endOfRange.getDate() + 1);
    const endTimestamp = endOfRange.getTime();

    marketOnly = country !== "Austria";
    document.getElementById('region').disabled = marketOnly;
    document.getElementById('provider').disabled = marketOnly;

    showLoading();

    const results = await getMarketData(country, startTimestamp, endTimestamp);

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

function updatePricesWithGridFee() {
    const selectElement = document.getElementById('region');
    const selectedOptionText = selectElement.options[selectElement.selectedIndex].text;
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

    updateCurrentPriceCard(data, marketPrices, gridFees, elektrizitatsabgabe, providerFees, totalPrices);
    renderChart(data, marketPrices, gridFees, elektrizitatsabgabe, providerFees, totalPrices, tax, marketOnly);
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
    card.querySelector('.current-price-label').textContent = marketOnly ? 'Current Market Price' : 'Current Price';
    document.getElementById('current-price-breakdown').innerHTML = marketOnly
        ? `<span>Market price only. Grid fees, taxes and provider costs are available for Austria.</span>`
        : `<span>Market: ${market}</span>` +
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
