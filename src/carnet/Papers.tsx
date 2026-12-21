import { useState } from 'react';
import { CalendarDays, FilePenLine, Paperclip, PenLine, Search } from 'lucide-react';
import type { Entry, Paper, PaperStage } from './types';
import './papers.css';

export const stages: Record<PaperStage, string> = {
  draft: 'En préparation',
  submitted: 'Soumis',
  revision: 'En révision',
  accepted: 'Accepté',
  published: 'Publié',
  rejected: 'Refusé',
};

const normalized = (v: string) =>
  v
    .toLocaleLowerCase('fr')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
const day = new Intl.DateTimeFormat('fr-CH', { day: 'numeric', month: 'short', year: 'numeric' });
const calendar = new Intl.DateTimeFormat('sv-SE', { year: 'numeric', month: '2-digit', day: '2-digit' });

function Deadline({ value }: { value: string }) {
  const date = new Date(value + 'T12:00:00');
  if (!value || Number.isNaN(date.getTime())) return null;
  const today = calendar.format(new Date());
  return (
    <time
      className={'paper-deadline' + (value < today ? ' past' : value === today ? ' now' : '')}
      dateTime={value}
    >
      <CalendarDays aria-hidden />
      {value === today
        ? 'Aujourd’hui'
        : (value < today ? 'En retard · ' : 'Pour le ') + day.format(date)}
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
          <span>À faire</span> {paper.next}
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
        <h2>Commence ton suivi de publication</h2>
        <p>Crée un article ou coche « Ajouter à Mes articles » dans une fiche existante.</p>
        <button className="text-action" onClick={create}>
          Créer mon premier article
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
        b.year.localeCompare(a.year, 'fr', { numeric: true }) ||
        b.updated - a.updated,
    );
  return (
    <section className="papers" aria-label="Suivi des articles">
      <div className="tools">
        <label className="find">
          <Search aria-hidden />
          <input
            type="search"
            aria-label="Rechercher dans mes articles"
            value={query}
            onChange={(e) => search(e.target.value)}
            placeholder="Titre, revue, auteur, DOI…"
          />
        </label>
        <select aria-label="Filtrer par statut" value={stage} onChange={(e) => filter(e.target.value)}>
          <option value="">Tous les statuts</option>
          {Object.entries(stages).map(([key, label]) => (
            <option key={key} value={key}>
              {label} ({all.filter((i) => i.paper.status === key).length})
            </option>
          ))}
        </select>
        {(withDates > 0 || datesOnly) && (
          <button className="basic" aria-pressed={datesOnly} onClick={() => focusDates(!datesOnly)}>
            <CalendarDays aria-hidden />
            Échéances ({withDates})
          </button>
        )}
      </div>
      <div className="count" role="status">
        {matches.length} article{matches.length > 1 ? 's' : ''}
        {matches.some((i) => i.paper.deadline) &&
          ' · Les échéances les plus proches apparaissent en premier'}
      </div>
      {!matches.length && (
        <div className="empty">
          <h2>Aucun article pour cette recherche</h2>
          <button
            className="basic"
            onClick={() => {
              search('');
              filter('');
              focusDates(false);
            }}
          >
            Effacer les filtres
          </button>
        </div>
      )}
      {matches.map((article) => (
        <article key={article.id} className="paper-row">
          <button
            className="paper-read"
            onClick={() => go(article.id)}
            aria-label={'Ouvrir ' + article.title}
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
                  {article.files.length} PDF
                </span>
              )}
            </span>
          </button>
          <button
            className="round"
            aria-label={'Modifier ' + article.title}
            title="Modifier le suivi ou la fiche"
            onClick={() => edit(article)}
          >
            <PenLine aria-hidden />
          </button>
        </article>
      ))}
    </section>
  );
}
