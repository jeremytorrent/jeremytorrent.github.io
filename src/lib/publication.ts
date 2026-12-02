export type WorkType =
  | 'journal-article'
  | 'preprint'
  | 'report'
  | 'poster'
  | 'thesis'
  | 'book'
  | 'book-chapter'
  | 'proceedings-article'
  | 'dataset'
  | 'other';

export type DateParts = [number, number?, number?];

export interface Author {
  given?: string;
  family?: string;
  literal?: string;
  orcid?: string;
}

export interface Work {
  id: string;
  doi?: string;
  type: WorkType;
  title: string;
  citationTitle?: string;
  authors: Author[];
  url: string;
  published?: DateParts;
  issued?: DateParts;
  venue?: string;
  publisher?: string;
  volume?: string;
  issue?: string;
  pages?: string;
  articleNumber?: string;
  archive?: string;
  genre?: string;
  language?: string;
  advanceOnline?: boolean;
}

type EditableFields = Omit<Work, 'id' | 'doi'>;
export type Correction = { [K in keyof EditableFields]?: EditableFields[K] | null };

export interface PublicationConfig {
  extraDois: string[];
  exclude: string[];
  corrections: Record<string, Correction>;
  featured: string[];
  manualWorks: Work[];
}

export function normalizeDoi(input: unknown): string | undefined {
  if (typeof input !== 'string') return undefined;
  const bare = input.trim().replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)/i, '');
  let value = bare;
  try {
    value = decodeURIComponent(bare);
  } catch {
    // Some DOI suffixes contain a literal percent sign.
  }
  return /^10\.\d{4,9}\/\S+$/i.test(value) ? value.toLowerCase() : undefined;
}

export function doiUrl(doi: string): string {
  return 'https://doi.org/' + doi.split('/').map(encodeURIComponent).join('/');
}

export function normalizeOrcid(input: unknown): string | undefined {
  if (typeof input !== 'string') return undefined;
  const id = input.trim().replace(/^https?:\/\/orcid\.org\//i, '').toUpperCase();
  return /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(id) ? id : undefined;
}

export function dateParts(input: unknown): DateParts | undefined {
  if (!Array.isArray(input) || !Number.isInteger(input[0]) || input[0] < 1 || input[0] > 9999) {
    return undefined;
  }
  const parts: DateParts = [input[0]];
  if (Number.isInteger(input[1]) && input[1] >= 1 && input[1] <= 12) {
    parts[1] = input[1];
    const maxDay = new Date(Date.UTC(2000 + input[0] % 400, input[1], 0)).getUTCDate();
    if (Number.isInteger(input[2]) && input[2] >= 1 && input[2] <= maxDay) parts[2] = input[2];
  }
  return parts;
}

export function isoDate(date: DateParts | undefined): string | undefined {
  if (!date) return undefined;
  return date.map((part, index) => String(part).padStart(index === 0 ? 4 : 2, '0')).join('-');
}

export function displayDate(date: DateParts | undefined, compact = false): string {
  if (!date) return '';
  const [year, month, day] = date;
  if (compact || !month) return String(year);
  const monthName = new Intl.DateTimeFormat('en', { month: 'long', timeZone: 'UTC' })
    .format(new Date(Date.UTC(2000, month - 1)));
  return day ? `${day} ${monthName} ${year}` : `${monthName} ${year}`;
}

export function displayAuthor(author: Author): string {
  return author.literal ?? [author.given, author.family].filter(Boolean).join(' ');
}

export const typeLabels: Record<WorkType, string> = {
  'journal-article': 'Journal article',
  preprint: 'Preprint',
  report: 'Research report',
  poster: 'Poster',
  thesis: 'Thesis',
  book: 'Book',
  'book-chapter': 'Book chapter',
  'proceedings-article': 'Conference paper',
  dataset: 'Dataset',
  other: 'Other work',
};

export function publicationList(snapshot: Work[], config: PublicationConfig): Work[] {
  const excluded = new Set(config.exclude.map((id) => normalizeDoi(id) ?? id));
  const corrections = new Map(Object.entries(config.corrections)
    .map(([id, correction]) => [normalizeDoi(id) ?? id, correction]));
  const byId = new Map<string, Work>();

  for (const work of [...snapshot, ...config.manualWorks]) {
    const id = normalizeDoi(work.doi ?? work.id) ?? work.id;
    if (excluded.has(id)) continue;

    const entry = { ...work, ...corrections.get(id), id };
    // A null correction removes a field from trusted source metadata.
    byId.set(id, Object.fromEntries(Object.entries(entry).filter(([, value]) => value !== null)) as unknown as Work);
  }

  return [...byId.values()].sort((a, b) => {
    const byDate = (isoDate(b.published) ?? '').localeCompare(isoDate(a.published) ?? '');
    return byDate || a.title.localeCompare(b.title, 'en') || a.id.localeCompare(b.id, 'en');
  });
}
