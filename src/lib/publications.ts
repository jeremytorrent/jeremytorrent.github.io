import raw from '../data/publications.json';
import configData from '../data/publications.config.json';
import { publicationNotes } from '../data/publication-notes';
import { normalizeDoi, publicationList } from './publication';
import type { PublicationConfig, Work } from './publication';

const config = configData as unknown as PublicationConfig;
export const publications = publicationList(raw as Work[], config);
const byId = new Map(publications.map((work) => [work.id, work]));

export const featuredPublications = config.featured
  .map((id) => byId.get(normalizeDoi(id) ?? id))
  .filter((work): work is Work => Boolean(work));

export const publicationPages = publicationNotes.flatMap((note) => {
  const work = byId.get(note.doi);
  return work ? [{ ...note, work }] : [];
});

export function workPath(work: Work): string | undefined {
  const entry = publicationPages.find((item) => item.work.id === work.id);
  return entry ? `/publications/${entry.slug}/` : undefined;
}
