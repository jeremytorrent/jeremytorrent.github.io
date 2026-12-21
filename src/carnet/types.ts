export type PaperStage = 'draft' | 'submitted' | 'revision' | 'accepted' | 'published' | 'rejected';
export interface Paper {
  status: PaperStage;
  venue: string;
  deadline: string;
  next: string;
}
export type WatchState = 'inbox' | 'later' | 'saved' | 'dismissed';
export interface WatchMeta {
  state: WatchState;
  doi: string;
  week: string;
  date: string;
  basis: 'abstract' | 'full';
  venue: string;
  reason: string;
}
export interface Entry {
  watch?: WatchMeta;
  paper?: Paper;
  reading?: 'queue' | 'reading' | 'read';
  review?: { due: string; level: number; last: string };
  id: string;
  title: string;
  kind: string;
  domain: string;
  authors: string;
  year: string;
  summary: string;
  body: string;
  question: string;
  answer: string;
  notes: string;
  tags: string[];
  links: { label: string; url: string }[];
  related: string[];
  files: { id: string; name: string; size: number }[];
  favorite: boolean;
  archived: boolean;
  updated: number;
  created: number;
}
