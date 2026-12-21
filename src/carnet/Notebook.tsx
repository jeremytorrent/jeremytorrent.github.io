import { useEffect, useRef, useState } from 'react';
import { Bold, Heading2, CalendarDays, Maximize2, Minimize2, Quote, X } from 'lucide-react';
import { useDialogHistory } from './navigation';
import type { Entry } from './types';

type Props = { item: Entry; update: (entry: Entry) => Promise<void>; close: () => void };
const limit = 150000;
const timestamp = () =>
  new Date().toLocaleString('fr-CH', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

export default function Notebook({ item, update, close }: Props) {
  const modal = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const lock = useRef(false);
  const [text, write] = useState(item.notes);
  const [saved, confirmSave] = useState(item.notes);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [expanded, expand] = useState(false);
  const [composing, compose] = useState(false);
  const dirty = saved !== text;
  const words = text.match(/\S+/gu)?.length ?? 0;
  const emptying = dirty && saved.trim() && !text.trim();

  useDialogHistory(modal);
  useEffect(() => {
    const dialog = modal.current!;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.showModal();
    const editor = input.current!;
    editor.focus();
    editor.setSelectionRange(editor.value.length, editor.value.length);
    editor.scrollTop = editor.scrollHeight;
    return () => {
      dialog.close();
      document.body.style.overflow = overflow;
    };
  }, []);

  useEffect(() => {
    if (!dirty && !saving) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, saving]);

  async function save() {
    if (lock.current || !dirty || composing) return;
    if (saved !== item.notes) {
      setError(
        'La note a changé depuis son ouverture. Copie ton texte avant d’actualiser la bibliothèque.',
      );
      return;
    }
    if (emptying && !window.confirm('Effacer le contenu de tes notes sur cette fiche ?')) return;
    lock.current = true;
    setSaving(true);
    setError('');
    try {
      await update({ ...item, notes: text });
      confirmSave(text);
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Vérifie ta connexion.';
      setError(
        'Notes non enregistrées. ' +
          message +
          ' Copie ton texte avant de quitter ou d’actualiser la page.',
      );
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }

  useEffect(() => {
    if (!dirty || saving || error || emptying || composing) return;
    const timeout = window.setTimeout(() => void save(), 1800);
    return () => window.clearTimeout(timeout);
  }, [text, dirty, saving, error, emptying, composing, item]);

  function dismiss() {
    if (lock.current) return;
    if (dirty && !window.confirm('Fermer sans enregistrer les dernières modifications ?')) return;
    close();
  }

  function insert(kind: 'title' | 'bold' | 'date' | 'quote') {
    const field = input.current!;
    const a = field.selectionStart,
      b = field.selectionEnd;
    const selected = text.slice(a, b);
    const line = a && text.charAt(a - 1) !== '\n' ? '\n' : '';
    const formats = {
      title: [line + '## ', selected || 'Titre', '\n'],
      bold: ['**', selected || 'texte', '**'],
      date: [line + timestamp() + '\n', selected, ''],
      quote: ['« ', selected || 'citation', ' » (p. …)'],
    };
    const [prefix, inside, suffix] = formats[kind];
    const value = text.slice(0, a) + prefix + inside + suffix + text.slice(b);
    if (value.length > limit) return;
    write(value);
    const start = a + prefix.length;
    const page = kind === 'quote' && selected;
    const cursor = page ? start + inside.length + suffix.indexOf('…') : start;
    requestAnimationFrame(() => {
      field.focus();
      field.setSelectionRange(cursor, cursor + (page ? 1 : inside.length));
    });
  }

  return (
    <dialog
      ref={modal}
      className={'rd-notebook' + (expanded ? ' expanded' : '')}
      aria-labelledby="notebook-heading"
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
      onKeyDown={(e) => {
        if (!(e.ctrlKey || e.metaKey) || e.nativeEvent.isComposing) return;
        if (e.key.toLowerCase() === 's') {
          e.preventDefault();
          void save();
        }
        if (e.key.toLowerCase() === 'b' && e.target === input.current) {
          e.preventDefault();
          insert('bold');
        }
      }}
    >
      <header>
        <div>
          <strong id="notebook-heading">Notes personnelles</strong>
          <span title={item.title}>{item.title}</span>
        </div>
        <button
          type="button"
          onClick={() => expand(!expanded)}
          aria-label={expanded ? 'Réduire' : 'Plein écran'}
          title={expanded ? 'Réduire' : 'Plein écran'}
        >
          {expanded ? <Minimize2 /> : <Maximize2 />}
        </button>
        <button type="button" disabled={saving} onClick={dismiss} aria-label="Fermer les notes">
          <X />
        </button>
      </header>
      <div className="nb-tools" role="group" aria-label="Insérer dans les notes">
        <button type="button" onClick={() => insert('title')} title="Sous-titre" aria-label="Sous-titre">
          <Heading2 />
        </button>
        <button type="button" onClick={() => insert('bold')} title="Gras" aria-label="Gras">
          <Bold />
        </button>
        <button type="button" onClick={() => insert('quote')} title="Citation et page">
          <Quote />
          <span>Citation</span>
        </button>
        <button type="button" onClick={() => insert('date')} title="Date et heure">
          <CalendarDays />
          <span>Date</span>
        </button>
      </div>
      <textarea
        ref={input}
        name="notes"
        aria-label="Mes notes personnelles"
        value={text}
        maxLength={limit}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        onCompositionStart={() => compose(true)}
        onCompositionEnd={() => compose(false)}
        onChange={(e) => write(e.currentTarget.value)}
        placeholder="Écris librement ici. Tu peux noter une idée, une citation avec sa page, une critique ou une piste pour ta thèse."
      />
      {error && (
        <div role="alert">
          {error}{' '}
          <button
            type="button"
            onClick={() => {
              input.current?.focus();
              input.current?.select();
            }}
          >
            Sélectionner tout
          </button>
        </div>
      )}
      <footer>
        <div>
          <small>
            {words.toLocaleString('fr-CH')} mot{words === 1 ? '' : 's'}
            {text.length >= limit - 5000 ? ' · ' + (limit - text.length) + ' caractères restants' : ''}
          </small>
          <span role="status">
            {saving
              ? 'Enregistrement…'
              : error
                ? 'Échec de l’enregistrement'
                : emptying
                  ? 'Effacement à confirmer'
                  : dirty
                    ? 'Modifications en cours'
                    : saved
                      ? 'Notes enregistrées'
                      : 'Enregistrement automatique'}
          </span>
        </div>
        <button
          type="button"
          className="nb-save"
          onClick={() => void save()}
          disabled={!dirty || saving || composing}
          title="Enregistrer maintenant (Ctrl ou ⌘ + S)"
        >
          {error ? 'Réessayer' : 'Enregistrer'}
        </button>
      </footer>
    </dialog>
  );
}
