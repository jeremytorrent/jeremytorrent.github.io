import { dateParts, doiUrl, normalizeDoi, normalizeOrcid } from '../src/lib/publication.ts';
import type { Author, Work, WorkType } from '../src/lib/publication.ts';

type CrossrefDate = { 'date-parts'?: number[][] };

export interface CrossrefWork {
  DOI: string;
  type: string;
  subtype?: string;
  title?: string[];
  subtitle?: string[];
  'container-title'?: string[];
  author?: { given?: string; family?: string; name?: string; ORCID?: string }[];
  published?: CrossrefDate;
  'published-online'?: CrossrefDate;
  'published-print'?: CrossrefDate;
  'journal-issue'?: { published?: CrossrefDate; 'published-print'?: CrossrefDate; 'published-online'?: CrossrefDate };
  issued?: CrossrefDate;
  volume?: string;
  issue?: string;
  page?: string;
  'article-number'?: string;
  publisher?: string;
  institution?: { name?: string }[];
  language?: string;
}

type OrcidIdentifier = {
  'external-id-type'?: string;
  'external-id-value'?: string;
  'external-id-relationship'?: string;
};

export interface OrcidWorks {
  group: {
    'external-ids'?: { 'external-id'?: OrcidIdentifier[] };
    'work-summary'?: { 'external-ids'?: { 'external-id'?: OrcidIdentifier[] } }[];
  }[];
}

export interface DataCiteWork {
  doi: string;
  types?: { resourceType?: string; resourceTypeGeneral?: string };
  titles?: { title: string; titleType?: string }[];
  creators?: {
    name?: string;
    givenName?: string;
    familyName?: string;
    nameIdentifiers?: { nameIdentifier?: string; nameIdentifierScheme?: string }[];
  }[];
  dates?: { date: string; dateType: string }[];
  publicationYear?: number;
  publisher?: string | { name?: string };
  language?: string;
}

const entities: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
};

function plainText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  return value
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (match, entity: string) => {
      if (!entity.startsWith('#')) return entities[entity.toLowerCase()] ?? match;
      const hex = entity[1].toLowerCase() === 'x';
      const point = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
      return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : match;
    })
    .replace(/\s+/g, ' ').trim() || undefined;
}

export function orcidDois(record: OrcidWorks): string[] {
  const ids = new Set<string>();
  for (const group of record.group) {
    const identifiers = [
      ...(group['external-ids']?.['external-id'] ?? []),
      ...(group['work-summary'] ?? []).flatMap((work) => work['external-ids']?.['external-id'] ?? []),
    ];
    for (const value of identifiers) {
      if (value['external-id-type']?.toLowerCase() !== 'doi' || value['external-id-relationship'] !== 'self') continue;
      const doi = normalizeDoi(value['external-id-value']);
      if (doi) ids.add(doi);
    }
  }
  return [...ids];
}

export function hasAuthorOrcid(work: CrossrefWork, orcid: string): boolean {
  return (work.author ?? []).some((author) => normalizeOrcid(author.ORCID) === orcid);
}

function toAuthor(given: unknown, family: unknown, literal: unknown, orcid: unknown): Author | undefined {
  const person = { given: plainText(given), family: plainText(family), orcid: normalizeOrcid(orcid) };
  if (person.given || person.family) return person;
  const name = plainText(literal);
  return name ? { literal: name } : undefined;
}

function extractAuthors<T>(items: T[] | undefined, convert: (entry: T) => Author | undefined): Author[] | undefined {
  const authors = (items ?? []).map(convert);
  if (authors.length === 0 || authors.some((author) => !author)) return undefined;
  return authors as Author[];
}

function crossrefType(type: string, subtype?: string): WorkType {
  if (type === 'posted-content' && subtype === 'preprint') return 'preprint';
  if (type === 'dissertation') return 'thesis';
  if (type === 'monograph' || type === 'edited-book' || type === 'reference-book') return 'book';
  switch (type) {
    case 'journal-article':
    case 'report':
    case 'book':
    case 'book-chapter':
    case 'proceedings-article':
    case 'dataset':
      return type;
    default:
      return 'other';
  }
}

export function fromCrossref(source: CrossrefWork): Work | undefined {
  const doi = normalizeDoi(source.DOI);
  const main = plainText(source.title?.[0]);
  const subtitle = plainText(source.subtitle?.[0]);
  const title = main && subtitle && !main.toLowerCase().endsWith(subtitle.toLowerCase())
    ? `${main}: ${subtitle}` : main;
  const authors = extractAuthors(source.author, (person) => toAuthor(person.given, person.family, person.name, person.ORCID));
  if (!doi || !title || !authors) return undefined;

  const type = crossrefType(source.type, source.subtype);
  const volume = plainText(source.volume);
  const issue = plainText(source.issue);
  const online = dateParts(source['published-online']?.['date-parts']?.[0]);
  const print = dateParts(source['published-print']?.['date-parts']?.[0]);
  const date = dateParts(source.published?.['date-parts']?.[0]) ?? dateParts(source.issued?.['date-parts']?.[0]);
  const issueDate = dateParts(source['journal-issue']?.published?.['date-parts']?.[0])
    ?? dateParts(source['journal-issue']?.['published-print']?.['date-parts']?.[0])
    ?? dateParts(source['journal-issue']?.['published-online']?.['date-parts']?.[0]);
  const articleNumber = plainText(source['article-number']);

  return {
    id: doi, doi, url: doiUrl(doi), title, authors, type,
    published: online ?? date ?? print,
    issued: volume || issue ? issueDate ?? print ?? date ?? online : date ?? online ?? print,
    venue: plainText(source['container-title']?.[0]) ?? plainText(source.institution?.[0]?.name),
    publisher: plainText(source.publisher),
    volume, issue, articleNumber,
    pages: plainText(source.page),
    language: plainText(source.language),
    advanceOnline: (type === 'journal-article' && !!online && !print && !volume && !issue && !articleNumber) || undefined,
  };
}

function dataCiteType(type?: string, detail?: string): WorkType {
  if (detail?.toLowerCase() === 'poster') return 'poster';
  switch (type) {
    case 'JournalArticle': return 'journal-article';
    case 'Preprint': return 'preprint';
    case 'Report': return 'report';
    case 'Dissertation': return 'thesis';
    case 'Book': return 'book';
    case 'BookChapter': return 'book-chapter';
    case 'ConferencePaper': return 'proceedings-article';
    case 'Dataset': return 'dataset';
    default: return 'other';
  }
}

export function fromDataCite(source: DataCiteWork): Work | undefined {
  const doi = normalizeDoi(source.doi);
  const title = plainText(source.titles?.find((entry) => !entry.titleType)?.title ?? source.titles?.[0]?.title);
  const authors = extractAuthors(source.creators, (person) => toAuthor(
    person.givenName, person.familyName, person.name,
    person.nameIdentifiers?.find((id) => id.nameIdentifierScheme?.toUpperCase() === 'ORCID')?.nameIdentifier,
  ));
  if (!doi || !title || !authors) return undefined;

  const published = dateParts(source.dates?.find((date) => date.dateType === 'Issued')?.date.split('-').map(Number))
    ?? dateParts([source.publicationYear]);
  const publisher = plainText(typeof source.publisher === 'string' ? source.publisher : source.publisher?.name);

  return {
    id: doi, doi, url: doiUrl(doi), title, authors, published,
    type: dataCiteType(source.types?.resourceTypeGeneral, source.types?.resourceType),
    publisher,
    venue: publisher,
    language: plainText(source.language),
  };
}
