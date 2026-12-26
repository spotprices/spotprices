// Reads and writes the yearly market data files under page/data/<country>/.
//
// <year>.json  { "segments": [ { "start": <ms>, "step": <ms>, "prices": [<EUR/MWh>, ...] } ] }
//              A segment is a gapless run of equally long intervals. Hourly data without
//              gaps is a single segment; a gap or a different interval length starts a new one.
// index.json   { "years": [...], "start_timestamp": <ms>, "end_timestamp": <ms> }
//
// An entry belongs to the UTC year of its start_timestamp.
import fs from 'fs';
import path from 'path';

export function yearOf(timestamp) {
    return new Date(timestamp).getUTCFullYear();
}

// entries: [{ start_timestamp, end_timestamp, marketprice }], sorted by start_timestamp
export function encodeYear(entries) {
    const segments = [];
    let segment = null;
    let expectedStart = null;
    for (const entry of entries) {
        const step = entry.end_timestamp - entry.start_timestamp;
        if (!segment || entry.start_timestamp !== expectedStart || step !== segment.step) {
            segment = { start: entry.start_timestamp, step, prices: [] };
            segments.push(segment);
        }
        segment.prices.push(entry.marketprice);
        expectedStart = entry.end_timestamp;
    }
    return { segments };
}

export function decodeYear(file) {
    const entries = [];
    for (const segment of file.segments) {
        segment.prices.forEach((marketprice, i) => {
            const start = segment.start + i * segment.step;
            entries.push({ start_timestamp: start, end_timestamp: start + segment.step, marketprice });
        });
    }
    return entries;
}

export function readIndex(dir) {
    const file = path.join(dir, 'index.json');
    if (!fs.existsSync(file)) return null;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function readYear(dir, year) {
    const file = path.join(dir, `${year}.json`);
    if (!fs.existsSync(file)) return [];
    return decodeYear(JSON.parse(fs.readFileSync(file, 'utf8')));
}

// Sort by start and drop duplicates (the first entry for a start_timestamp wins)
export function normalize(entries) {
    const byStart = new Map();
    for (const { start_timestamp, end_timestamp, marketprice } of entries) {
        if (!byStart.has(start_timestamp)) byStart.set(start_timestamp, { start_timestamp, end_timestamp, marketprice });
    }
    return [...byStart.values()].sort((a, b) => a.start_timestamp - b.start_timestamp);
}

// Add entries to the year files in dir. Only the files of the years the entries fall into
// are rewritten; existing entries of those years are kept. Returns the updated index.
export function appendEntries(dir, newEntries) {
    fs.mkdirSync(dir, { recursive: true });
    const index = readIndex(dir) || { years: [], start_timestamp: null, end_timestamp: null };

    const byYear = new Map();
    for (const entry of newEntries) {
        const year = yearOf(entry.start_timestamp);
        if (!byYear.has(year)) byYear.set(year, []);
        byYear.get(year).push(entry);
    }

    for (const [year, entries] of byYear) {
        const merged = normalize([...readYear(dir, year), ...entries]);
        fs.writeFileSync(path.join(dir, `${year}.json`), JSON.stringify(encodeYear(merged)));
        if (!index.years.includes(year)) index.years.push(year);
    }

    index.years.sort((a, b) => a - b);
    if (index.years.length > 0) {
        const first = readYear(dir, index.years[0]);
        const last = readYear(dir, index.years[index.years.length - 1]);
        index.start_timestamp = first[0].start_timestamp;
        index.end_timestamp = last[last.length - 1].end_timestamp;
    }
    fs.writeFileSync(path.join(dir, 'index.json'), JSON.stringify(index));
    return index;
}
