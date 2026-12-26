// Number and date formatting for the (German) user interface

const LOCALE = 'de-AT';
const PRICE_FORMAT = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// "19,87"; "–" for missing values
function formatPrice(value) {
    return value == null || isNaN(value) ? '–' : PRICE_FORMAT.format(value);
}

// "12:00"
function formatTime(timestamp) {
    return new Date(timestamp).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit', hour12: false });
}

// "Sa., 26.12."
function formatDay(timestamp) {
    return new Date(timestamp).toLocaleDateString(LOCALE, { weekday: 'short', day: '2-digit', month: '2-digit' });
}

// "Sa., 26.12.2026"
function formatDate(timestamp) {
    return new Date(timestamp).toLocaleDateString(LOCALE, { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
}

// "Dezember 2026"
function formatMonth(timestamp) {
    return new Date(timestamp).toLocaleDateString(LOCALE, { month: 'long', year: 'numeric' });
}

// "Sa., 26.12. 12:00–15:00"
function formatPeriod(start, end) {
    return `${formatDay(start)} ${formatTime(start)}–${formatTime(end)}`;
}
