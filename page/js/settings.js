// Remembers country, region, provider, resolution and date range, and offers quick date ranges.
// The URL always describes the current view (shareable link); localStorage restores the
// last selection on the next visit when the URL has no parameters.

const SETTINGS_KEY = 'spotprices-settings';
const DEFAULT_RANGE = 'today-tomorrow';

// Quick ranges as day offsets from today: [start, end]
const RANGE_PRESETS = {
    'today': [0, 0],
    'today-tomorrow': [0, 1],
    '7d': [-6, 0],
    '30d': [-29, 0],
};

// Name of the active preset, or null for a custom date range
let currentRange = DEFAULT_RANGE;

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

function isDateInputValue(value) {
    return /^\d{4}-\d{2}-\d{2}$/.test(value || '') && !isNaN(parseDateInputValue(value));
}

function daysFromToday(offset) {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() + offset);
    return date;
}

function applyRangePreset(name) {
    const [startOffset, endOffset] = RANGE_PRESETS[name];
    document.getElementById('start-date').value = toDateInputValue(daysFromToday(startOffset));
    document.getElementById('end-date').value = toDateInputValue(daysFromToday(endOffset));
    currentRange = name;
    updateRangeButtons();
}

function updateRangeButtons() {
    document.querySelectorAll('[data-range]').forEach(button => {
        const active = button.dataset.range === currentRange;
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', active);
    });
}

function setSelectValue(id, value) {
    const select = document.getElementById(id);
    if (value != null && [...select.options].some(option => option.value === value)) select.value = value;
}

function readStoredSettings() {
    try {
        return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {};
    } catch (error) {
        return {}; // storage blocked or content unreadable
    }
}

// Fill the controls from the URL, else from the last visit, else with the defaults
function restoreSettings() {
    const params = new URLSearchParams(location.search);
    const fromUrl = ['country', 'region', 'provider', 'resolution', 'range', 'start', 'end'].some(key => params.has(key));
    const settings = fromUrl ? Object.fromEntries(params) : readStoredSettings();

    setSelectValue('country', settings.country);
    setSelectValue('region', settings.region);
    setSelectValue('provider', settings.provider);
    setSelectValue('resolution', settings.resolution);

    if (isDateInputValue(settings.start) && isDateInputValue(settings.end)) {
        document.getElementById('start-date').value = settings.start;
        document.getElementById('end-date').value = settings.end;
        currentRange = null;
        updateRangeButtons();
    } else {
        applyRangePreset(settings.range in RANGE_PRESETS ? settings.range : DEFAULT_RANGE);
    }
}

function saveSettings() {
    const settings = {
        country: document.getElementById('country').value,
        region: document.getElementById('region').value,
        provider: document.getElementById('provider').value,
        resolution: document.getElementById('resolution').value,
    };

    // A custom date range is part of the link, but is not restored on the next visit: it would be outdated
    try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...settings, range: currentRange || DEFAULT_RANGE }));
    } catch (error) {
        // storage blocked: the settings just aren't remembered
    }

    const params = new URLSearchParams(settings);
    if (currentRange) {
        params.set('range', currentRange);
    } else {
        params.set('start', document.getElementById('start-date').value);
        params.set('end', document.getElementById('end-date').value);
    }
    history.replaceState(null, '', `${location.pathname}?${params}`);
}

// --- Handlers wired up in index.html ---

function onSettingChanged() {
    saveSettings();
    fetchData();
}

function onDateChanged() {
    currentRange = null;
    updateRangeButtons();
    saveSettings();
    fetchData();
}

function selectRange(name) {
    applyRangePreset(name);
    saveSettings();
    fetchData();
}

// Move the whole range by a number of days
function shiftRange(days) {
    for (const id of ['start-date', 'end-date']) {
        const input = document.getElementById(id);
        if (!isDateInputValue(input.value)) return;
        const date = parseDateInputValue(input.value);
        date.setDate(date.getDate() + days);
        input.value = toDateInputValue(date);
    }
    onDateChanged();
}
