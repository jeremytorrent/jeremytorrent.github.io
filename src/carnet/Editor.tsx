import { displayTitle } from './types.ts';
('use client');

import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import {
  BookOpen,
  ChevronDown,
  FileText,
  Link2,
  NotebookPen,
  Paperclip,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { useDialogHistory } from './navigation';
import type { Entry, Paper, PaperStage } from './types';
import { stages } from './Papers';

type Props = {
  item: Entry;
  items: Entry[];
  save: (draft: Entry, files: File[]) => Promise<void>;
  close: () => void;
};

const clean = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
const distinct = (values: string[]) => Array.from(new Set(values.map((x) => x.trim()).filter(Boolean)));
const readableSize = (f: File) =>
  f.size < 1024 * 1024
    ? Math.max(1, Math.ceil(f.size / 1024)) + ' KB'
    : (f.size / 1048576).toLocaleString('en-US', { maximumFractionDigits: 1 }) + ' MB';

export default function Editor({ item, items, save, close }: Props) {
  const modal = useRef<HTMLDialogElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const saving = useRef(false);
  const [draft, setDraft] = useState(item);
  const rememberedPaper = useRef<Paper>(
    item.paper ?? { status: 'draft', venue: '', deadline: '', next: '' },
  );
  const [tags, setTags] = useState(item.tags.join(', '));
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [drag, setDrag] = useState(false);
  const isNew = !item.updated;
  const dirty = Boolean(
    files.length || tags !== item.tags.join(', ') || JSON.stringify(draft) !== JSON.stringify(item),
  );

  useDialogHistory(modal);
  useEffect(() => {
    const dialog = modal.current!;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.showModal();
    return () => {
      dialog.close();
      document.body.style.overflow = overflow;
    };
  }, []);

  useEffect(() => {
    if (!dirty) return;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const patch = (fields: Partial<Entry>) => setDraft((prev) => ({ ...prev, ...fields }));
  const patchPaper = (fields: Partial<Paper>) =>
    setDraft((prev) => (prev.paper ? { ...prev, paper: { ...prev.paper, ...fields } } : prev));
  const dismiss = () => {
    if (!saving.current && (!dirty || window.confirm('Close this card and discard your changes?')))
      close();
  };
  const attach = (incoming: FileList | null) => {
    if (!incoming?.length || saving.current) return;
    const picked = Array.from(incoming);
    if (picked.some((f) => !/\.pdf$/i.test(f.name) || !f.size || f.size > 40 * 1048576)) {
      setError('Choose nonempty PDFs up to 40 MB each.');
      return;
    }
    const next = [...files];
    for (const f of picked) {
      if (!next.some((v) => v.name === f.name && v.size === f.size && v.lastModified === f.lastModified))
        next.push(f);
    }
    if (next.length > 8) {
      setError('You can attach up to eight PDFs at a time.');
      return;
    }
    setError('');
    setFiles(next);
    if (!draft.title.trim())
      patch({
        title: next[0].name
          .replace(/\.pdf$/i, '')
          .replace(/_/g, ' ')
          .trim()
          .slice(0, 300),
      });
  };

  const choices = items
    .filter(
      (other) =>
        other.id !== item.id &&
        (!other.archived || draft.related.includes(other.id)) &&
        clean(
          [displayTitle(other), other.title, other.authors, other.domain, ...other.tags].join(' '),
        ).includes(clean(search.trim())),
    )
    .sort(
      (a, b) =>
        Number(draft.related.includes(b.id)) - Number(draft.related.includes(a.id)) ||
        displayTitle(a).localeCompare(displayTitle(b), 'en-US'),
    );
  const field = (
    key:
      | 'title'
      | 'kind'
      | 'domain'
      | 'authors'
      | 'year'
      | 'summary'
      | 'body'
      | 'notes'
      | 'question'
      | 'answer',
  ) => ({
    value: draft[key],
    onChange: (e: { target: { value: string } }) =>
      patch(
        key === 'domain' ? { domain: e.target.value, autoDomain: false } : { [key]: e.target.value },
      ),
  });
  function updateLink(index: number, change: Partial<Entry['links'][number]>) {
    patch({ links: draft.links.map((v, i) => (i === index ? { ...v, ...change } : v)) });
  }

  async function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving.current) return;
    setError('');
    if (tags.split(/[,;\n]/).filter((t) => t.trim()).length > 100 || draft.links.length > 100) {
      setError('Each card can have up to 100 keywords and 100 sources.');
      return;
    }
    if (JSON.stringify({ ...draft, tags }).length >= 600000) {
      setError('This card is too long. Split the content across two cards.');
      return;
    }
    if (!draft.title.trim()) {
      setError('Enter a title for this card.');
      modal.current?.querySelector<HTMLInputElement>('[name="title"]')?.focus();
      return;
    }
    const links: Entry['links'] = [];
    for (let i = 0; i < draft.links.length; i++) {
      const { label, url } = draft.links[i];
      if (!url.trim() && !label.trim()) continue;
      try {
        const raw = url.trim().replace(/^doi\s*:\s*/i, '');
        const parsed = new URL(/^10\.\d{4,9}\//.test(raw) ? 'https://doi.org/' + raw : raw);
        if (!['https:', 'http:'].includes(parsed.protocol) || parsed.password || parsed.username)
          throw new Error();
        links.push({ url: parsed.href, label: label.trim() || parsed.hostname });
      } catch {
        setError('Enter a full URL or DOI for source ' + (i + 1) + '.');
        const input = modal.current?.querySelector<HTMLInputElement>('[name="link-' + i + '"]');
        const section = input?.closest('details');
        if (section) section.open = true;
        input?.focus();
        return;
      }
    }
    saving.current = true;
    setBusy(true);
    try {
      await save(
        {
          ...draft,
          title: draft.title.trim(),
          paper: draft.paper
            ? { ...draft.paper, venue: draft.paper.venue.trim(), next: draft.paper.next.trim() }
            : undefined,
          review:
            draft.question !== item.question || draft.answer !== item.answer ? undefined : draft.review,
          kind: draft.kind.trim() || 'Note',
          domain: draft.domain.trim(),
          authors: draft.authors.trim(),
          year: draft.year.trim(),
          tags: distinct(tags.split(/[,;\n]/)),
          links,
        },
        files,
      );
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t save your changes. Your text is still here.');
      setBusy(false);
      saving.current = false;
    }
  }

  return (
    <dialog
      className="edit-dialog"
      aria-labelledby="edit-heading"
      ref={modal}
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setDrag(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrag(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        attach(e.dataTransfer.files);
      }}
    >
      <form onSubmit={submit}>
        <header>
          <h2 id="edit-heading">
            {draft.paper ? (isNew ? 'New paper' : 'Edit paper') : isNew ? 'New card' : 'Edit card'}
          </h2>
          <button type="button" className="ed-icon" onClick={dismiss} disabled={busy} aria-label="Close">
            <X />
          </button>
        </header>
        <div className="ed-scroll">
          <fieldset disabled={busy}>
            <input
              type="file"
              hidden
              ref={picker}
              multiple
              accept="application/pdf,.pdf"
              onChange={(e) => {
                attach(e.target.files);
                e.target.value = '';
              }}
            />
            <div className="ed-files">
              <button type="button" className="ed-secondary" onClick={() => picker.current?.click()}>
                <Paperclip /> Attach a PDF
              </button>
              <small>Up to 8 PDFs at a time, 40 MB each</small>
            </div>
            {item.files.map((file) => (
              <div className="ed-file" key={file.id}>
                <FileText />
                <span>{file.name}</span>
                <small>Already attached</small>
              </div>
            ))}
            {files.map((file, i) => (
              <div className="ed-file" key={i}>
                <FileText />
                <span>{file.name}</span>
                <small>{readableSize(file)}</small>
                <button
                  className="ed-icon"
                  type="button"
                  aria-label={'Remove ' + file.name}
                  onClick={() => {
                    setFiles(files.filter((_, k) => k !== i));
                    setError('');
                  }}
                >
                  <X />
                </button>
              </div>
            ))}
            <label>
              Title
              <input
                name="title"
                required
                maxLength={300}
                {...field('title')}
                placeholder={draft.paper ? 'Paper title' : 'Card title'}
              />
            </label>
            <section className="ed-paper" aria-label="Publication tracking">
              <label className="ed-paper-check">
                <input
                  type="checkbox"
                  checked={!!draft.paper}
                  aria-controls="ed-paper-fields"
                  onChange={(e) => {
                    if (draft.paper) rememberedPaper.current = draft.paper;
                    patch({ paper: e.currentTarget.checked ? rememberedPaper.current : undefined });
                  }}
                />
                Add to My papers
              </label>
              {draft.paper ? (
                <div className="ed-group" id="ed-paper-fields">
                  <div className="ed-pair">
                    <label>
                      Manuscript status
                      <select
                        value={draft.paper.status}
                        onChange={(e) => patchPaper({ status: e.target.value as PaperStage })}
                      >
                        {Object.entries(stages).map(([key, label]) => (
                          <option key={key} value={key}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Deadline
                      <input
                        type="date"
                        min="1000-01-01"
                        max="9999-12-31"
                        value={draft.paper.deadline}
                        onChange={(e) => patchPaper({ deadline: e.target.value })}
                      />
                    </label>
                  </div>
                  <label>
                    Journal
                    <input
                      maxLength={300}
                      value={draft.paper.venue}
                      onChange={(e) => patchPaper({ venue: e.target.value })}
                      placeholder="Journal name"
                      list="ed-journals"
                    />
                  </label>
                  <datalist id="ed-journals">
                    {distinct(items.map((i) => i.paper?.venue || ''))
                      .sort((a, b) => a.localeCompare(b, 'en-US'))
                      .map((venue) => (
                        <option key={venue} value={venue} />
                      ))}
                  </datalist>
                  <label>
                    Next step
                    <input
                      maxLength={500}
                      value={draft.paper.next}
                      onChange={(e) => patchPaper({ next: e.target.value })}
                      placeholder="e.g., draft a response to reviewers"
                    />
                  </label>
                  <small>Tracking details stay private, even for published papers.</small>
                </div>
              ) : (
                item.paper && (
                  <small>
                    Saving will remove the publication tracking details. You’ll keep the card and its
                    PDFs.
                  </small>
                )
              )}
            </section>
            <div className="ed-pair">
              <label>
                Type
                <input list="ed-types" {...field('kind')} placeholder="Note" />
              </label>
              <div>
                <label>
                  Domain
                  <input list="ed-domains" {...field('domain')} placeholder="Assign automatically" />
                </label>
                <small>
                  {draft.autoDomain && draft.domain ? (
                    <button
                      type="button"
                      className="text-action"
                      onClick={() => patch({ autoDomain: false })}
                    >
                      Keep this domain
                    </button>
                  ) : draft.domain.trim() ? (
                    'You chose this domain. Clear the field to assign one automatically.'
                  ) : (
                    'The library will assign a domain when you save.'
                  )}
                </small>
              </div>
            </div>
            <datalist id="ed-types">
              {distinct([
                'Note',
                'Theory',
                'Concept',
                'Article',
                'Book',
                'Method',
                'Course',
                'Idea',
                ...items.map((v) => v.kind),
              ]).map((kind) => (
                <option value={kind} key={kind} />
              ))}
            </datalist>
            <datalist id="ed-domains">
              {distinct(items.map((v) => v.domain))
                .sort((a, b) => a.localeCompare(b, 'en-US'))
                .map((domain) => (
                  <option value={domain} key={domain} />
                ))}
            </datalist>
            <label>
              Summary
              <textarea
                rows={2}
                maxLength={2400}
                {...field('summary')}
                placeholder="The main takeaway in one sentence"
              />
            </label>
            <label>
              Content
              <textarea
                rows={7}
                maxLength={250000}
                {...field('body')}
                placeholder="Add an explanation, examples, limitations, or other details…"
              />
              <small>Use ## for a subheading and **text** for bold.</small>
            </label>
            <label>
              Keywords
              <input
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="Separate keywords with commas"
              />
            </label>
            <div className="ed-sections">
              <details>
                <summary>
                  <BookOpen />
                  Sources and kDrive links{draft.links.length ? ' (' + draft.links.length + ')' : ''}
                  <ChevronDown />
                </summary>
                <div className="ed-group">
                  <small>
                    For kDrive files, copy the private link. You don’t need to share the file publicly.
                  </small>
                  <div className="ed-pair ed-authors">
                    <label>
                      Authors
                      <input {...field('authors')} />
                    </label>
                    <label>
                      Year
                      <input {...field('year')} inputMode="numeric" />
                    </label>
                  </div>
                  {draft.links.map((link, i) => (
                    <div className="ed-source" key={i}>
                      <label>
                        Reference {i + 1}
                        <input
                          value={link.label}
                          onChange={(e) => updateLink(i, { label: e.target.value })}
                          placeholder="Title, author, page…"
                        />
                      </label>
                      <label>
                        URL, private kDrive link, or DOI
                        <input
                          name={'link-' + i}
                          inputMode="url"
                          autoCapitalize="none"
                          spellCheck={false}
                          value={link.url}
                          onChange={(e) => updateLink(i, { url: e.target.value })}
                          placeholder="https://…"
                        />
                      </label>
                      <button
                        type="button"
                        className="ed-icon"
                        aria-label={'Remove reference ' + (i + 1)}
                        onClick={() => patch({ links: draft.links.filter((_, k) => k !== i) })}
                      >
                        <X />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    className="ed-secondary"
                    onClick={() => patch({ links: [...draft.links, { label: '', url: '' }] })}
                  >
                    <Plus /> Add a source or kDrive link
                  </button>
                </div>
              </details>
              <details>
                <summary>
                  <Link2 />
                  Linked cards{draft.related.length ? ' (' + draft.related.length + ')' : ''}
                  <ChevronDown />
                </summary>
                <div className="ed-group">
                  <div className="ed-search">
                    <Search />
                    <input
                      type="search"
                      aria-label="Find a card to link"
                      placeholder="Title, author, or keyword"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.preventDefault();
                      }}
                    />
                  </div>
                  <div className="ed-results">
                    {choices.length === 0 && <small>No other cards to show.</small>}
                    {choices.map((v) => (
                      <label key={v.id}>
                        <input
                          type="checkbox"
                          checked={draft.related.includes(v.id)}
                          onChange={(e) =>
                            patch({
                              related: e.target.checked
                                ? [...draft.related, v.id]
                                : draft.related.filter((k) => k !== v.id),
                            })
                          }
                        />
                        {displayTitle(v)}
                      </label>
                    ))}
                  </div>
                </div>
              </details>
              <details>
                <summary>
                  <NotebookPen />
                  Notes and review
                  <ChevronDown />
                </summary>
                <div className="ed-group">
                  <label>
                    Personal notes
                    <textarea maxLength={150000} {...field('notes')} rows={4} />
                  </label>
                  <label>
                    Review question
                    <textarea {...field('question')} rows={2} />
                  </label>
                  <label>
                    Answer
                    <textarea {...field('answer')} rows={3} />
                  </label>
                </div>
              </details>
            </div>
          </fieldset>
        </div>
        <footer>
          {error && <div role="alert">{error}</div>}
          <button type="button" className="ed-cancel" disabled={busy} onClick={dismiss}>
            Cancel
          </button>
          <button type="submit" className="ed-save" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </footer>
      </form>
      {drag && (
        <div className="ed-drop">
          <Paperclip /> Drop PDFs here
        </div>
      )}
    </dialog>
  );
}
