import { useEffect, useRef, useState } from 'react';
import { ArrowRight, BookOpen, CalendarDays, CheckCheck } from 'lucide-react';
import { questionsFor, type Recall } from './questions';
import type { Entry } from './types';
import './study.css';

type Props = {
  items: Entry[];
  go: (id: string) => void;
  update: (item: Entry) => Promise<void>;
};

const intervals = [1, 3, 7, 14, 30, 60, 90];
const grades = ['À reprendre', 'Avec de l’aide', 'Je peux l’expliquer'] as const;
type Grade = (typeof grades)[number];

function dayKey(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
}

function schedule(card: Entry, grade: Grade, now = new Date()) {
  const current = card.review?.level ?? 0;
  const level =
    grade === grades[0]
      ? 0
      : grade === grades[1]
        ? Math.max(0, current - 1)
        : Math.min(intervals.length - 1, current + 1);
  const days = Math.max(grade === grades[1] ? 2 : 1, intervals[level] ?? 1);
  // Use local calendar days, even across a daylight saving change.
  const due = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 12);
  return { days, review: { level, last: dayKey(now), due: dayKey(due) } };
}

function ready(card: Entry) {
  return !card.archived && questionsFor(card).length > 0;
}

export function dueCount(items: Entry[]) {
  const day = dayKey(new Date());
  return items.filter((card) => (!card.review || card.review.due <= day) && ready(card)).length;
}

// Draw once per round. Background imports and changes to an entry's updated date
// must never move a question while the reader is working on it.
function draw(pool: Entry[], size: number, practice: boolean, avoid: Set<string>) {
  const candidates = [...pool];
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j]!, candidates[i]!];
  }
  candidates.sort((a, b) => {
    const seen = Number(avoid.has(a.id)) - Number(avoid.has(b.id));
    if (seen || practice) return seen;
    // Revisit due cards before introducing new ones. Ties stay shuffled.
    return (a.review?.due ?? '9999').localeCompare(b.review?.due ?? '9999');
  });
  return candidates.slice(0, size).map((c) => c.id);
}

export default function Review({ items, go, update }: Props) {
  const [domain, setDomain] = useState('');
  const [practice, setPractice] = useState(false);
  const [size, setSize] = useState(5);
  const [day, setDay] = useState(() => dayKey(new Date()));
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    const tick = () => setDay(dayKey(new Date()));
    tick();
    const timer = window.setInterval(tick, 60000);
    window.addEventListener('focus', tick);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', tick);
    };
  }, []);
  const cards = items.filter(ready);
  const domains = [...new Set(cards.map((c) => c.domain))].sort((a, b) => a.localeCompare(b, 'fr'));
  const pool = cards.filter((c) => !domain || c.domain === domain.slice(1));
  const due = pool.filter((c) => !c.review || c.review.due <= day);
  const next = pool
    .map((c) => c.review?.due ?? '')
    .filter((d) => d > day)
    .sort()[0];
  if (!cards.length)
    return (
      <section className="empty">
        <BookOpen aria-hidden="true" />
        <h2>Aucune question pour le moment</h2>
        <p>Ajoute une question et sa réponse dans une fiche ou importe un article avec son résumé.</p>
      </section>
    );

  return (
    <section className="study" aria-label="Révisions">
      <div className="study-tools tools">
        <div className="study-mode" role="group" aria-label="Mode de révision">
          <button disabled={saving} aria-pressed={!practice} onClick={() => setPractice(false)}>
            À réviser <span>{due.length}</span>
          </button>
          <button disabled={saving} aria-pressed={practice} onClick={() => setPractice(true)}>
            Libre <span>{pool.length}</span>
          </button>
        </div>
        <select
          aria-label="Domaine à réviser"
          value={domain}
          disabled={saving}
          onChange={(e) => setDomain(e.currentTarget.value)}
        >
          <option value="">Tous les domaines</option>
          {domains.map((d) => (
            <option key={d} value={'d' + d}>
              {d || 'Sans domaine'}
            </option>
          ))}
        </select>
        <select
          aria-label="Nombre de fiches par séance"
          value={size}
          disabled={saving}
          onChange={(e) => setSize(Number(e.currentTarget.value))}
        >
          {[5, 10, 20].map((n) => (
            <option value={n} key={n}>
              {n} fiches
            </option>
          ))}
        </select>
      </div>
      <p className="study-caption">
        {practice
          ? 'Entraînement libre. Tes dates de révision restent inchangées.'
          : 'Les fiches à revoir passent avant les nouvelles. Tu choisis quand les reprendre.'}
      </p>
      <Session
        key={JSON.stringify([practice, domain, size])}
        items={pool}
        eligible={practice ? pool : due}
        size={size}
        practice={practice}
        go={go}
        update={update}
        saving={saving}
        setSaving={setSaving}
        startPractice={() => setPractice(true)}
      />
      {!practice && next && !due.length && (
        <p className="study-next">
          <CalendarDays aria-hidden="true" />
          <span>
            Prochaine révision le{' '}
            <time dateTime={next}>
              {new Date(next + 'T12:00:00').toLocaleDateString('fr-CH', {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })}
            </time>
          </span>
        </p>
      )}
    </section>
  );
}

