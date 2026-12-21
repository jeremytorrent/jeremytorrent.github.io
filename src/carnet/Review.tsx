import { useEffect, useRef, useState } from 'react';
import { BookOpen, CalendarDays, Check, CheckCheck, RefreshCw } from 'lucide-react';
import type { Entry } from './types';
import './study.css';

type Props = {
  items: Entry[];
  go: (id: string) => void;
  update: (item: Entry) => Promise<void>;
};

const intervals = [1, 3, 7, 14, 30, 60, 90];

// Calendar days stay local, including on a change to or from summer time.
function dayKey(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
}

function nextReview(card: Entry, known: boolean, now = new Date()) {
  const current = card.review?.level ?? 0;
  const level = known ? Math.min(intervals.length - 1, current + 1) : 0;
  const due = new Date(now.getFullYear(), now.getMonth(), now.getDate() + intervals[level]!, 12);
  return { level, last: dayKey(now), due: dayKey(due) };
}

function ready(card: Entry) {
  return !card.archived && !!card.question.trim() && !!card.answer.trim();
}

export function dueCount(items: Entry[]) {
  const day = dayKey(new Date());
  return items.filter((card) => ready(card) && (!card.review || card.review.due <= day)).length;
}

export default function Review({ items, go, update }: Props) {
  const [domain, setDomain] = useState('');
  const [practice, setPractice] = useState(false);
  const [day, setDay] = useState(() => dayKey(new Date()));
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    const tick = () => setDay(dayKey(new Date()));
    const timer = window.setInterval(tick, 60000);
    window.addEventListener('focus', tick);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', tick);
    };
  }, []);
  const cards = items.filter(ready);
  if (!cards.length)
    return (
      <section className="empty">
        <BookOpen />
        <h2>Aucune question pour le moment</h2>
        <p>Ajoute une question et sa réponse dans une fiche.</p>
      </section>
    );
  const domains = [...new Set(cards.map((c) => c.domain))].sort((a, b) => a.localeCompare(b, 'fr'));
  const pool = cards.filter((c) => !domain || c.domain === domain.slice(1));
  const due = pool
    .filter((c) => !c.review || c.review.due <= day)
    .sort((a, b) => (a.review?.due ?? day).localeCompare(b.review?.due ?? day));
  const next = pool
    .map((c) => c.review?.due ?? '')
    .filter((d) => d > day)
    .sort()[0];
  return (
    <section className="study" aria-label="Révisions">
      <div className="study-tools tools">
        <div className="study-mode" role="group" aria-label="Séance">
          <button disabled={saving} aria-pressed={!practice} onClick={() => setPractice(false)}>
            Aujourd’hui <span>{due.length}</span>
          </button>
          <button disabled={saving} aria-pressed={practice} onClick={() => setPractice(true)}>
            Toutes <span>{pool.length}</span>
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
      </div>
      <p className="study-caption">
        {practice
          ? 'Entraînement libre, sans modifier les dates de révision.'
          : 'Réponds de mémoire, puis choisis quand revoir la fiche.'}
      </p>
      <Session
        key={JSON.stringify([practice, domain, day])}
        items={practice ? pool : due}
        practice={practice}
        go={go}
        update={update}
        saving={saving}
        setSaving={setSaving}
        startPractice={() => setPractice(true)}
      />
      {next && (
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
  go,
  update,
  practice,
  saving,
  setSaving,
  startPractice,
}: Props & {
  practice: boolean;
  saving: boolean;
  setSaving: (busy: boolean) => void;
  startPractice: () => void;
}) {
  const [done, setDone] = useState<string[]>([]);
  const [revealed, setRevealed] = useState('');
  const [error, setError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const moveFocus = useRef(false);
  const seen = new Set(done);
  const remaining = items.filter((c) => !seen.has(c.id));
  const card = remaining[0];
  const total = done.length + remaining.length;
  const shown = card && revealed === card.id;
  useEffect(() => {
    if (moveFocus.current) {
      heading.current?.focus();
      moveFocus.current = false;
    }
  }, [done]);
  async function grade(known: boolean) {
    if (!card || !shown || saving) return;
    setError('');
    setSaving(true);
    try {
      if (!practice) await update({ ...card, review: nextReview(card, known) });
      moveFocus.current = true;
      setRevealed('');
      setDone((ids) => [...ids, card.id]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Enregistrement impossible. Réessaie dans un instant.');
    } finally {
      setSaving(false);
    }
  }
  if (!card)
    return (
      <div className="quiz study-finish">
        <CheckCheck aria-hidden="true" />
        <h2 tabIndex={-1} ref={heading}>
          {done.length ? 'Révision terminée' : 'Tu es à jour'}
        </h2>
        {done.length > 0 && (
          <p>
            {done.length} {done.length === 1 ? 'fiche révisée' : 'fiches révisées'} dans cette séance.
          </p>
        )}
        {practice ? (
          <button
            className="basic"
            onClick={() => {
              moveFocus.current = true;
              setDone([]);
            }}
          >
            Recommencer
          </button>
        ) : (
          <button className="basic" onClick={startPractice}>
            Réviser toutes les fiches
          </button>
        )}
      </div>
    );
  const days = intervals[nextReview(card, true).level];
  return (
    <div className="quiz study-card" aria-busy={saving}>
      <div className="study-header">
        <span className="eyebrow">
          Question {done.length + 1} sur {total}
        </span>
        {card.domain && <span>{card.domain}</span>}
      </div>
      <progress aria-label="Questions terminées" value={done.length} max={total} />
      <h2 ref={heading} tabIndex={-1}>
        {card.question}
      </h2>
      {!shown ? (
        <button className="solid" onClick={() => setRevealed(card.id)}>
          Voir la réponse
        </button>
      ) : (
        <>
          <div className="study-answer" role="status">
            <span className="eyebrow">Réponse</span>
            <p>{card.answer}</p>
            <button className="text-action" disabled={saving} onClick={() => go(card.id)}>
              <BookOpen aria-hidden="true" />
              {card.title}
            </button>
          </div>
          {error && (
            <p role="alert" className="warning">
              {error}
            </p>
          )}
          {practice ? (
            <button className="solid" onClick={() => void grade(true)}>
              {remaining.length === 1 ? 'Terminer' : 'Question suivante'}
            </button>
          ) : (
            <div className="study-grade">
              <button className="basic" disabled={saving} onClick={() => void grade(false)}>
                <span>
                  <RefreshCw aria-hidden="true" />À revoir
                </span>
                <small>Demain</small>
              </button>
              <button className="solid" disabled={saving} onClick={() => void grade(true)}>
                <span>
                  <Check aria-hidden="true" />
                  Compris
                </span>
                <small>Dans {days} jours</small>
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
