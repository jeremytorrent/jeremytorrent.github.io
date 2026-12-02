import Citeproc from 'citeproc';
import sanitizeHtml from 'sanitize-html';
import style from '../../vendor/csl/apa.csl?raw';
import locale from '../../vendor/csl/locales-en-US.xml?raw';
import type { Work, WorkType } from './publication';

const cslTypes: Record<WorkType, string> = {
  'journal-article': 'article-journal',
  preprint: 'article',
  report: 'report',
  poster: 'speech',
  thesis: 'thesis',
  book: 'book',
  'book-chapter': 'chapter',
  'proceedings-article': 'paper-conference',
  dataset: 'dataset',
  other: 'document',
};

export function apaCitation(work: Work): string {
  const date = work.issued ?? work.published;
  const title = work.citationTitle ?? work.title.replace(/(:\s+)(\p{Ll})/gu,
    (_, separator: string, letter: string) => separator + letter.toUpperCase());
  const inJournal = work.type === 'journal-article';
  const citation = {
    id: work.id,
    type: cslTypes[work.type],
    title,
    author: work.authors.map(({ given, family, literal }) => ({ given, family, literal })),
    issued: date ? { 'date-parts': [date] } : undefined,
    language: work.language,
    'container-title': inJournal || work.type === 'book-chapter' || work.type === 'proceedings-article'
      ? work.venue : undefined,
    publisher: inJournal || work.type === 'poster' ? undefined : work.venue ?? work.publisher,
    archive: work.archive,
    genre: work.genre ?? (work.type === 'poster' ? 'Poster presentation' : work.type === 'preprint' ? 'Preprint' : undefined),
    volume: work.volume,
    issue: work.issue,
    page: work.advanceOnline || work.articleNumber ? undefined : work.pages,
    number: work.articleNumber,
    status: work.advanceOnline ? 'Advance online publication' : undefined,
    DOI: work.doi,
    URL: work.doi ? undefined : work.url,
  };

  const engine = new Citeproc.Engine({
    retrieveItem: () => citation,
    retrieveLocale: () => locale,
  }, style, 'en-US');
  engine.updateItems([work.id]);
  const result = engine.makeBibliography();
  if (!result) throw new Error(`APA 7 citation unavailable for ${work.id}`);

  return sanitizeHtml(result[1][0], {
    allowedTags: ['div', 'i', 'em', 'b', 'strong', 'sup', 'sub', 'a'],
    allowedAttributes: { a: ['href'] },
    allowedSchemes: ['https', 'http'],
  }).trim();
}
