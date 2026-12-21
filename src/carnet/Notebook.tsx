import { displayTitle } from './types.ts';
import { useEffect, useRef, useState } from 'react';
import { Bold, Heading2, CalendarDays, Maximize2, Minimize2, Quote, X } from 'lucide-react';
import { useDialogHistory } from './navigation';
import type { Entry } from './types';

type Props = { item: Entry; update: (entry: Entry) => Promise<void>; close: () => void };
const limit = 150000;
const timestamp = () =>
  new Date().toLocaleString('en-US', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: 'numeric',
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
        'These notes changed after you opened them. Copy your text before refreshing the library.',
      );
      return;
    }
    if (emptying && !window.confirm('Clear all your notes on this card?')) return;
    lock.current = true;
    setSaving(true);
    setError('');
    try {
      await update({ ...item, notes: text });
      confirmSave(text);
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Check your connection.';
      setError(
        'Couldn’t save your notes. ' +
          message +
          ' Copy your text before leaving or refreshing this page.',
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
    if (dirty && !window.confirm('Close without saving your latest changes?')) return;
    close();
  }

  function insert(kind: 'title' | 'bold' | 'date' | 'quote') {
    const field = input.current!;
    const a = field.selectionStart,
      b = field.selectionEnd;
    const selected = text.slice(a, b);
    const line = a && text.charAt(a - 1) !== '\n' ? '\n' : '';
    const formats = {
      title: [line + '## ', selected || 'Subheading', '\n'],
      bold: ['**', selected || 'text', '**'],
      date: [line + timestamp() + '\n', selected, ''],
      quote: ['“', selected || 'quote', '” (p. …)'],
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
          <strong id="notebook-heading">Personal notes</strong>
          <span title={displayTitle(item)}>{displayTitle(item)}</span>
        </div>
        <button
          type="button"
          onClick={() => expand(!expanded)}
          aria-label={expanded ? 'Exit full screen' : 'Full screen'}
          title={expanded ? 'Exit full screen' : 'Full screen'}
        >
          {expanded ? <Minimize2 /> : <Maximize2 />}
        </button>
        <button type="button" disabled={saving} onClick={dismiss} aria-label="Close notes">
          <X />
        </button>
      </header>
      <div className="nb-tools" role="group" aria-label="Insert into notes">
        <button type="button" onClick={() => insert('title')} title="Subheading" aria-label="Subheading">
          <Heading2 />
        </button>
        <button type="button" onClick={() => insert('bold')} title="Bold" aria-label="Bold">
          <Bold />
        </button>
        <button type="button" onClick={() => insert('quote')} title="Quote and page number">
          <Quote />
          <span>Quote</span>
        </button>
        <button type="button" onClick={() => insert('date')} title="Date and time">
          <CalendarDays />
          <span>Date</span>
        </button>
      </div>
      <textarea
        ref={input}
        name="notes"
        aria-label="My personal notes"
        value={text}
        maxLength={limit}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        onCompositionStart={() => compose(true)}
        onCompositionEnd={() => compose(false)}
        onChange={(e) => write(e.currentTarget.value)}
        placeholder="Jot down an idea, a quote with a page number, a critique, or a possible direction for your dissertation."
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
            Select all
          </button>
        </div>
      )}
      <footer>
        <div>
          <small>
            {words.toLocaleString('en-US')} word{words === 1 ? '' : 's'}
            {text.length >= limit - 5000
              ? ' · ' +
                (limit - text.length).toLocaleString('en-US') +
                (limit - text.length === 1 ? ' character left' : ' characters left')
              : ''}
          </small>
          <span role="status">
            {saving
              ? 'Saving…'
              : error
                ? 'Save failed'
                : emptying
                  ? 'Confirm to clear notes'
                  : dirty
                    ? 'Unsaved changes'
                    : saved
                      ? 'Notes saved'
                      : 'Autosave on'}
          </span>
        </div>
        <button
          type="button"
          className="nb-save"
          onClick={() => void save()}
          disabled={!dirty || saving || composing}
          title="Save now (Ctrl or ⌘ + S)"
        >
          {error ? 'Try again' : 'Save'}
        </button>
      </footer>
    </dialog>
  );
}
