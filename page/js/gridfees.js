let gridFeesData = null;

async function loadGridFees() {
    try {
        const response = await fetch('https://spotprices.github.io/gridfees/v1/all.json');
        if (!response.ok) throw new Error(`Failed to load grid fees: ${response.statusText}`);
        gridFeesData = await response.json();
        console.log('Grid fees loaded from API.');
    } catch (error) {
        console.error('Error loading grid fees:', error);
    }
}

// Map a date to the correct amendment key
function getAmendmentKey(date) {
    const d = new Date(date);
    const year = d.getFullYear();
    const month = d.getMonth() + 1;
    if (!gridFeesData) return null;
    const keys = Object.keys(gridFeesData.amendments);
    // Special case: 2023 has two amendments (2023_1 for Jan-Feb, 2023_2 for Mar-Dec)
    if (year === 2023) {
        return month <= 2 && keys.includes('2023_1') ? '2023_1' : (keys.includes('2023_2') ? '2023_2' : null);
    }
    const yearStr = String(year);
    if (keys.includes(yearStr)) return yearStr;
    // Fallback: use the latest available amendment
    const numericKeys = keys.map(k => parseInt(k)).filter(n => !isNaN(n)).sort((a, b) => b - a);
    if (numericKeys.length > 0 && year > numericKeys[0]) return String(numericKeys[0]);
    return null;
}

// Determine tariff period from a timestamp: SHT, SNT, WHT, WNT
// Summer (Apr-Sep): SHT = 06:00-10:00 and 16:00-22:00; SNT = 10:00-16:00 and 22:00-06:00 (midday valley)
// Winter (Oct-Mar): WHT = 06:00-22:00; WNT = 22:00-06:00
function getTariffPeriod(date) {
    const d = new Date(date);
    const month = d.getMonth() + 1;
    const hour = d.getHours();
    const isSummer = month >= 4 && month <= 9;
    if (isSummer) {
        const isHighTariff = (hour >= 6 && hour < 10);
        return isHighTariff ? 'SHT' : 'SNT';
    }
    const isHighTariff = hour >= 6 && hour < 22;
    return isHighTariff ? 'WHT' : 'WNT';
}

// Local calendar date as YYYY-MM-DD, comparable with valid_from / valid_to / winap_valid_from
function toDateString(d) {
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${month}-${day}`;
}

// SNAP (Sommer-Nieder-Arbeitspreis): Apr 1 - Sep 30, 10:00-16:00
function isSNAPTime(d) {
    const month = d.getMonth() + 1;
    const hour = d.getHours();
    return month >= 4 && month <= 9 && hour >= 10 && hour < 16;
}

// WiNAP (Winter-Nieder-Arbeitspreis): nights of Oct 1 - Mar 30, 23:00-05:00 of the following day
function isWiNAPTime(d, winapValidFrom) {
    if (winapValidFrom && toDateString(d) < winapValidFrom) return false;
    const month = d.getMonth() + 1;
    const day = d.getDate();
    const hour = d.getHours();
    if (hour >= 23) {
        // Evening part: Oct 1 - Mar 30
        return month >= 10 || month <= 2 || (month === 3 && day <= 30);
    }
    if (hour < 5) {
        // Morning part belongs to the previous night: Oct 2 - Mar 31
        return month >= 11 || month <= 3 || (month === 10 && day >= 2);
    }
    return false;
}

// Resolve a rate value that may be a number, seasonal object (SHT/SNT/WHT/WNT), or simple object (AP/SNAP/WiNAP)
function resolveRate(rate, date, winapValidFrom) {
    if (typeof rate === 'number') return rate;
    if (typeof rate !== 'object' || rate === null) return null;
    // Simple format (2026+): AP with optional SNAP, and optional WiNAP (from Oct 2027)
    if ('AP' in rate) {
        const d = new Date(date);
        if (rate.SNAP != null && isSNAPTime(d)) return rate.SNAP;
        if (rate.WiNAP != null && isWiNAPTime(d, winapValidFrom)) return rate.WiNAP;
        return rate.AP;
    }
    // Seasonal format (2015-2025)
    const tariff = getTariffPeriod(date);
    return rate[tariff] ?? rate.SHT;
}

// Network level lists to search, in order. From 2027 (SNE-T-V) some regions leave
// "nicht gemessen" during the year (valid_to) and continue under "gemessen bis 10 kW" (valid_from).
// "bis 10 kW" and "über 10 kW" share the same Arbeitspreis, so the choice doesn't affect the variable cost.
const GRID_FEE_LEVELS = ['netzebene_7_nicht_gemessen', 'netzebene_7_gemessen_bis_10kw'];

function findGridFeeEntry(amendment, region, date) {
    const dateStr = toDateString(new Date(date));
    for (const level of GRID_FEE_LEVELS) {
        const entry = (amendment[level] || []).find(e =>
            e.region === region &&
            (!e.valid_from || dateStr >= e.valid_from) &&
            (!e.valid_to || dateStr <= e.valid_to));
        if (entry) return entry;
    }
    return null;
}

function getGridFee(region, date) {
    if (!gridFeesData) return null;
    const key = getAmendmentKey(date);
    if (!key) return null;
    const amendment = gridFeesData.amendments[key];
    if (!amendment) return null;

    const entry = findGridFeeEntry(amendment, region, date);
    if (!entry) return null;

    const arbeitspreis = entry.netznutzungsentgelt.arbeitspreis_cent_per_kwh;
    const netzverlust = entry.netzverlustentgelt_cent_per_kwh;

    // arbeitspreis/netzverlust can be:
    // - a flat number
    // - seasonal format (2015-2025): { SHT, SNT, WHT, WNT }
    // - simple format (2026+): { AP, SNAP, WiNAP } with SNAP = Apr-Sep 10:00-16:00
    //   and WiNAP = Oct-Mar nights 23:00-05:00 (from amendment.winap_valid_from)
    const arb = resolveRate(arbeitspreis, date, amendment.winap_valid_from);
    const net = resolveRate(netzverlust, date, amendment.winap_valid_from);

    // Variable cost only (arbeitspreis + netzverlustentgelt), excluding fixed leistungspreis
    return arb + net;
}
