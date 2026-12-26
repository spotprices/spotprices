import fetch from 'node-fetch';
import path from 'path';
import {DateTime} from 'luxon';
import {appendEntries, readIndex} from './yearfiles.js';

// Define CET timezone
const CET = 'Europe/Berlin';

// The yearly data files live in the repository and are deployed with the page
const dataDir = path.resolve('page', 'data');

// Always ask up to the end of the following day. The day-ahead prices appear in the early
// afternoon; before that the API simply returns what it has, so the run time doesn't matter.
const nowCET = DateTime.now().setZone(CET);
let endDateCET = nowCET.plus({ days: 1 }).endOf('day');

// Add 2 minutes to the end timestamp to adjust for "24:00"
endDateCET = endDateCET.plus({ minutes: 2 });

// Day-ahead prices for tomorrow are published at about 13:30 CET
const DAY_AHEAD_PUBLICATION = { hour: 13, minute: 30 };
const dayAheadPublished = nowCET >= nowCET.set({ ...DAY_AHEAD_PUBLICATION, second: 0, millisecond: 0 });
const startOfTomorrow = nowCET.plus({ days: 1 }).startOf('day');
const startOfDayAfterTomorrow = nowCET.plus({ days: 2 }).startOf('day');

// Without any existing data, start 20 years before today in CET
const startDateCET = nowCET.minus({ years: 20 }).startOf('day');

const API_URL_COMMON="https://api.awattar.";

const COUNTRIES = [
    { name: "Austria", api: `${API_URL_COMMON}at` },
    { name: "Germany", api: `${API_URL_COMMON}de`},
];

console.log(`Execution at ${nowCET} CET and ${DateTime.now()} UTC`);

async function fetchAndSaveDataForCountry(country) {
    const countryDir = path.join(dataDir, country.name.toLowerCase());
    const index = readIndex(countryDir);
    if (!index) console.warn(`No existing data available for ${country.name}. Fetching all data.`);
    const newStartTimestamp = index?.end_timestamp ?? startDateCET.toMillis();

    // Published prices never change, so there is nothing to ask the API for if the data
    // already reaches the end of tomorrow, or the end of today while tomorrow isn't published yet.
    const dataEnd = DateTime.fromMillis(newStartTimestamp, { zone: CET });
    if (dataEnd >= startOfDayAfterTomorrow) {
        console.log(`Data for ${country.name} already covers tomorrow. Skipping API fetch.`);
        return;
    }
    if (!dayAheadPublished && dataEnd >= startOfTomorrow) {
        console.log(`Data for ${country.name} covers today and tomorrow's prices aren't published before ${DAY_AHEAD_PUBLICATION.hour}:${DAY_AHEAD_PUBLICATION.minute} CET. Skipping API fetch.`);
        return;
    }

    const url = `${country.api}/v1/marketdata?start=${newStartTimestamp}&end=${endDateCET.toMillis()}`;
    console.log(`Fetching missing data for ${country.name} from ${DateTime.fromMillis(newStartTimestamp, { zone: CET }).toISO()} to ${endDateCET.toISO()}...`);

    try {
        const response = await fetch(url);
        console.log("fetched data from", url);
        if (!response.ok) throw new Error(`Failed to fetch data for ${country.name}: ${response.statusText}`);
        const result = await response.json();

        // Only keep what comes after the existing data, so the files stay free of overlaps
        const newEntries = result.data.filter(entry => entry.start_timestamp >= newStartTimestamp);
        if (newEntries.length === 0) {
            console.log(`The API has no new data for ${country.name} yet.`);
            return;
        }

        const updated = appendEntries(countryDir, newEntries);
        console.log(`${newEntries.length} entries added for ${country.name}, data now ends at ${DateTime.fromMillis(updated.end_timestamp, { zone: CET }).toISO()}.`);
    } catch (error) {
        // The existing files stay untouched; the next run tries again
        console.error(`Error fetching data for ${country.name}:`, error.message);
    }
}

async function fetchAndSaveDataForAllCountries() {
    console.log("Starting to fetch data for all countries...");
    await Promise.all(COUNTRIES.map(fetchAndSaveDataForCountry));
    console.log("Data fetching completed for all countries!");
}

fetchAndSaveDataForAllCountries();
