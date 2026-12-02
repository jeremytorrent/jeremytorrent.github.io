import { readFile, rename, writeFile } from 'node:fs/promises';
import { profile } from '../src/data/profile.ts';
import { getJson } from './metadata-http.ts';
import { reviewerCounts, type ReviewRecord } from './peer-review-groups.ts';

interface Venue {
  id: string;
  title: string | null;
  count: number;
}

const path = new URL('../src/data/peer-reviews.json', import.meta.url);
const publisherTitles: Record<string, string> = {
  'issn:1470-1243': 'Sport, Education and Society',
  'issn:1543-2904': 'Journal of Sport & Exercise Psychology',
};

async function journalTitle(id: string, previous?: Venue): Promise<string | null> {
  if (publisherTitles[id]) return publisherTitles[id];
  const issn = /^issn:(\d{4}-\d{3}[\dx])$/i.exec(id)?.[1].toUpperCase();
  if (issn) {
    try {
      const entry = await getJson<{ message: { title: string } }>(`https://api.crossref.org/journals/${issn}`, true);
      if (entry?.message.title) return entry.message.title;
    } catch (error) {
      console.warn(`Could not refresh journal ${issn}: ${error}`);
    }
  }
  return previous?.title ?? null;
}

const previous = await readFile(path, 'utf8').catch((error: NodeJS.ErrnoException) => {
  if (error.code !== 'ENOENT') throw error;
  return undefined;
});
const cached: Venue[] = previous === undefined ? [] : JSON.parse(previous);
let counts: Map<string, number>;
try {
  const record = await getJson<ReviewRecord>(`https://pub.orcid.org/v3.0/${profile.orcid}/peer-reviews`);
  if (!Array.isArray(record?.group)) throw new Error('Unexpected ORCID review response');
  counts = reviewerCounts(record);
} catch (error) {
  if (previous === undefined) throw error;
  console.warn(`Retained previous peer review snapshot. ${error}`);
  process.exit(0);
}

const venues = await Promise.all([...counts].map(async ([id, count]) => ({
  id, title: await journalTitle(id, cached.find((venue) => venue.id === id)), count,
})));
venues.sort((a, b) => b.count - a.count || (a.title ?? a.id).localeCompare(b.title ?? b.id, 'en') || a.id.localeCompare(b.id, 'en'));
const snapshot = JSON.stringify(venues, null, 2) + '\n';
if (snapshot !== previous) {
  const temp = new URL(`peer-reviews.${process.pid}.tmp`, path);
  await writeFile(temp, snapshot, 'utf8');
  await rename(temp, path);
}
console.log(`${venues.reduce((total, venue) => total + venue.count, 0)} public reviewer contributions ${snapshot === previous ? 'unchanged' : 'saved'}.`);
