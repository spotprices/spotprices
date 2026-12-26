const rowsPerPage = 50;
let currentPage = 1;

// Price columns of the data table. Germany (marketOnly) has only the market price.
const TABLE_COLUMNS = [
    { key: 'market', label: 'Markt' },
    { key: 'grid', label: 'Netzentgelt', austriaOnly: true },
    { key: 'levies', label: 'Abgaben', austriaOnly: true },
    { key: 'provider', label: 'Anbieter', austriaOnly: true },
    { key: 'vat', label: 'USt.', austriaOnly: true },
    { key: 'total', label: 'Gesamt', austriaOnly: true, total: true },
];

// Time columns depending on what a row stands for: an hour, a day or a month
const TABLE_TIME_COLUMNS = {
    hour: [
        { label: 'Von', format: row => `${formatDate(row.start_timestamp)} ${formatTime(row.start_timestamp)}` },
        { label: 'Bis', format: row => formatTime(row.end_timestamp) },
    ],
    day: [{ label: 'Tag', format: row => formatDate(row.start_timestamp) }],
    month: [{ label: 'Monat', format: row => formatMonth(row.start_timestamp) }],
};

// Renders the current page of displayRows (prepared in app.js, all values in ct/kWh)
function updateTable() {
    const timeColumns = TABLE_TIME_COLUMNS[displayResolution];
    const columns = TABLE_COLUMNS.filter(column => !(marketOnly && column.austriaOnly));

    document.querySelector("#data-table thead").innerHTML =
        `<tr>` +
        timeColumns.map(column => `<th>${column.label}</th>`).join('') +
        columns.map(column => `<th class="num">${column.label}</th>`).join('') +
        `</tr>`;

    const startIndex = (currentPage - 1) * rowsPerPage;
    const endIndex = Math.min(startIndex + rowsPerPage, displayRows.length);

    document.querySelector("#data-table tbody").innerHTML = displayRows.slice(startIndex, endIndex).map(row =>
        `<tr>` +
        timeColumns.map(column => `<td>${column.format(row)}</td>`).join('') +
        columns.map(column =>
            `<td class="num${column.total ? ' total' : ''}">${formatPrice(row[column.key])}</td>`
        ).join('') +
        `</tr>`
    ).join('');

    const notes = { hour: '', day: 'Tagesmittel, ', month: 'Monatsmittel, ' };
    document.getElementById('table-note').textContent = `${notes[displayResolution]}alle Preise in ct/kWh`;

    const pageCount = Math.max(1, Math.ceil(displayRows.length / rowsPerPage));
    document.getElementById('page-info').textContent = `Seite ${currentPage} von ${pageCount}`;
}

function prevPage() {
    if (currentPage > 1) {
        currentPage--;
        updateTable();
    }
}

function nextPage() {
    if (currentPage * rowsPerPage < displayRows.length) {
        currentPage++;
        updateTable();
    }
}
