import type { Entry } from './types';

export type Metadata = Pick<
  Entry,
  'title' | 'authors' | 'year' | 'summary' | 'kind' | 'body' | 'tags' | 'links'
>;
export const maxDois = 2000;
export const maxRefs = 2000;
export const batchSize = 25;
export const maxSize = 5 * 1024 * 1024;
const unique = (values: string[]) => Array.from(new Set(values.filter(Boolean)));
const clean = (s: unknown) =>
  typeof s === 'string'
    ? s
        .replace(/[\u0000-\u001f\u007f\u202A-\u202E\u2066-\u2069]/g, ' ')
        .replace(/\s+/gu, ' ')
        .trim()
    : '';
function text(value: unknown) {
  // Keep text only. Never put a citation into an HTML renderer.
  return clean(value)
    .replace(/<\/?[\w:-]+(?:\s[^<>]*)?\s*\/?>/g, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&(?:apos|#39);/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}
const clipped = (s: string, n: number) =>
  s.length > n ? s.slice(0, n - 1).replace(/[\ud800-\udbff]$/, '') + '…' : s;

export function doiKey(raw: string) {
  let s = raw.trim().replace(/^doi:\s*/i, '');
  if (/^https?:\/\/(?:dx\.)?doi\.org\//i.test(s)) {
    try {
      s = decodeURIComponent(s.split(/[?#]/)[0].replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, ''));
    } catch {
      return '';
    }
  }
  if (
    s.length > 255 ||
    !/^10\.\d{4,9}\/[a-z0-9._();:/+-]+$/i.test(s) ||
    s.split('/').some((part) => !part || part === '..' || part === '.')
  )
    return '';
  return s.toLowerCase();
}

// Parse citations, tables and text exports locally. Delimiters such as a CSV
// semicolon or URL query must never concatenate a neighboring field to a DOI.
export function extractDOIs(source: string) {
  if (source.length > maxSize) throw Error('Use no more than 5 MB of text.');
  if (source.includes('\u0000')) throw Error('Use a UTF-8 text or CSV file.');
  const ids = new Set<string>();
  let repeated = 0,
    ignored = 0;
  const tokens = source
    .replace(/%2f/gi, '/')
    .replace(/%28/gi, '(')
    .replace(/%29/gi, ')')
    .matchAll(/(?:^|[^a-z\d_])(10\.\d{4,9}\/[^\s,;"<>\u201c\u201d\u00ab\u00bb?#\[\]{}|]*)/gi);
  for (const [, token] of tokens) {
    if (token.length > 512) {
      ignored++;
      continue;
    }
    let value = token.replace(/[.:'!\u2019\u2018\u2026]+$/g, '');
    // Preserve balanced brackets in DOI suffixes such as S1234(19)00001-2.
    if (value.endsWith(')')) {
      const excess = (value.match(/\)/g)?.length ?? 0) - (value.match(/\(/g)?.length ?? 0);
      if (excess > 0) value = value.slice(0, -Math.min(excess, value.match(/\)+$/)![0].length));
    }
    const doi = doiKey(value);
    if (!doi) {
      ignored++;
      continue;
    }
    if (ids.has(doi)) {
      repeated++;
      continue;
    }
    ids.add(doi);
    if (ids.size > maxDois)
      throw Error(
        'More than ' +
          maxDois.toLocaleString('en-US') +
          ' unique DOIs. Split the references into smaller batches.',
      );
  }
  return { ids: [...ids], repeated, ignored };
}
export function doiInput(s: string) {
  const parsed = extractDOIs(s);
  if (!parsed.ids.length)
    throw Error('No DOIs found. Check the text or try exporting in RIS format.');
  return parsed.ids;
}

const titleKey = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}]/gu, '');
export function duplicateIndex(items: Entry[]) {
  const dois = new Map<string, Entry>(),
    titles = new Map<string, Entry>();
  function add(item: Entry) {
    const key = titleKey(item.title);
    if (key && !titles.has(key)) titles.set(key, item);
    for (const l of item.links) {
      const doi = doiKey(l.url);
      if (doi && !dois.has(doi)) dois.set(doi, item);
    }
  }
  items.forEach(add);
  function find(row: Metadata) {
    for (const l of row.links) {
      const match = dois.get(doiKey(l.url));
      if (match) return match;
    }
    const similar = titles.get(titleKey(row.title));
    // A preprint and the journal version may share their title.
    if (similar && row.links.some((l) => doiKey(l.url)) && similar.links.some((l) => doiKey(l.url)))
      return;
    return similar;
  }
  return { add, find, dois };
}

function metadata(r: {
  title: string;
  authors: string[];
  year: string;
  kind: string;
  venue: string;
  volume: string;
  issue: string;
  pages: string;
  doi: string;
  abstract: string;
  tags: string[];
  urls?: string[];
}): Metadata {
  const title = text(r.title);
  if (!title) throw Error('Missing title.');
  const source = [
    text(r.venue),
    [text(r.volume), r.issue ? '(' + text(r.issue) + ')' : ''].join(''),
    text(r.pages),
  ]
    .filter(Boolean)
    .join(', ');
  const abstract = text(r.abstract);
  const links: Entry['links'] = [];
  if (r.doi) links.push({ url: 'https://doi.org/' + r.doi, label: r.doi });
  for (const raw of unique(r.urls ?? []).slice(0, 8)) {
    if (raw.length > 2048 || doiKey(raw)) continue;
    try {
      const url = new URL(raw);
      if (url.protocol === 'https:' && !url.username && !url.password)
        links.push({ url: url.href, label: url.hostname });
    } catch {
      /* Ignore malformed references and local attachments. */
    }
  }
  return {
    title: clipped(title, 300),
    authors: clipped(unique(r.authors.map(text)).join(' · '), 12000),
    year: r.year.match(/\b\d{4}\b/)?.[0] ?? '',
    kind: r.kind,
    summary: clipped(abstract, 2400),
    body: [
      title.length > 300 ? clipped(title, 5000) : '',
      clipped(source, 1000),
      abstract.length > 2400 ? '## Full abstract\n' + clipped(abstract, 50000) : '',
    ]
      .filter(Boolean)
      .join('\n\n'),
    tags: unique(r.tags.map(text))
      .slice(0, 100)
      .map((t) => clipped(t, 100)),
    links,
  };
}

export function fromRIS(source: string) {
  if (source.length > maxSize) throw Error('Use a file no larger than 5 MB.');
  if (!source.trim() || source.includes('\u0000') || source.includes('\uFFFD'))
    throw Error('Use a nonempty RIS file saved in UTF-8.');
  let fields = new Map<string, string[]>(),
    last = '',
    ignored = 0;
  const results: Metadata[] = [];
  function finish() {
    if (!fields.size) return;
    if (results.length + ignored >= maxRefs)
      throw Error('Export up to ' + maxRefs.toLocaleString('en-US') + ' references per file.');
    const all = (k: string) => fields.get(k) ?? [];
    const first = (...keys: string[]) => keys.map((k) => all(k)[0]).find(Boolean) ?? '';
    const title = first('TI', 'T1', 'CT');
    const urls = [...all('UR'), ...all('L2'), ...all('L1')];
    const kind = first('TY');
    if (text(title)) {
      results.push(
        metadata({
          title,
          kind:
            kind === 'BOOK'
              ? 'Book'
              : kind === 'CHAP'
                ? 'Chapter'
                : kind === 'THES'
                  ? 'Dissertation'
                  : kind === 'RPRT'
                    ? 'Report'
                    : 'Article',
          authors: [...all('AU'), ...all('A1')],
          year: first('PY', 'Y1', 'DA'),
          venue: first('T2', 'JF', 'JO', 'JA', 'J2', 'PB'),
          volume: first('VL'),
          issue: first('IS'),
          pages: unique([first('SP'), first('EP')]).join('–'),
          doi: [first('DO'), ...urls].map(doiKey).find(Boolean) ?? '',
          abstract: first('AB', 'N2'),
          tags: all('KW'),
          urls,
        }),
      );
    } else ignored++;
    fields = new Map();
    last = '';
  }
  for (const line of source.replace(/^\uFEFF/, '').split(/\r\n?|\n/)) {
    const m = /^([A-Z][A-Z0-9])[ \t]+-[ \t]?(.*)$/.exec(line);
    if (m) {
      if (m[1] === 'TY' || m[1] === 'ER') finish();
      if (m[1] === 'ER' || (m[1] !== 'TY' && !fields.size)) continue;
      last = m[1];
      if (!fields.has(last)) fields.set(last, []);
      fields.get(last)!.push(m[2].trim());
    } else if (last && line.trim()) {
      const values = fields.get(last)!;
      values[values.length - 1] += ' ' + line.trim();
    }
  }
  finish();
  if (!results.length)
    throw Error(
      'No references with titles found. In Zotero, select the items and export them in RIS format.',
    );
  return { results, ignored };
}

type Work = {
  DOI?: string;
  type?: string;
  title?: string[];
  subtitle?: string[];
  author?: { given?: string; family?: string; name?: string }[];
  issued?: { 'date-parts'?: number[][] };
  published?: { 'date-parts'?: number[][] };
  'container-title'?: string[];
  publisher?: string;
  volume?: string;
  issue?: string;
  page?: string;
  subject?: string[];
  abstract?: string;
};
type DataCiteWork = {
  doi?: string;
  titles?: { title?: string; titleType?: string }[];
  creators?: { name?: string; givenName?: string; familyName?: string }[];
  publicationYear?: number;
  publisher?: string | { name?: string };
  types?: { resourceTypeGeneral?: string };
  descriptions?: { description?: string; descriptionType?: string }[];
  subjects?: { subject?: string }[];
  container?: {
    title?: string;
    volume?: string;
    issue?: string;
    firstPage?: string;
    lastPage?: string;
  };
};
function dataCite(r: DataCiteWork, doi: string) {
  const names: Record<string, string> = {
    Book: 'Book',
    BookChapter: 'Chapter',
    Dataset: 'Dataset',
    Dissertation: 'Dissertation',
    Report: 'Report',
    Preprint: 'Preprint',
    ConferencePaper: 'Conference paper',
    JournalArticle: 'Article',
    Software: 'Software',
    Text: 'Text',
  };
  const kind = r.types?.resourceTypeGeneral;
  const title = r.titles?.find((t) => !t.titleType)?.title || r.titles?.[0]?.title || '';
  const subtitle = r.titles?.find((t) => t.titleType === 'Subtitle')?.title ?? '';
  return metadata({
    title: unique([title, subtitle]).join(': '),
    kind: kind && Object.hasOwn(names, kind) ? names[kind] : 'Document',
    authors: (r.creators ?? []).map(
      (c) => [c.givenName, c.familyName].filter(Boolean).join(' ') || c.name || '',
    ),
    venue:
      r.container?.title ||
      (typeof r.publisher === 'string' ? r.publisher : (r.publisher?.name ?? '')),
    volume: r.container?.volume ?? '',
    issue: r.container?.issue ?? '',
    pages: unique([r.container?.firstPage ?? '', r.container?.lastPage ?? '']).join('–'),
    year: String(r.publicationYear ?? ''),
    abstract: r.descriptions?.find((d) => d.descriptionType === 'Abstract')?.description ?? '',
    tags: (r.subjects ?? []).map((s) => s.subject ?? ''),
    doi,
  });
}

// Multiple DOI filters are combined with OR. Keep a single, bounded list
// request per call and let the caller retry missing records as singletons.
export async function lookupBatch(
  ids: string[],
  signal: AbortSignal,
): Promise<Map<string, Metadata>> {
  signal.throwIfAborted();
  if (ids.length > batchSize) throw Error('Too many DOIs in this batch.');
  const found = new Map<string, Metadata>();
  const requested = new Set<string>();
  const fields =
    'DOI,title,subtitle,author,issued,published,type,container-title,publisher,volume,issue,page,abstract,subject';
  const prefix = 'https://api.crossref.org/works?filter=';
  let filter = '';
  for (const id of ids) {
    if (!id || id !== doiKey(id) || id.startsWith('10.5281/zenodo.') || requested.has(id)) continue;
    const part = encodeURIComponent((filter ? ',' : '') + 'doi:' + id);
    if (prefix.length + filter.length + part.length + fields.length + 20 > 2000) continue;
    requested.add(id);
    filter += part;
  }
  if (!requested.size) return found;
  const response = await fetch(prefix + filter + '&rows=' + requested.size + '&select=' + fields, {
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
    signal,
  });
  if ([400, 404, 410, 414, 422].includes(response.status)) return found;
  if (!response.ok) throw Error(String(response.status));
  const records = (await response.json())?.message?.items;
  if (!Array.isArray(records)) return found;
  for (const record of records) {
    const id = typeof record?.DOI === 'string' ? doiKey(record.DOI) : '';
    if (!requested.has(id) || found.has(id) || !Array.isArray(record.title) || !record.title[0])
      continue;
    try {
      found.set(id, crossref(record, id));
    } catch {
      // One malformed work must not discard the other verified matches.
    }
  }
  return found;
}

export async function lookupDOI(doi: string, signal: AbortSignal): Promise<Metadata> {
  if (!doi || doiKey(doi) !== doi) throw Error('Invalid DOI.');
  const registries = ['https://api.crossref.org/works/', 'https://api.datacite.org/dois/'];
  if (doi.startsWith('10.5281/zenodo.')) registries.reverse();
  for (const base of registries) {
    signal.throwIfAborted();
    const response = await fetch(base + doi, {
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      signal,
    });
    if ([400, 404, 410, 422].includes(response.status)) continue;
    if (!response.ok) throw Error(String(response.status));
    const result = await response.json();
    if (base.startsWith('https://api.datacite.org/')) {
      const data: DataCiteWork = result?.data?.attributes;
      if (doiKey(data?.doi ?? result?.data?.id ?? '') !== doi)
        throw Error('The returned DOI doesn’t match the requested DOI.');
      if (!data?.titles?.length) continue;
      return dataCite(data, doi);
    }
    const data: Work = result?.message;
    if (doiKey(data?.DOI ?? '') !== doi)
      throw Error('The returned DOI doesn’t match the requested DOI.');
    if (data?.title?.[0]) return crossref(data, doi);
  }
  throw Error('404');
}
function crossref(data: Work, doi: string) {
  return metadata({
    title: unique([data.title?.[0] ?? '', data.subtitle?.[0] ?? '']).join(': '),
    kind:
      data.type === 'book'
        ? 'Book'
        : data.type === 'book-chapter'
          ? 'Chapter'
          : data.type === 'dissertation'
            ? 'Dissertation'
            : data.type === 'report'
              ? 'Report'
              : 'Article',
    authors: (data.author ?? []).map(
      (a) => a.name || [a.given, a.family].filter(Boolean).join(' '),
    ),
    year: String(
      data.issued?.['date-parts']?.[0]?.[0] ?? data.published?.['date-parts']?.[0]?.[0] ?? '',
    ),
    venue: data['container-title']?.[0] ?? data.publisher ?? '',
    volume: data.volume ?? '',
    issue: data.issue ?? '',
    pages: data.page ?? '',
    abstract: data.abstract ?? '',
    tags: data.subject ?? [],
    doi,
  });
}

// Optional discovery is separate from importing. Only the explicitly approved
// search string leaves the browser. Never use private notes as a remote query.
export async function searchCrossref(question: string, signal: AbortSignal): Promise<Metadata[]> {
  const q = question.trim();
  if (!q || q.length > 500) throw Error('Enter a search query of up to 500 characters.');
  const url = new URL('https://api.crossref.org/works');
  url.searchParams.set('query.bibliographic', q);
  url.searchParams.set('filter', 'type:journal-article');
  url.searchParams.set('rows', '30');
  url.searchParams.set(
    'select',
    'DOI,title,subtitle,author,issued,published,type,container-title,volume,issue,page',
  );
  const response = await fetch(url, {
    signal,
    redirect: 'error',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
  });
  if (!response.ok) throw Error('Crossref is unavailable.');
  const records = (await response.json())?.message?.items;
  if (!Array.isArray(records)) throw Error('The response from Crossref was incomplete.');
  const results = new Map<string, Metadata>();
  for (const record of records.slice(0, 30)) {
    const doi = typeof record?.DOI === 'string' && doiKey(record.DOI);
    if (
      !doi ||
      results.has(doi) ||
      !Array.isArray(record.title) ||
      typeof record.title[0] !== 'string'
    )
      continue;
    try {
      results.set(doi, crossref(record, doi));
    } catch {
      // Ignore records with malformed metadata, even if other matches are valid.
    }
  }
  return [...results.values()];
}
