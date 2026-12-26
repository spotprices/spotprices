// Summary card above the chart: the current price with a rating against today's prices,
// plus average, lowest, highest and the cheapest upcoming window of the selected range.
// Works on priceRows (see app.js); the compared price is row.total.

const CHEAP_WINDOW_HOURS = 3;
const SUMMARY_HOUR_MS = 60 * 60 * 1000;

function formatSummaryDay(timestamp) {
    return new Date(timestamp).toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: '2-digit' });
}

function formatSummaryTime(timestamp) {
    return new Date(timestamp).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
}

function formatSummaryPeriod(start, end) {
    return `${formatSummaryDay(start)} ${formatSummaryTime(start)}–${formatSummaryTime(end)}`;
}

// Average of row.total weighted by the length of each interval
function averagePrice(rows) {
    let sum = 0, duration = 0;
    for (const row of rows) {
        const length = row.end_timestamp - row.start_timestamp;
        sum += row.total * length;
        duration += length;
    }
    return duration > 0 ? sum / duration : NaN;
}

// The gapless run of rows covering at least `hours` with the lowest average price,
// among rows that haven't ended yet. Returns { start, end, average } or null.
function findCheapestWindow(rows, hours, now) {
    const upcoming = rows.filter(row => row.end_timestamp > now && !isNaN(row.total));
    let best = null;
    for (let first = 0; first < upcoming.length; first++) {
        let last = first;
        while (last + 1 < upcoming.length &&
               upcoming[last].end_timestamp - upcoming[first].start_timestamp < hours * SUMMARY_HOUR_MS &&
               upcoming[last + 1].start_timestamp === upcoming[last].end_timestamp) {
            last++;
        }
        if (upcoming[last].end_timestamp - upcoming[first].start_timestamp < hours * SUMMARY_HOUR_MS) continue;
        const average = averagePrice(upcoming.slice(first, last + 1));
        if (!best || average < best.average) {
            best = { start: upcoming[first].start_timestamp, end: upcoming[last].end_timestamp, average };
        }
    }
    return best;
}

// Where the current price sits among today's prices: lowest third, middle or highest third
function rateCurrentPrice(rows, current) {
    const dayStart = new Date(current.start_timestamp);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(dayStart);
    dayEnd.setDate(dayEnd.getDate() + 1);
    const today = rows.filter(row => row.start_timestamp >= dayStart.getTime() && row.start_timestamp < dayEnd.getTime() && !isNaN(row.total));
    if (today.length < 6) return null; // too little of the day in range to judge

    const cheaper = today.filter(row => row.total < current.total).length;
    const position = cheaper / (today.length - 1);
    const level = position <= 1 / 3 ? 'low' : position >= 2 / 3 ? 'high' : 'mid';
    return { level, difference: current.total - averagePrice(today) };
}

function summaryStat(label, value, note) {
    return `<div class="summary-stat">` +
        `<div class="summary-label">${label}</div>` +
        `<div class="summary-stat-value">${value.toFixed(2)} <span class="summary-unit">ct/kWh</span></div>` +
        `<div class="summary-note">${note}</div>` +
        `</div>`;
}

function updateSummaryCard(rows, marketOnly) {
    const card = document.getElementById('summary-card');
    const valid = rows.filter(row => !isNaN(row.total));
    if (valid.length === 0) {
        card.classList.remove('visible');
        return;
    }

    const now = Date.now();
    const current = valid.find(row => row.start_timestamp <= now && now < row.end_timestamp);

    // --- Current price ---
    const nowSection = document.getElementById('summary-now');
    nowSection.hidden = !current;
    if (current) {
        document.getElementById('summary-now-label').textContent = marketOnly ? 'Current Market Price' : 'Current Price';
        document.getElementById('current-price-amount').textContent = current.total.toFixed(2);

        const rating = rateCurrentPrice(valid, current);
        const ratingElement = document.getElementById('summary-rating');
        ratingElement.hidden = !rating;
        if (rating) {
            const names = { low: 'Cheap hour', mid: 'Mid-range hour', high: 'Expensive hour' };
            const direction = rating.difference < 0 ? 'below' : 'above';
            ratingElement.className = `summary-rating ${rating.level}`;
            ratingElement.textContent = `${names[rating.level]} · ${Math.abs(rating.difference).toFixed(2)} ct ${direction} today's average`;
        }

        document.getElementById('current-price-breakdown').innerHTML = marketOnly
            ? `<span>Market price only. Grid fees, taxes and provider costs are available for Austria.</span>`
            : `<span>Market: ${current.market.toFixed(2)}</span>` +
              `<span>Grid: ${current.grid != null ? current.grid.toFixed(2) : '--'}</span>` +
              `<span>Tax & fees: ${current.levies.toFixed(2)}</span>` +
              `<span>Provider: ${current.provider.toFixed(2)}</span>` +
              `<span>VAT: ${current.vat.toFixed(2)}</span>`;
    }

    // --- Selected range ---
    const lowest = valid.reduce((a, b) => (b.total < a.total ? b : a));
    const highest = valid.reduce((a, b) => (b.total > a.total ? b : a));
    const rangeStart = valid[0].start_timestamp;
    const rangeEnd = valid[valid.length - 1].end_timestamp - 1;
    const rangeNote = formatSummaryDay(rangeStart) === formatSummaryDay(rangeEnd)
        ? formatSummaryDay(rangeStart)
        : `${formatSummaryDay(rangeStart)} – ${formatSummaryDay(rangeEnd)}`;

    let stats = '';
    const cheapest = findCheapestWindow(valid, CHEAP_WINDOW_HOURS, now);
    if (cheapest) {
        stats += summaryStat(`Cheapest ${CHEAP_WINDOW_HOURS} h ahead`, cheapest.average, formatSummaryPeriod(cheapest.start, cheapest.end));
    }
    stats += summaryStat('Average', averagePrice(valid), rangeNote);
    stats += summaryStat('Lowest', lowest.total, formatSummaryPeriod(lowest.start_timestamp, lowest.end_timestamp));
    stats += summaryStat('Highest', highest.total, formatSummaryPeriod(highest.start_timestamp, highest.end_timestamp));
    document.getElementById('summary-stats').innerHTML = stats;

    card.classList.add('visible');
}
