let chart;

const chartColors = {
    tax:          { bg: 'rgba(148,163,184,0.5)', border: 'rgba(148,163,184,1)' },
    grid:         { bg: 'rgba(249,115,22,0.55)',  border: 'rgba(249,115,22,1)' },
    market:       { bg: 'rgba(59,130,246,0.55)',   border: 'rgba(59,130,246,1)' },
    provider:     { bg: 'rgba(139,92,246,0.5)',    border: 'rgba(139,92,246,1)' },
    electricity:  { bg: 'rgba(234,179,8,0.5)',     border: 'rgba(234,179,8,1)' },
};

// Stacked from bottom to top; key is the field of a price row (see app.js)
const CHART_SERIES = [
    { key: 'levies', label: 'Abgaben', color: chartColors.electricity },
    { key: 'grid', label: 'Netzentgelt', color: chartColors.grid },
    { key: 'market', label: 'Marktpreis', color: chartColors.market },
    { key: 'provider', label: 'Anbieter', color: chartColors.provider },
    { key: 'vat', label: 'Umsatzsteuer', color: chartColors.tax },
];

const CHART_DAY_MS = 24 * 60 * 60 * 1000;
const TICK_MIN_WIDTH = 46;       // px a time label needs
const DATE_TICK_MIN_WIDTH = 74;  // px a date label needs

// Draws "Jetzt" above the bar of the current interval (options.plugins.nowMarker.index)
const nowMarkerPlugin = {
    id: 'nowMarker',
    afterDatasetsDraw(chart, args, options) {
        const index = options.index;
        if (index == null || index < 0) return;

        // Top edge of the stack: the smallest y of all visible segments of this bar
        let x = null, top = Infinity;
        chart.getSortedVisibleDatasetMetas().forEach(meta => {
            const element = meta.data[index];
            if (!element || isNaN(element.y)) return;
            x = element.x;
            top = Math.min(top, element.y, element.base);
        });
        const area = chart.chartArea;
        if (x === null || x < area.left || x > area.right) return;

        const ctx = chart.ctx;
        const y = Math.max(top, area.top + 16);
        ctx.save();
        ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--text').trim() || '#1a1a2e';
        ctx.font = '600 12px ' + getComputedStyle(document.body).fontFamily;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText('Jetzt', x, y - 9);
        ctx.beginPath();
        ctx.moveTo(x - 4, y - 8);
        ctx.lineTo(x + 4, y - 8);
        ctx.lineTo(x, y - 3);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }
};

function setResetZoomVisible(visible) {
    document.getElementById('reset-zoom').hidden = !visible;
}

function clearChart() {
    if (chart) {
        chart.destroy();
        chart = null;
    }
    setResetZoomVisible(false);
}

// Label of an hourly bar on the x axis, or null to leave the tick out. Shows as many
// times as fit (every 1, 2, 3, 4, 6 or 12 hours), the date at midnight, and from a
// certain density on only dates.
function hourTickLabel(scale, rows, index) {
    const row = rows[index];
    if (!row) return null;

    const visibleBars = scale.max - scale.min + 1;
    const barWidth = (scale.width || scale.chart.width) / visibleBars;
    const date = new Date(row.start_timestamp);
    if (date.getMinutes() !== 0) return null;
    const hour = date.getHours();

    const hourStep = [1, 2, 3, 4, 6, 12].find(step => step * barWidth >= TICK_MIN_WIDTH);
    if (hourStep) {
        if (hour % hourStep !== 0) return null;
        return hour === 0 ? [formatTime(row.start_timestamp), formatDay(row.start_timestamp)] : formatTime(row.start_timestamp);
    }

    // Too dense for times: one date every dayStep days
    if (hour !== 0) return null;
    const dayStep = Math.max(1, Math.ceil(DATE_TICK_MIN_WIDTH / (24 * barWidth)));
    const firstDay = new Date(rows[0].start_timestamp).setHours(0, 0, 0, 0);
    const dayNumber = Math.round((row.start_timestamp - firstDay) / CHART_DAY_MS);
    return dayNumber % dayStep === 0 ? formatDay(row.start_timestamp) : null;
}

