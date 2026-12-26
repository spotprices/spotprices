// Summary card above the chart: the current price with a rating against today's prices,
// plus average, lowest, highest and the cheapest upcoming window of the selected range.
// Works on the hourly priceRows (see app.js); the compared price is row.total.

const CHEAP_WINDOW_HOURS = 3;
const SUMMARY_HOUR_MS = 60 * 60 * 1000;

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
        `<div class="summary-stat-value">${formatPrice(value)} <span class="summary-unit">ct/kWh</span></div>` +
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
        document.getElementById('summary-now-label').textContent = marketOnly ? 'Aktueller Marktpreis' : 'Aktueller Preis';
        document.getElementById('current-price-amount').textContent = formatPrice(current.total);

        const rating = rateCurrentPrice(valid, current);
        const ratingElement = document.getElementById('summary-rating');
        ratingElement.hidden = !rating;
        if (rating) {
            const names = { low: 'Günstige Stunde', mid: 'Mittlere Stunde', high: 'Teure Stunde' };
            const direction = rating.difference < 0 ? 'unter' : 'über';
            ratingElement.className = `summary-rating ${rating.level}`;
            ratingElement.textContent = `${names[rating.level]} · ${formatPrice(Math.abs(rating.difference))} ct ${direction} dem heutigen Durchschnitt`;
        }

        document.getElementById('current-price-breakdown').innerHTML = marketOnly
            ? `<span>Nur Marktpreis. Netzentgelte, Abgaben und Anbieterkosten gibt es nur für Österreich.</span>`
            : `<span>Markt: ${formatPrice(current.market)}</span>` +
              `<span>Netz: ${formatPrice(current.grid)}</span>` +
              `<span>Abgaben: ${formatPrice(current.levies)}</span>` +
              `<span>Anbieter: ${formatPrice(current.provider)}</span>` +
              `<span>USt.: ${formatPrice(current.vat)}</span>`;
    }

    // --- Selected range ---
    const lowest = valid.reduce((a, b) => (b.total < a.total ? b : a));
    const highest = valid.reduce((a, b) => (b.total > a.total ? b : a));
    const rangeStart = valid[0].start_timestamp;
    const rangeEnd = valid[valid.length - 1].end_timestamp - 1;
    // Dates need the year as soon as the range touches more than one
    const withYear = new Date(rangeStart).getFullYear() !== new Date(rangeEnd).getFullYear();
    const day = withYear ? formatDate : formatDay;
    const period = row => `${day(row.start_timestamp)} ${formatTime(row.start_timestamp)}–${formatTime(row.end_timestamp)}`;
    const rangeNote = day(rangeStart) === day(rangeEnd) ? day(rangeStart) : `${day(rangeStart)} – ${day(rangeEnd)}`;

    let stats = '';
    const cheapest = findCheapestWindow(valid, CHEAP_WINDOW_HOURS, now);
    if (cheapest) {
        stats += summaryStat(`Günstigste ${CHEAP_WINDOW_HOURS} h voraus`, cheapest.average, formatPeriod(cheapest.start, cheapest.end));
    }
    stats += summaryStat('Durchschnitt', averagePrice(valid), rangeNote);
    stats += summaryStat('Minimum', lowest.total, period(lowest));
    stats += summaryStat('Maximum', highest.total, period(highest));
    document.getElementById('summary-stats').innerHTML = stats;

    card.classList.add('visible');
}
