export interface Entry {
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
