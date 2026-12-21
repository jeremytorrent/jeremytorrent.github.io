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
export interface Study {
  engine?: 'extract' | 'gemini' | 'fallback' | 'chatgpt' | 'openai';
  state: 'queued' | 'ready' | 'limited';
  doi: string;
  ticket: string;
  original?: { summary: string; body: string };
  basis?: 'full' | 'abstract';
  date?: string;
  reason?: string;
  summary?: string;
  body?: string;
  question?: string;
  answer?: string;
  links?: { label: string; url: string }[];
  tags?: string[];
}
export interface Entry {
  study?: Study;
  chatAnalysis?: Study;
  chatRequest?: { doi: string; ticket: string };
  watch?: WatchMeta;
  paper?: Paper;
  reading?: 'queue' | 'reading' | 'read';
  review?: { due: string; level: number; last: string };
  id: string;
  title: string;
  englishTitle?: { original: string; text: string };
  kind: string;
  domain: string;
  autoDomain?: boolean;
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

// An English display title is separate from the published title used for citations and duplicates.
// Editing the original title invalidates the translation immediately.
export function displayTitle(item: Pick<Entry, 'title' | 'englishTitle'>) {
  return item.englishTitle?.original === item.title && item.englishTitle.text.trim()
    ? item.englishTitle.text
    : item.title;
}
