import { useEffect, useState } from 'react';
import {
  ArchiveRestore,
  BookmarkPlus,
  CalendarDays,
  Check,
  Clock,
  ExternalLink,
  FileText,
  Inbox,
  Search,
  X,
} from 'lucide-react';
import type { Entry, WatchState } from './types';
import { lastWatch } from './store';
import './watch.css';

const choices = {
  inbox: 'À trier',
  later: 'Plus tard',
  saved: 'Gardés',
  dismissed: 'Écartés',
} satisfies Record<WatchState, string>;
const tabs = Object.keys(choices) as WatchState[];
const stamp = (v: string) =>
  new Date(v + 'T12:00:00').toLocaleDateString('fr-CH', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
const clean = (v: string) =>
  v
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
type Save = (v: Entry) => Promise<void>;
function link(raw: string | undefined) {
  if (!raw) return;
  try {
    const u = new URL(raw);
    if (u.protocol === 'https:' && !u.username && !u.password) return u.href;
  } catch {
    return;
  }
}
export function WatchActions({
  entry,
  update,
  changed,
}: {
  entry: Entry;
  update: Save;
  changed?: (state: WatchState) => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, note] = useState('');
  const meta = entry.watch;
  if (!meta || entry.archived) return null;
  const pdf = link(entry.links.find((l) => l.label === 'PDF en accès libre')?.url);
  async function move(to: WatchState) {
    if (!meta || busy) return;
    setBusy(true);
    note('');
    try {
      await update({
        ...entry,
        watch: { ...meta, state: to },
        reading: to === 'saved' ? entry.reading || 'queue' : entry.reading,
      });
      changed?.(to);
    } catch (e) {
      note(e instanceof Error ? e.message : 'Impossible de classer cet article.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="watch-actions">
      {meta.state !== 'saved' && (
        <button className="solid" disabled={busy} onClick={() => void move('saved')}>
          <BookmarkPlus />
          Garder
        </button>
      )}
      {meta.state !== 'later' && (
        <button disabled={busy} onClick={() => void move('later')}>
          <Clock />
          Plus tard
        </button>
      )}
      {meta.state !== 'dismissed' && (
        <button disabled={busy} onClick={() => void move('dismissed')}>
          <X />
          Écarter
        </button>
      )}
      {meta.state !== 'inbox' && (
        <button disabled={busy} onClick={() => void move('inbox')}>
          <ArchiveRestore />
          Remettre à trier
        </button>
      )}
      {pdf && (
        <a href={pdf} target="_blank" rel="noopener noreferrer">
          <FileText />
          PDF libre
        </a>
      )}
      <a href={'https://doi.org/' + meta.doi} target="_blank" rel="noopener noreferrer">
        <ExternalLink />
        Voir l’article
      </a>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
export function WatchDetail({ entry, update }: { entry: Entry; update: Save }) {
  const meta = entry.watch;
  if (!meta || entry.archived) return null;
  return (
    <section className="watch-detail">
      <div className="eyebrow">
        Veille du {stamp(meta.week)} · {choices[meta.state]}
      </div>
      <p>{meta.reason}</p>
      <small>
        {meta.venue} · {stamp(meta.date)} ·{' '}
        {meta.basis === 'full' ? 'Texte intégral consulté' : 'Fiche fondée sur le résumé'}
      </small>
      <WatchActions entry={entry} update={update} />
    </section>
  );
}
export default function Watch({
  entries,
  go,
  update,
  tab,
  setTab,
}: {
  entries: Entry[];
  go: (id: string) => void;
  update: Save;
  tab: WatchState;
  setTab: (t: WatchState) => void;
}) {
  const [query, search] = useState(''),
    [week, filter] = useState(''),
    [theme, byTheme] = useState(''),
    [feedback, tell] = useState('');
  const [run, setRun] = useState<{ run_day: string; added: number } | null>(null);
  useEffect(() => {
    let alive = true;
    void lastWatch()
      .then((x) => {
        if (alive) setRun(x);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  const pool = entries.filter((v) => !!v.watch && !v.archived);
  const weeks = Array.from(new Set(pool.map((v) => v.watch!.week)))
    .sort()
    .reverse();
  const topics = Array.from(new Set(pool.map((v) => v.domain).filter(Boolean))).sort((a, b) =>
    a.localeCompare(b, 'fr'),
  );
  const terms = clean(query).trim().split(/\s+/);
  const filtered = pool.filter((v) => {
    if ((week && v.watch!.week !== week) || (theme && theme !== v.domain)) return false;
    const text = clean(
      [
        v.title,
        v.authors,
        v.summary,
        v.notes,
        v.domain,
        v.watch!.doi,
        v.watch!.venue,
        v.watch!.reason,
        ...v.tags,
      ].join(' '),
    );
    return terms.every((t) => text.includes(t));
  });
  const results = filtered
    .filter((v) => v.watch!.state === tab)
    .sort(
      (a, b) =>
        b.watch!.week.localeCompare(a.watch!.week) ||
        b.watch!.date.localeCompare(a.watch!.date) ||
        a.title.localeCompare(b.title),
    );
  return (
    <section className="watch" aria-label="Veille scientifique">
      <div className="watch-info">
        <CalendarDays aria-hidden />
        <div>
          <strong>
            {run
              ? 'Dernière recherche le ' +
                stamp(run.run_day) +
                ' · ' +
                run.added +
                (run.added === 1 ? ' nouveauté' : ' nouveautés')
              : 'Recherche le lundi matin'}
          </strong>
          <p>
            Garde les articles utiles pour les ajouter à tes fiches. Tu peux retrouver les autres dans «
            Plus tard » ou « Écartés ».
          </p>
        </div>
      </div>
      <div className="watch-tabs" aria-label="Classement">
        {tabs.map((t) => (
          <button
            key={t}
            aria-pressed={tab === t}
            onClick={() => {
              setTab(t);
              tell('');
            }}
          >
            {choices[t]} <span>{filtered.filter((v) => v.watch!.state === t).length}</span>
          </button>
        ))}
      </div>
      <div className="tools">
        <label className="find">
          <Search />
          <input
            type="search"
            aria-label="Rechercher dans la veille"
            placeholder="Titre, revue, auteur, DOI…"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <select aria-label="Date de la veille" value={week} onChange={(e) => filter(e.target.value)}>
          <option value="">Toutes les dates</option>
          {weeks.map((d) => (
            <option value={d} key={d}>
              {stamp(d)}
            </option>
          ))}
        </select>
        <select aria-label="Thème de la veille" value={theme} onChange={(e) => byTheme(e.target.value)}>
          <option value="">Tous les thèmes</option>
          {topics.map((t) => (
            <option value={t} key={t}>
              {t}
            </option>
          ))}
        </select>
      </div>
      <div role="status" className="watch-result">
        {feedback && (
          <>
            <Check />
            {feedback}
          </>
        )}
      </div>
      {results.map((v) => {
        const m = v.watch!;
        return (
          <article className="watch-card" key={v.id}>
            <div className="watch-line">
              <span>{v.domain}</span>
              <span>Veille du {stamp(m.week)}</span>
            </div>
            <h2>
              <button onClick={() => go(v.id)}>{v.title}</button>
            </h2>
            <div className="watch-by">
              {v.authors} · {m.venue} · {stamp(m.date)}
            </div>
            <p>{v.summary}</p>
            <p className="watch-reason">
              <strong>Intérêt pour ta recherche</strong> {m.reason}
            </p>
            <div className="watch-open">
              <button onClick={() => go(v.id)}>Lire la fiche</button>
              <span>{m.basis === 'full' ? 'Texte intégral consulté' : 'D’après le résumé'}</span>
            </div>
            <WatchActions
              entry={v}
              update={update}
              changed={(s) =>
                tell(
                  s === 'saved'
                    ? 'Article ajouté à tes fiches.'
                    : 'Article déplacé dans « ' + choices[s] + ' ».',
                )
              }
            />
          </article>
        );
      })}
      {!results.length && (
        <div className="empty">
          <Inbox />
          <h2>
            {query || week || theme
              ? 'Aucun résultat'
              : tab === 'inbox'
                ? 'Rien à trier pour le moment'
                : 'Aucun article ici'}
          </h2>
          {query || week || theme ? (
            <button
              className="basic"
              onClick={() => {
                search('');
                filter('');
                byTheme('');
              }}
            >
              Effacer les filtres
            </button>
          ) : (
            <p>La prochaine sélection apparaîtra dans « À trier » le lundi matin.</p>
          )}
        </div>
      )}
    </section>
  );
}
