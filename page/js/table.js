const rowsPerPage = 50;
let currentPage = 1;

// Columns of the data table. Germany (marketOnly) has only the market price.
const TABLE_COLUMNS = [
    { key: 'market', label: 'Market' },
    { key: 'grid', label: 'Grid Fee', austriaOnly: true },
    { key: 'levies', label: 'Tax & Fees', austriaOnly: true },
    { key: 'provider', label: 'Provider', austriaOnly: true },
    { key: 'vat', label: 'VAT', austriaOnly: true },
    { key: 'total', label: 'Total', austriaOnly: true, total: true },
];

function formatTableTime(timestamp) {
    return new Date(timestamp).toLocaleString('en-GB', {
        day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false
    });
}

function formatTablePrice(value) {
    return value == null || isNaN(value) ? '–' : value.toFixed(2);
}

// Renders the current page of priceRows (prepared in app.js, all values in ct/kWh)
function updateTable() {
    const columns = TABLE_COLUMNS.filter(column => !(marketOnly && column.austriaOnly));

    document.querySelector("#data-table thead").innerHTML =
        `<tr><th>Start Time</th><th>End Time</th>` +
        columns.map(column => `<th class="num">${column.label} (ct/kWh)</th>`).join('') +
        `</tr>`;

    const startIndex = (currentPage - 1) * rowsPerPage;
    const endIndex = Math.min(startIndex + rowsPerPage, priceRows.length);

    document.querySelector("#data-table tbody").innerHTML = priceRows.slice(startIndex, endIndex).map(row =>
        `<tr><td>${formatTableTime(row.start_timestamp)}</td><td>${formatTableTime(row.end_timestamp)}</td>` +
        columns.map(column =>
            `<td class="num${column.total ? ' total' : ''}">${formatTablePrice(row[column.key])}</td>`
        ).join('') +
        `</tr>`
    ).join('');

    const pageCount = Math.max(1, Math.ceil(priceRows.length / rowsPerPage));
    document.getElementById('page-info').textContent = `Page ${currentPage} of ${pageCount}`;
}

function prevPage() {
    if (currentPage > 1) {
        currentPage--;
        updateTable();
    }
}

function nextPage() {
    if (currentPage * rowsPerPage < priceRows.length) {
        currentPage++;
        updateTable();
    }
}
