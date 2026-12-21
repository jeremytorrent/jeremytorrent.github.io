import { useState } from 'react';
import { CalendarDays, FilePenLine, Paperclip, PenLine, Search } from 'lucide-react';
import type { Entry, Paper, PaperStage } from './types';
import './papers.css';

export const stages: Record<PaperStage, string> = {
  draft: 'Draft',
  submitted: 'Submitted',
  revision: 'In revision',
  accepted: 'Accepted',
  published: 'Published',
  rejected: 'Rejected',
};

const normalized = (v: string) =>
  v
    .toLocaleLowerCase('en-US')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
const day = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', year: 'numeric' });

function Deadline({ value }: { value: string }) {
  const date = new Date(value + 'T12:00:00');
  if (!value || Number.isNaN(date.getTime())) return null;
  const today = new Date().setHours(12, 0, 0, 0);
  const deadline = date.getTime();
  return (
    <time
      className={'paper-deadline' + (deadline < today ? ' past' : deadline === today ? ' now' : '')}
      dateTime={value}
    >
      <CalendarDays aria-hidden />
      {deadline === today ? 'Due today' : (deadline < today ? 'Overdue · ' : 'Due ') + day.format(date)}
    </time>
  );
}

export function PaperSummary({ paper }: { paper: Paper }) {
  return (
    <span className="paper-details">
      <span className="paper-meta">
        <span className={'paper-status ' + paper.status}>{stages[paper.status]}</span>
        {paper.venue && <span>{paper.venue}</span>}
        <Deadline value={paper.deadline} />
      </span>
      {paper.next && (
        <span className="paper-next">
          <span>Next step</span> {paper.next}
        </span>
      )}
    </span>
  );
}

type Props = {
  items: Entry[];
  go: (id: string) => void;
  edit: (item: Entry) => void;
  create: () => void;
};
type Manuscript = Entry & { paper: Paper };
export default function Papers({ items, go, edit, create }: Props) {
  const [query, search] = useState('');
  const [stage, filter] = useState('');
  const [datesOnly, focusDates] = useState(false);
  const all = items.filter((item): item is Manuscript => !!item.paper && !item.archived);
  if (!all.length)
    return (
      <section className="empty">
        <FilePenLine aria-hidden />
        <h2>Track your papers</h2>
        <p>Create a paper or check “Add to My papers” on an existing card.</p>
        <button className="text-action" onClick={create}>
          Create my first paper
        </button>
      </section>
    );
  const words = normalized(query.trim()).split(/\s+/);
  const withDates = all.filter((i) => i.paper.deadline).length;
  const matches = all
    .filter((i) => {
      if (stage && i.paper.status !== stage) return false;
      if (datesOnly && !i.paper.deadline) return false;
      const fields = normalized(
        [
          i.title,
          i.paper.venue,
          i.authors,
          i.year,
          i.paper.next,
          i.summary,
          i.domain,
          ...i.tags,
          ...i.links.map((l) => l.url),
        ].join(' '),
      );
      return words.every((w) => fields.includes(w));
    })
    .sort(
      (a, b) =>
        (a.paper.deadline || 'z').localeCompare(b.paper.deadline || 'z') ||
        Number(a.paper.status === 'published') - Number(b.paper.status === 'published') ||
        b.year.localeCompare(a.year, 'en-US', { numeric: true }) ||
        b.updated - a.updated,
    );
  return (
    <section className="papers" aria-label="Paper tracking">
      <div className="tools">
        <label className="find">
          <Search aria-hidden />
          <input
            type="search"
            aria-label="Search my papers"
            value={query}
            onChange={(e) => search(e.target.value)}
            placeholder="Title, journal, author, or DOI…"
          />
        </label>
        <select aria-label="Filter by status" value={stage} onChange={(e) => filter(e.target.value)}>
          <option value="">All statuses</option>
          {Object.entries(stages).map(([key, label]) => (
            <option key={key} value={key}>
              {label} ({all.filter((i) => i.paper.status === key).length})
            </option>
          ))}
        </select>
        {(withDates > 0 || datesOnly) && (
          <button className="basic" aria-pressed={datesOnly} onClick={() => focusDates(!datesOnly)}>
            <CalendarDays aria-hidden />
            Deadlines ({withDates})
          </button>
        )}
      </div>
      <div className="count" role="status">
        {matches.length.toLocaleString('en-US')} paper{matches.length === 1 ? '' : 's'}
        {matches.some((i) => i.paper.deadline) && ' · Earliest deadlines first'}
      </div>
      {!matches.length && (
        <div className="empty">
          <h2>No matching papers</h2>
          <button
            className="basic"
            onClick={() => {
              search('');
              filter('');
              focusDates(false);
            }}
          >
            Clear filters
          </button>
        </div>
      )}
      {matches.map((article) => (
        <article key={article.id} className="paper-row">
          <button
            className="paper-read"
            onClick={() => go(article.id)}
            aria-label={'Open ' + article.title}
          >
            <PaperSummary paper={article.paper} />
            <strong>{article.title}</strong>
            <span className="paper-meta">
              {(article.year || article.authors) && (
                <span>{[article.year, article.authors].filter(Boolean).join(' · ')}</span>
              )}
              {!!article.files.length && (
                <span className="paper-files">
                  <Paperclip aria-hidden />
                  {article.files.length} PDF{article.files.length === 1 ? '' : 's'}
                </span>
              )}
            </span>
          </button>
          <button
            className="round"
            aria-label={'Edit ' + article.title}
            title="Edit tracking details or card"
            onClick={() => edit(article)}
          >
            <PenLine aria-hidden />
          </button>
        </article>
      ))}
    </section>
  );
}
