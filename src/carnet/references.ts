import type { Entry } from './types';

type Metadata = Pick<
  Entry,
  'title' | 'authors' | 'year' | 'summary' | 'kind' | 'body' | 'tags' | 'links'
>;
export const maxDois = 25;
export const maxRefs = 1000;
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

export function doiInput(s: string) {
  if (s.length > 15000) throw Error('La liste est trop longue. Colle uniquement les DOI.');
  const parts = s
    .trim()
    .replace(/doi:[ \t]+/gi, 'doi:')
    .split(/[\s,]+/)
    .filter(Boolean);
  if (!parts.length) throw Error('Colle au moins un DOI.');
  const keys = parts.map(doiKey);
  const invalid = keys.findIndex((k) => !k);
  if (invalid !== -1)
    throw Error(
      'Vérifie le DOI n° ' +
        (invalid + 1) +
        '. Utilise un DOI ou une adresse doi.org, sans autre texte.',
    );
  const ids = unique(keys);
  if (ids.length > maxDois) throw Error('Limite la liste à ' + maxDois + ' DOI à la fois.');
  return ids;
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
    return titles.get(titleKey(row.title));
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
  if (!title) throw Error('Titre absent');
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
      abstract.length > 2400 ? '## Résumé intégral\n' + clipped(abstract, 50000) : '',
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
  if (source.length > maxSize) throw Error('Limite le fichier à 5 Mo.');
  if (!source.trim() || source.includes('\u0000') || source.includes('\uFFFD'))
    throw Error('Utilise un export RIS non vide, encodé en UTF-8.');
  let fields = new Map<string, string[]>(),
    last = '',
    ignored = 0;
  const results: Metadata[] = [];
  function finish() {
    if (!fields.size) return;
    if (results.length + ignored >= maxRefs)
      throw Error('Exporte au maximum ' + maxRefs + ' références par fichier.');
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
              ? 'Livre'
              : kind === 'CHAP'
                ? 'Chapitre'
                : kind === 'THES'
                  ? 'Thèse'
                  : kind === 'RPRT'
                    ? 'Rapport'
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
      'Aucune référence avec un titre. Dans Zotero, sélectionne tes articles puis choisis « Exporter » et le format RIS.',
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
export async function lookupDOI(doi: string, signal: AbortSignal) {
  if (!doi || doiKey(doi) !== doi) throw Error('DOI invalide.');
  const response = await fetch('https://api.crossref.org/works/' + doi, {
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
    signal,
  });
  if (!response.ok) throw Error(String(response.status));
  const data: Work = (await response.json()).message;
  if (doiKey(data?.DOI ?? '') !== doi) throw Error('DOI inattendu.');
  return metadata({
    title: unique([data.title?.[0] ?? '', data.subtitle?.[0] ?? '']).join(' : '),
    kind:
      data.type === 'book'
        ? 'Livre'
        : data.type === 'book-chapter'
          ? 'Chapitre'
          : data.type === 'dissertation'
            ? 'Thèse'
            : data.type === 'report'
              ? 'Rapport'
              : 'Article',
    authors: (data.author ?? []).map((a) => a.name || [a.given, a.family].filter(Boolean).join(' ')),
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
