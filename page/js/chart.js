let chart;

const chartColors = {
    tax:          { bg: 'rgba(148,163,184,0.5)', border: 'rgba(148,163,184,1)' },
    grid:         { bg: 'rgba(249,115,22,0.55)',  border: 'rgba(249,115,22,1)' },
    market:       { bg: 'rgba(59,130,246,0.55)',   border: 'rgba(59,130,246,1)' },
    provider:     { bg: 'rgba(139,92,246,0.5)',    border: 'rgba(139,92,246,1)' },
    electricity:  { bg: 'rgba(234,179,8,0.5)',     border: 'rgba(234,179,8,1)' },
};

// Draws "Now" above the bar of the current interval (options.plugins.nowMarker.index)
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
        ctx.fillText('Now', x, y - 9);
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

function renderChart(data, marketPrices, gridFees, elektrizitatsabgabe, providerFees, totalPrices, tax, marketOnly) {
    const labels = data.map(entry =>
        new Date(entry.start_timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
    );

    // The interval that contains "now" is drawn in solid colours and gets a "Now" label
    const now = Date.now();
    const nowIndex = data.findIndex(entry => entry.start_timestamp <= now && now < entry.end_timestamp);
    const background = color => data.map((entry, index) => (index === nowIndex ? color.border : color.bg));

    const ctx = document.getElementById('price-chart').getContext('2d');

    clearChart();

    chart = new Chart(ctx, {
        type: 'bar',
        plugins: [nowMarkerPlugin],
        data: {
            labels: labels,
            // marketOnly: the other components are unknown, so show just the market price
            datasets: [
                {
                    label: 'Elektrizitätsabgabe (ct/kWh)',
                    data: elektrizitatsabgabe,
                    backgroundColor: background(chartColors.electricity),
                    borderColor: chartColors.electricity.border,
                    borderWidth: 1
                },
                {
                    label: 'Grid Fee (ct/kWh)',
                    data: gridFees,
                    backgroundColor: background(chartColors.grid),
                    borderColor: chartColors.grid.border,
                    borderWidth: 1
                },
                {
                    label: 'Market Price (ct/kWh)',
                    data: marketPrices,
                    backgroundColor: background(chartColors.market),
                    borderColor: chartColors.market.border,
                    borderWidth: 1
                },
                {
                    label: 'Provider Fee (ct/kWh)',
                    data: providerFees,
                    backgroundColor: background(chartColors.provider),
                    borderColor: chartColors.provider.border,
                    borderWidth: 1
                },
                {
                    label: 'Tax',
                    data: tax,
                    backgroundColor: background(chartColors.tax),
                    borderColor: chartColors.tax.border,
                    borderWidth: 1
                }
            ].filter(dataset => !marketOnly || dataset.label.startsWith('Market Price'))
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: {
                duration: 600,
                easing: 'easeOutQuart'
            },
            plugins: {
                nowMarker: { index: nowIndex },
                tooltip: {
                    mode: 'index',
                    callbacks: {
                        title: function (tooltipItems) {
                            const index = tooltipItems[0].dataIndex;
                            const entry = data[index];
                            const d = new Date(entry.start_timestamp);
                            const date = d.toLocaleDateString();
                            const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
                            const endTime = new Date(entry.end_timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
                            return `${date}  ${time} – ${endTime}`;
                        },
                        label: function (tooltipItem) {
                            const index = tooltipItem.dataIndex;
                            const val = parseFloat(tooltipItem.raw);
                            if (isNaN(val)) return null;
                            return `  ${tooltipItem.dataset.label}: ${val.toFixed(2)} ct/kWh`;
                        },
                        afterBody: function (tooltipItems) {
                            const index = tooltipItems[0].dataIndex;
                            const total = totalPrices[index];
                            if (marketOnly || isNaN(total)) return '';
                            return `\n  Total (incl. VAT): ${total.toFixed(2)} ct/kWh`;
                        }
                    }
                },
                zoom: {
                    pan: {
                        enabled: true,
                        mode: 'x',
                        onPanComplete: () => setResetZoomVisible(true)
                    },
                    zoom: {
                        wheel: { enabled: true },
                        drag: { enabled: true },
                        pinch: { enabled: true },
                        mode: 'x',
                        onZoomComplete: () => setResetZoomVisible(true)
                    }
                }
            },
            scales: {
                x: {
                    title: { display: true, text: 'Time' },
                    stacked: true
                },
                y: {
                    title: { display: true, text: 'Price (ct/kWh)' },
                    beginAtZero: true,
                    grace: '8%', // room for the "Now" label above the highest bar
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