function Session({
  items,
  eligible,
  size,
  go,
  update,
  practice,
  saving,
  setSaving,
  startPractice,
}: Props & {
  eligible: Entry[];
  size: number;
  practice: boolean;
  saving: boolean;
  setSaving: (busy: boolean) => void;
  startPractice: () => void;
}) {
  const [deck, setDeck] = useState(() => draw(eligible, size, practice, new Set()));
  const [done, setDone] = useState<string[]>([]);
  const [skipped, setSkipped] = useState<string[]>([]);
  const seen = useRef(new Set<string>());
  const focusNext = useRef(false);
  const section = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');
  const byId = new Map(items.map((c) => [c.id, c]));
  const remaining = deck.filter((id) => !done.includes(id) && !skipped.includes(id) && byId.has(id));
  const card = remaining.length ? byId.get(remaining[0]!) : undefined;
  const completed = done.length + skipped.length;
  const total = completed + remaining.length;
  const retry = skipped.filter((id) => eligible.some((c) => c.id === id));

  useEffect(() => {
    if (!focusNext.current) return;
    const heading = section.current?.querySelector('h2');
    heading?.focus({ preventScroll: true });
    section.current?.scrollIntoView({ block: 'nearest' });
    focusNext.current = false;
  }, [card?.id, deck, completed]);

  function restart(ids?: string[]) {
    if (eligible.every((c) => seen.current.has(c.id))) seen.current = new Set(deck);
    setDeck(ids ?? draw(eligible, size, practice, seen.current));
    setDone([]);
    setSkipped([]);
    setError('');
    focusNext.current = true;
  }

  async function advance(result: Grade | 'skip' | 'practice') {
    if (!card || saving) return;
    setError('');
    setSaving(true);
    try {
      if (!practice && result !== 'skip' && result !== 'practice') {
        await update({ ...card, review: schedule(card, result).review });
      }
      seen.current.add(card.id);
      focusNext.current = true;
      if (result === 'skip') setSkipped((ids) => [...ids, card.id]);
      else setDone((ids) => [...ids, card.id]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Enregistrement impossible. Réessaie dans un instant.');
    } finally {
      setSaving(false);
    }
  }

  if (!card) {
    return (
      <div className="quiz study-finish" ref={section}>
        <CheckCheck aria-hidden="true" />
        <h2 tabIndex={-1}>
          {completed ? 'Séance terminée' : eligible.length ? 'Fiches disponibles' : 'Tu es à jour'}
        </h2>
        {completed > 0 && (
          <p>
            {done.length} {done.length === 1 ? 'fiche révisée' : 'fiches révisées'}
            {skipped.length > 0 &&
              ' · ' + skipped.length + (skipped.length === 1 ? ' passée' : ' passées')}
          </p>
        )}
        <div className="actions">
          {retry.length > 0 && (
            <button className="basic" onClick={() => restart(retry)}>
              Reprendre les fiches passées
            </button>
          )}
          {eligible.length > 0 ? (
            <button className="solid" onClick={() => restart()}>
              Nouvelle séance
            </button>
          ) : (
            <button className="basic" onClick={startPractice}>
              Passer en entraînement libre
            </button>
          )}
        </div>
      </div>
    );
  }
  const questions = questionsFor(card);
  const authors = card.authors.split(' · ');
  const byline = [authors.length > 2 ? authors[0] + ' et al.' : card.authors, card.year]
    .filter(Boolean)
    .join(' · ');
  return (
    <div className="quiz study-card" ref={section} aria-busy={saving}>
      <div className="study-header">
        <span className="eyebrow">
          Fiche {completed + 1} sur {total}
        </span>
        <span>{card.domain}</span>
      </div>
      <progress aria-label="Fiches parcourues" value={completed} max={total} />
      <div className="study-reference">
        <button
          className="study-title"
          disabled={saving}
          onClick={() => go(card.id)}
          title="Ouvrir la fiche"
        >
          <BookOpen aria-hidden="true" />
          <span>{card.title}</span>
        </button>
        {byline && <span>{byline}</span>}
      </div>
      <Exercise
        key={card.id}
        card={card}
        position={completed}
        questions={questions}
        practice={practice}
        saving={saving}
        advance={advance}
        last={remaining.length === 1}
      />
      {error && (
        <p role="alert" className="warning">
          {error}
        </p>
      )}
    </div>
  );
}

function Exercise({
  card,
  position,
  questions,
  practice,
  saving,
  advance,
  last,
}: {
  card: Entry;
  position: number;
  questions: Recall[];
  practice: boolean;
  saving: boolean;
  advance: (result: Grade | 'skip' | 'practice') => Promise<void>;
  last: boolean;
}) {
  const [choice, choose] = useState(() => {
    // Rotate applications, close reading and critical reasoning through a round.
    // A question written by the owner or delivered by an analysis comes first.
    if (questions[0]?.kind !== 'Compréhension') return 0;
    const cycle = ['Mise en situation', 'Compréhension', 'Esprit critique'];
    const available = cycle
      .map((kind) => questions.findIndex((q) => q.kind === kind))
      .filter((i) => i >= 0);
    return available[(position + (card.review?.level ?? 0)) % available.length] ?? 0;
  });
  const [responses, setResponses] = useState<Map<string, string>>(() => new Map());
  const [revealed, setRevealed] = useState('');
  const current = questions[choice] ?? questions[0]!;
  const shown = current.question === revealed;
  const response = responses.get(current.question) ?? '';
  const correction = useRef<HTMLDivElement>(null);
  const question = useRef<HTMLHeadingElement>(null);
  const focusAnswer = useRef(false);
  useEffect(() => {
    if (!focusAnswer.current) return;
    (shown ? correction : question).current?.focus();
    focusAnswer.current = false;
  }, [shown]);

  return (
    <>
      {questions.length > 1 ? (
        <div className="study-choices" role="group" aria-label="Type de question">
          {questions.map((q, i) => (
            <button
              key={i}
              disabled={saving}
              aria-pressed={current === q}
              onClick={() => {
                if (current === q) return;
                choose(i);
                setRevealed('');
              }}
            >
              {q.kind}
            </button>
          ))}
        </div>
      ) : (
        <div className="eyebrow">{current.kind}</div>
      )}
      {current.kind === 'Mise en situation' && <p className="study-fiction">Cas fictif</p>}
      <h2 ref={question} tabIndex={-1}>
        {current.question}
      </h2>
      {current.evidence && (
        <details className="study-evidence" key={current.question} open>
          <summary>Extrait à interpréter</summary>
          <blockquote>{current.evidence}</blockquote>
        </details>
      )}
      {!shown ? (
        <label className="study-input">
          Ta réponse <span>(facultatif)</span>
          <textarea
            value={response}
            onChange={(event) => {
              const next = event.currentTarget.value;
              setResponses((all) => new Map(all).set(current.question, next));
            }}
            rows={3}
            autoComplete="off"
            placeholder="Explique l’idée avec tes mots, ici ou à voix haute."
            aria-describedby="study-private"
          />
          <small id="study-private">Ce brouillon disparaît à la fiche suivante.</small>
        </label>
      ) : (
        <div className="study-answer" ref={correction} role="region" aria-label="Corrigé" tabIndex={-1}>
          {response.trim() && (
            <>
              <div className="eyebrow">Ta réponse</div>
              <p>{response}</p>
            </>
          )}
          <div className="eyebrow">
            {current.evidence ? 'Points à vérifier dans ta réponse' : 'Corrigé'}
          </div>
          <p>{current.answer}</p>
        </div>
      )}
      <div className="study-actions">
        <button
          className={shown ? 'text-action' : 'solid'}
          disabled={saving}
          onClick={() => {
            focusAnswer.current = true;
            setRevealed(shown ? '' : current.question);
          }}
        >
          {shown ? 'Reprendre ma réponse' : 'Voir le corrigé'}
        </button>
        <button className="text-action" disabled={saving} onClick={() => void advance('skip')}>
          Passer <ArrowRight aria-hidden="true" />
        </button>
      </div>
      {shown &&
        (practice ? (
          <button className="solid" disabled={saving} onClick={() => void advance('practice')}>
            {last ? 'Terminer' : 'Fiche suivante'}
          </button>
        ) : (
          <fieldset className="study-grading" disabled={saving}>
            <legend>Avant de voir le corrigé, pouvais-tu l’expliquer ?</legend>
            <div className="study-grade">
              {grades.map((grade, i) => {
                const { days } = schedule(card, grade);
                return (
                  <button
                    className={i === 2 ? 'solid' : 'basic'}
                    key={grade}
                    onClick={() => void advance(grade)}
                  >
                    <span>{grade}</span>
                    <small>{days === 1 ? 'Demain' : 'Dans ' + days + ' jours'}</small>
                  </button>
                );
              })}
            </div>
          </fieldset>
        ))}
    </>
  );
}
