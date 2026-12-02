import { readFile, rename, writeFile } from 'node:fs/promises';
import { profile } from '../src/data/profile.ts';
import { normalizeDoi } from '../src/lib/publication.ts';
import type { PublicationConfig, Work } from '../src/lib/publication.ts';
import { fromCrossref, fromDataCite, hasAuthorOrcid, orcidDois } from './publication-sources.ts';
import type { CrossrefWork, DataCiteWork, OrcidWorks } from './publication-sources.ts';

const dataPath = new URL('../src/data/publications.json', import.meta.url);
const configPath = new URL('../src/data/publications.config.json', import.meta.url);
const crossref = 'https://api.crossref.org/works';
const attemptLimit = 3;

async function getJson<T>(url: string, allowMissing = false): Promise<T | undefined> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': `JeremyTorrentPublications/1.0 (mailto:${profile.email})`,
        },
        signal: AbortSignal.timeout(20_000),
      });
      if (response.status === 404 && allowMissing) return undefined;
      if (response.ok) return await response.json() as T;
      throw new Error(`HTTP ${response.status} for ${url}`);
    } catch (error) {
      if (attempt === attemptLimit) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** (attempt - 1)));
    }
  }
}

async function worksFromCrossref(): Promise<Map<string, CrossrefWork>> {
  const records = new Map<string, CrossrefWork>();
  const rows = 100;
  let cursor = '*';
  for (;;) {
    const query = new URLSearchParams({ filter: `orcid:${profile.orcid}`, rows: String(rows), cursor });
    const response = await getJson<{ message: { items: CrossrefWork[]; 'next-cursor'?: string } }>(`${crossref}?${query}`);
    const items = response?.message?.items;
    if (!Array.isArray(items)) throw new Error('Unexpected Crossref works response');
    for (const record of items) {
      const doi = normalizeDoi(record.DOI);
      if (doi && hasAuthorOrcid(record, profile.orcid)) records.set(doi, record);
    }
    if (items.length < rows) return records;
    const next = response?.message['next-cursor'];
    if (!next) throw new Error('Crossref did not return a continuation cursor');
    cursor = next;
  }
}

async function worksFromOrcid(): Promise<string[]> {
  const record = await getJson<OrcidWorks>(`https://pub.orcid.org/v3.0/${profile.orcid}/works`);
  if (!Array.isArray(record?.group)) throw new Error('Unexpected ORCID works response');
  return orcidDois(record);
}

async function metadataFor(doi: string, record?: CrossrefWork): Promise<Work | undefined> {
  // Crossref search and its per-DOI endpoint return the same metadata shape.
  const encoded = encodeURIComponent(doi);
  const response = record
    ? { message: record }
    : await getJson<{ message: CrossrefWork }>(`${crossref}/${encoded}`, true);
  if (response) {
    const work = fromCrossref(response.message);
    return work?.doi === doi ? work : undefined;
  }

  const data = await getJson<{ data: { attributes: DataCiteWork } }>(`https://api.datacite.org/dois/${encoded}`, true);
  const work = data ? fromDataCite(data.data.attributes) : undefined;
  return work?.doi === doi ? work : undefined;
}

async function main(): Promise<void> {
  const config = JSON.parse(await readFile(configPath, 'utf8')) as PublicationConfig;
  const previous = await readFile(dataPath, 'utf8');
  const cached = JSON.parse(previous) as Work[];
  const byDoi = new Map(cached.map((work) => [work.id, work]));

  const [orcidResult, crossrefResult] = await Promise.allSettled([worksFromOrcid(), worksFromCrossref()]);
  for (const [name, result] of [['ORCID', orcidResult], ['Crossref', crossrefResult]] as const) {
    if (result.status === 'rejected') console.warn(`${name} discovery unavailable: ${result.reason}`);
  }
  const orcid = orcidResult.status === 'fulfilled' ? orcidResult.value : [];
  const crossrefRecords = crossrefResult.status === 'fulfilled' ? crossrefResult.value : new Map<string, CrossrefWork>();
  if (orcidResult.status === 'rejected' && crossrefResult.status === 'rejected') {
    if (cached.length === 0) throw new Error('No publication sources or prior snapshot available');
    console.log(`Retained all ${cached.length} previous DOI records.`);
    return;
  }

  const extras = config.extraDois.map((value) => {
    const doi = normalizeDoi(value);
    if (!doi) throw new Error(`Invalid additional DOI: ${value}`);
    return doi;
  });
  const excluded = new Set(config.exclude.map(normalizeDoi));
  const requested = [...new Set([...byDoi.keys(), ...orcid, ...crossrefRecords.keys(), ...extras])].sort();

  for (let index = 0; index < requested.length; index += 4) {
    await Promise.all(requested.slice(index, index + 4).map(async (doi) => {
      if (excluded.has(doi)) {
        byDoi.delete(doi);
        return;
      }
      try {
        const fresh = await metadataFor(doi, crossrefRecords.get(doi));
        if (!fresh) {
          console.warn(`Complete metadata unavailable for ${doi}${byDoi.has(doi) ? '; using snapshot' : ''}`);
          return;
        }
        byDoi.set(doi, fresh);
      } catch (error) {
        console.warn(`Could not refresh ${doi}: ${error}`);
      }
    }));
  }

  const output = [...byDoi.values()].sort((a, b) => a.id.localeCompare(b.id, 'en'));
  if (output.length === 0 && requested.some((doi) => !excluded.has(doi))) {
    throw new Error('No complete DOI records retrieved');
  }

  const serialized = JSON.stringify(output, null, 2) + '\n';
  if (serialized !== previous) {
    const tempPath = new URL(`publications.${process.pid}.tmp`, dataPath);
    await writeFile(tempPath, serialized, 'utf8');
    await rename(tempPath, dataPath);
  }
  console.log(`${output.length} DOI records ${serialized === previous ? 'unchanged' : 'saved'}.`);
}

await main();