function chartTooltipTitle(row, resolution) {
    if (resolution === 'day') return `${formatDate(row.start_timestamp)} (Tagesmittel)`;
    if (resolution === 'month') return `${formatMonth(row.start_timestamp)} (Monatsmittel)`;
    return `${formatDate(row.start_timestamp)}  ${formatTime(row.start_timestamp)} – ${formatTime(row.end_timestamp)}`;
}

// rows: price rows with all components in ct/kWh, one per bar.
// resolution: what a row stands for: 'hour', 'day' or 'month'.
function renderChart(rows, marketOnly, resolution) {
    // The interval that contains "now" is drawn in solid colours; hourly bars also get a label
    const now = Date.now();
    const nowIndex = rows.findIndex(row => row.start_timestamp <= now && now < row.end_timestamp);

    const canvas = document.getElementById('price-chart');
    canvas.ondblclick = resetZoom;

    clearChart();

    const dayLabel = row => new Date(row.start_timestamp).toLocaleDateString(LOCALE, { day: '2-digit', month: '2-digit' });
    const monthLabel = row => new Date(row.start_timestamp).toLocaleDateString(LOCALE, { month: 'short', year: 'numeric' });

    chart = new Chart(canvas.getContext('2d'), {
        type: 'bar',
        plugins: [nowMarkerPlugin],
        data: {
            labels: rows.map(row => (resolution === 'day' ? dayLabel(row) : resolution === 'month' ? monthLabel(row) : formatTime(row.start_timestamp))),
            // marketOnly: the other components are unknown, so show just the market price
            datasets: CHART_SERIES.filter(series => !marketOnly || series.key === 'market').map(series => ({
                label: series.label,
                data: rows.map(row => row[series.key]),
                backgroundColor: rows.map((row, index) => (index === nowIndex ? series.color.border : series.color.bg)),
                borderColor: series.color.border,
                borderWidth: 1
            }))
        },
        options: {
            locale: LOCALE,
            responsive: true,
            maintainAspectRatio: false,
            animation: {
                duration: 600,
                easing: 'easeOutQuart'
            },
            plugins: {
                nowMarker: { index: resolution === 'hour' ? nowIndex : -1 },
                title: {
                    display: resolution !== 'hour',
                    text: resolution === 'day' ? 'Tagesmittel' : 'Monatsmittel'
                },
                tooltip: {
                    mode: 'index',
                    callbacks: {
                        title: tooltipItems => chartTooltipTitle(rows[tooltipItems[0].dataIndex], resolution),
                        label: function (tooltipItem) {
                            const value = parseFloat(tooltipItem.raw);
                            if (isNaN(value)) return null;
                            return `  ${tooltipItem.dataset.label}: ${formatPrice(value)} ct/kWh`;
                        },
                        afterBody: function (tooltipItems) {
                            const total = rows[tooltipItems[0].dataIndex].total;
                            if (marketOnly || isNaN(total)) return '';
                            return `\n  Gesamt (inkl. USt.): ${formatPrice(total)} ct/kWh`;
                        }
                    }
                },
                zoom: {
                    // Dragging selects a range to zoom into. The wheel only zooms with Ctrl held
                    // (that is also what a trackpad pinch sends), so the page still scrolls
                    // over the chart. Shift + drag moves the zoomed range.
                    limits: {
                        x: { minRange: 3 }
                    },
                    pan: {
                        enabled: true,
                        mode: 'x',
                        modifierKey: 'shift',
                        onPanComplete: () => setResetZoomVisible(true)
                    },
                    zoom: {
                        wheel: { enabled: true, modifierKey: 'ctrl' },
                        drag: { enabled: true },
                        pinch: { enabled: true },
                        mode: 'x',
                        onZoomComplete: () => setResetZoomVisible(true)
                    }
                }
            },
            scales: {
                x: {
                    stacked: true,
                    ticks: resolution === 'hour'
                        ? {
                            autoSkip: false,
                            maxRotation: 0,
                            callback: function (value) { return hourTickLabel(this, rows, value); }
                        }
                        : { maxRotation: 0 }
                },
                y: {
                    title: { display: true, text: 'Preis (ct/kWh)' },
                    beginAtZero: true,
                    grace: '8%', // room for the "Jetzt" label above the highest bar
                    stacked: true
                }
            }
        }
    });
}

function resetZoom() {
    if (chart) {
        chart.resetZoom();
    }
    setResetZoomVisible(false);
}
