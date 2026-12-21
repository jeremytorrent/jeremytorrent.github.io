import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Check, Copy, FilePlus, Network, Search, X } from 'lucide-react';
import type { Entry } from './types';
import type { Discovery } from './discovery';
import { doiKey, duplicateIndex, searchCrossref, type Metadata } from './references';
import './research.css';

type Props = {
  discovery: Discovery;
  items: Entry[];
  allItems: Entry[];
  question: string;
  submit: (question: string) => void;
  go: (id: string) => void;
  map: (id: string) => void;
  save: (label: string, items: Entry[], body: string) => void;
  importDois: (dois: string) => void;
};

const examples = [
  'Comment les entraîneurs attribuent-ils les opportunités de développement aux athlètes en situation d’incertitude ?',
  'Les indicateurs de performance changent-ils les choix des fédérations sportives ?',
  'Comment le transfert universitaire influence-t-il le temps de jeu en NCAA ?',
];
const doi = (e: Metadata) => e.links.map((l) => doiKey(l.url)).find(Boolean) ?? '';
const byline = (e: Metadata) => [e.authors, e.year].filter(Boolean).join(' · ');
function journal(e: Entry) {
  if (e.paper?.venue || e.watch?.venue) return e.paper?.venue || e.watch?.venue;
  // Only use a bibliographic line from imported metadata. Do not copy private prose.
  const first = e.body
    .split(/^## Notice d’origine\s+/m)[1]
    ?.split('\n')[0]
    ?.trim();
  return first &&
    first.length < 240 &&
    /^[^#<>]+, \d+(?:\([^)]*\))?(?:, [\w.:–—-]+)?$/.test(first) &&
    !/https?:|www\./i.test(first)
    ? first
    : '';
}
function citation(e: Entry) {
  const clean = (s: string) =>
    s
      .replace(/(?:https?:\/\/|www\.)\S+/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
  const author = [clean(e.authors), e.year && '(' + clean(e.year) + ')'].filter(Boolean).join(' ');
  const pieces = [author, clean(e.title), clean(journal(e) ?? '')]
    .filter(Boolean)
    .map((part) => (/[.!?…]$/.test(part) ? part : part + '.'));
  const key = doi(e);
  if (key) pieces.push('https://doi.org/' + key);
  return pieces.join(' ');
}
function CrossrefPanel({
  items,
  question,
  importDois,
}: Pick<Props, 'items' | 'question' | 'importDois'>) {
  const [text, type] = useState(question.slice(0, 500));
  const [found, show] = useState<Metadata[]>();
  const [checked, select] = useState<string[]>([]);
  const [busy, wait] = useState(false);
  const [error, alert] = useState('');
  const controller = useRef<AbortController | null>(null);
  const index = useMemo(() => (found ? duplicateIndex(items) : null), [items, found]);
  const fresh = found?.filter((e) => !index?.find(e));
  const chosen = fresh?.map(doi).filter((d) => checked.includes(d)) ?? [];
  useEffect(
    () => () => {
      controller.current?.abort();
      controller.current = null;
    },
    [],
  );
  async function run() {
    if (!text.trim() || busy) return;
    const job = new AbortController();
    controller.current = job;
    const timer = window.setTimeout(() => job.abort(), 16000);
    wait(true);
    alert('');
    select([]);
    show(undefined);
    try {
      const matches = await searchCrossref(text, job.signal);
      if (controller.current === job) show(matches);
    } catch {
      if (controller.current === job)
        alert(
          'Crossref ne répond pas. Tu peux relancer la recherche ou continuer dans ta bibliothèque.',
        );
    } finally {
      window.clearTimeout(timer);
      if (controller.current === job) controller.current = null;
      wait(false);
    }
  }
  return (
    <details className="rq-outside">
      <summary>Élargir la recherche à Crossref</summary>
      <p>
        Seul le texte ci-dessous sera envoyé à Crossref. Pour les publications anglophones, essaie
        quelques mots-clés en anglais.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run();
        }}
      >
        <input
          type="text"
          aria-label="Recherche à envoyer à Crossref"
          value={text}
          maxLength={500}
          disabled={busy}
          onChange={(e) => {
            type(e.target.value);
            show(undefined);
            select([]);
            alert('');
          }}
        />
        <button className="basic" type="submit" disabled={!text.trim() || busy}>
          {busy ? 'Recherche…' : 'Interroger Crossref'}
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {fresh && found && (
        <>
          <p role="status">
            {found.length === 0
              ? 'Aucun résultat. Essaie une autre formulation.'
              : fresh.length === 0
                ? 'Toutes les références proposées figurent déjà dans ta bibliothèque.'
                : `${fresh.length} référence${fresh.length !== 1 ? 's' : ''} hors de ta bibliothèque sur ${found.length}. Vérifie les titres avant l’import.`}
          </p>
          {fresh.length > 0 && (
            <div className="rq-external">
              {fresh.map((e) => {
                const id = doi(e);
                return (
                  <div key={id}>
                    <label>
                      <input
                        type="checkbox"
                        checked={checked.includes(id)}
                        onChange={(ev) =>
                          select(ev.target.checked ? [...checked, id] : checked.filter((x) => x !== id))
                        }
                      />
                      <span>
                        {e.title}
                        <small>{[byline(e), e.body].filter(Boolean).join(' · ')}</small>
                      </span>
                    </label>
                    <a href={'https://doi.org/' + id} rel="noopener noreferrer" target="_blank">
                      {id}
                    </a>
                  </div>
                );
              })}
            </div>
          )}
          {fresh.length > 0 && (
            <button
              type="button"
              className="solid"
              disabled={!chosen.length}
              onClick={() => importDois(chosen.join('\n'))}
            >
              Préparer l’import ({chosen.length})
            </button>
          )}
        </>
      )}
    </details>
  );
}

// Changing the submitted question starts a new search. Merely restoring a
// hidden Activity (e.g. returning from an article) keeps the current session.
export default function Research(props: Props) {
  return <QuestionSession key={props.question} {...props} />;
}

function QuestionSession({
  items,
  allItems,
  discovery,
  question,
  submit,
  go,
  map,
  save,
  importDois,
}: Props) {
  const [draft, write] = useState(question);
  const [area, filter] = useState('');
  const [from, since] = useState('');
  const [limit, setLimit] = useState(10);
  const [chosen, keep] = useState<Set<string>>(new Set());
  const [selectionOnly, narrow] = useState(false);
  const [notice, say] = useState('');
  const [manual, copyManually] = useState('');

  const all = useMemo(
    () => (question ? discovery.search(question, items.length) : []),
    [discovery, question, items.length],
  );
  const domains = [...new Set(all.map((m) => m.item.domain).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'fr'),
  );
  const picked = all.filter((m) => chosen.has(m.item.id));
  const onlyPicked = selectionOnly && picked.length > 0;
  const results = onlyPicked
    ? picked
    : all.filter(
        ({ item }) =>
          (!area || item.domain === area) &&
          (!from || (!!item.year && Number(item.year) >= Number(from))),
      );
  const page = results.slice(0, onlyPicked ? results.length : limit);
  const bibliography = (picked.length ? picked : page).map((m) => m.item);
  const list = bibliography.map((item, i) => i + 1 + '. ' + citation(item)).join('\n\n');

  function resetCopy() {
    say('');
    copyManually('');
  }
  function toggle(id: string) {
    const ids = new Set(chosen);
    if (ids.has(id)) ids.delete(id);
    else ids.add(id);
    if (!ids.size) narrow(false);
    keep(ids);
    resetCopy();
  }
  async function copy(value: string, message: string) {
    try {
      await navigator.clipboard.writeText(value);
      say(message);
      copyManually('');
    } catch {
      say('Sélectionne le texte pour le copier.');
      copyManually(value);
    }
  }
  return (
    <section className="rq" aria-label="Question de recherche">
      <form
        className="rq-query"
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.trim()) submit(draft.trim());
        }}
      >
        <label htmlFor="rq-text">Quelle est ta question de recherche ?</label>
        <textarea
          id="rq-text"
          value={draft}
          rows={3}
          maxLength={1500}
          placeholder="Pose ta question en français ou en anglais…"
          onChange={(e) => write(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') e.currentTarget.form?.requestSubmit();
          }}
        />
        <div className="rq-flex">
          <small>Recherche dans tes fiches, sans appel à l’API OpenAI.</small>
          <button className="solid" disabled={!draft.trim()} type="submit">
            <Search /> Trouver des références
          </button>
        </div>
      </form>
      {!question ? (
        <div className="rq-samples">
          <h2>Exemples de questions</h2>
          {examples.map((example) => (
            <button
              key={example}
              onClick={() => {
                write(example);
                submit(example);
              }}
            >
              <Search />
              {example}
            </button>
          ))}
        </div>
      ) : (
        <>
          {draft.trim() !== question && (
            <p className="rq-help">Résultats de la recherche précédente pour « {question} »</p>
          )}
          <div className="rq-flex rq-filter">
            <h2>Dans ma bibliothèque</h2>
            <div className="rq-controls">
              <select
                aria-label="Limiter au domaine"
                value={area}
                disabled={onlyPicked}
                onChange={(e) => {
                  filter(e.target.value);
                  setLimit(10);
                  resetCopy();
                }}
              >
                <option value="">Tous les domaines</option>
                {domains.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
              <input
                type="text"
                inputMode="numeric"
                placeholder="Depuis…"
                aria-label="Année minimale"
                maxLength={4}
                value={from}
                disabled={onlyPicked}
                onChange={(e) => {
                  since(e.target.value.replace(/\D/g, ''));
                  setLimit(10);
                  resetCopy();
                }}
              />
            </div>
          </div>
          <p className="rq-help" role="status">
            {results.length === 0
              ? 'Aucune correspondance. Essaie un autre terme ou élargis les filtres.'
              : onlyPicked
                ? 'Ta sélection pour cette question.'
                : `${page.length} sur ${results.length} référence${results.length !== 1 ? 's' : ''}, par pertinence. Les termes sous chaque titre expliquent le rapprochement.`}
          </p>
          {(page.length > 0 || picked.length > 0) && (
            <div className="rq-export">
              <div className="rq-controls">
                <button className="basic" onClick={() => save(question, bibliography, list)}>
                  <FilePlus />
                  Créer une bibliographie ({bibliography.length})
                </button>
                <button className="text-action" onClick={() => void copy(list, 'Liste copiée.')}>
                  {' '}
                  <Copy />
                  Copier la liste
                </button>
                {bibliography.some(doi) && (
                  <button
                    className="text-action"
                    onClick={() =>
                      void copy(bibliography.map(doi).filter(Boolean).join('\n'), 'DOI copiés.')
                    }
                  >
                    Copier les DOI
                  </button>
                )}
              </div>
              {picked.length ? (
                <div className="rq-controls">
                  <button
                    className="text-action"
                    aria-pressed={selectionOnly}
                    onClick={() => narrow(!selectionOnly)}
                  >
                    {selectionOnly ? 'Tous les résultats' : 'Voir ma sélection (' + picked.length + ')'}
                  </button>
                  <button
                    className="text-action"
                    onClick={() => {
                      keep(new Set());
                      narrow(false);
                      say('');
                      copyManually('');
                    }}
                  >
                    <X />
                    Tout désélectionner
                  </button>
                </div>
              ) : (
                <small>
                  La liste reprend les résultats affichés. Tu peux aussi choisir les références une par
                  une.
                </small>
              )}
              {notice && <p role="status">{notice}</p>}
              {manual && (
                <textarea
                  readOnly
                  aria-label="Liste à copier"
                  onFocus={(e) => e.target.select()}
                  value={manual}
                  rows={4}
                />
              )}
            </div>
          )}
          <ol className="rq-list">
            {page.map(({ item, reasons }, i) => (
              <li key={item.id}>
                <span className="rq-index" aria-hidden="true">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <div>
                  <div className="eyebrow">{[item.domain, item.year].filter(Boolean).join(' · ')}</div>
                  <button className="rq-title" onClick={() => go(item.id)}>
                    {item.title}
                  </button>
                  {item.authors && <div className="rq-author">{item.authors}</div>}
                  {journal(item) && (
                    <div className="rq-author">
                      <i>{journal(item)}</i>
                    </div>
                  )}
                  <div className="rq-reasons">
                    {reasons.map((r) => (
                      <span key={r}>{r}</span>
                    ))}
                  </div>
                  <div className="rq-controls">
                    <button className="text-action" onClick={() => go(item.id)}>
                      <BookOpen />
                      Lire la fiche
                    </button>
                    <button className="text-action" onClick={() => map(item.id)}>
                      <Network />
                      Voir les liens
                    </button>
                    <button
                      className="basic"
                      aria-pressed={chosen.has(item.id)}
                      onClick={() => toggle(item.id)}
                    >
                      {chosen.has(item.id) ? (
                        <>
                          <Check />
                          Retirer de la liste
                        </>
                      ) : (
                        'Sélectionner'
                      )}
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ol>
          {!onlyPicked && page.length < results.length && (
            <button
              className="basic rq-more"
              onClick={() => {
                setLimit(limit + 10);
                resetCopy();
              }}
            >
              Afficher {Math.min(10, results.length - page.length)} de plus
            </button>
          )}
        </>
      )}
      <CrossrefPanel items={allItems} question={question} importDois={importDois} />
    </section>
  );
}
