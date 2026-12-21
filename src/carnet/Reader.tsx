import { displayTitle } from './types.ts';
import { questionsFor, isLegacyQuestion } from './questions';
import Notebook from './Notebook';
import { PaperSummary } from './Papers';
import { doiKey } from './references';
import { studyLabel } from './study';

import { useState, type ReactNode } from 'react';
import {
  Archive,
  ArchiveRestore,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  ListMinus,
  ListPlus,
  MessagesSquare,
  NotebookPen,
  Network,
  Pencil,
  Printer,
  Star,
  Trash2,
} from 'lucide-react';
import type { Entry } from './types';

type Props = {
  item: Entry;
  items: Entry[];
  back: () => void;
  go: (id: string) => void;
  map?: (id: string) => void;
  edit: () => void;
  update: (entry: Entry) => Promise<void>;
  openPdf: (file: Entry['files'][number]) => Promise<void>;
  removePdf: (file: Entry['files'][number]) => Promise<void>;
};

function emphasis(text: string) {
  const parts = text.split('**');
  if (parts.length % 2 === 0) return text;
  return parts.map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));
}

function prose(source: string) {
  const blocks: ReactNode[] = [];
  let paragraph: string[] = [];
  function flush() {
    if (!paragraph.length) return;
    blocks.push(<p key={blocks.length}>{emphasis(paragraph.join('\n'))}</p>);
    paragraph = [];
  }
  for (const row of source.replace(/\r\n?/g, '\n').split('\n')) {
    if (row.startsWith('## ')) {
      flush();
      blocks.push(<h2 key={blocks.length}>{emphasis(row.slice(3))}</h2>);
    } else if (!row.trim()) flush();
    else paragraph.push(row);
  }
  flush();
  return blocks;
}

function cardBody(body: string) {
  if (!body.includes('English translation of the excerpt')) return prose(body);
  const parts = body.split(/\n\nOriginal excerpt\n\n(“[^\n]+”)(?=\n\n|$)/);
  if (parts.length !== 3) return prose(body);
  const [rest, ...reference] = parts[2]!.split('\n\n## Original reference\n\n');
  return (
    <>
      {prose(parts[0]!)}
      <details className="rd-original">
        <summary>View original excerpt</summary>
        <p>{parts[1]}</p>
      </details>
      {prose(rest ?? '')}
      {!!reference.length && (
        <details className="rd-original">
          <summary>Original reference</summary>
          {prose(reference.join('\n\n## Original reference\n\n'))}
        </details>
      )}
    </>
  );
}

function sourceUrl(raw: string) {
  try {
    const url = new URL(raw);
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) return url;
  } catch {
    /* An old citation may no longer have a usable URL. */
  }
  return null;
}

// Never include the URL of a private file or a sharing token in the clipboard.
function doiFrom(url: URL) {
  if (!['doi.org', 'dx.doi.org', 'www.doi.org'].includes(url.hostname)) return '';
  if (!/^\/10\.\d{4,9}\/\S+$/i.test(url.pathname)) return '';
  return 'https://doi.org' + url.pathname;
}

function bibliographicText(item: Entry) {
  const dois = new Set<string>();
  for (const link of item.links) {
    const url = sourceUrl(link.url);
    const doi = url && doiFrom(url);
    if (doi) dois.add(doi);
  }
  const clean = (s: string) =>
    s
      .replace(/(?:https?:\/\/|www\.)\S+/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
  const authors = clean(item.authors);
  const title = clean(item.title);
  const year = clean(item.year);
  const published = [authors, year && '(' + year + ')'].filter(Boolean).join(' ');
  const heading = item.kind === 'Article' ? title : 'Card “' + title + '”';
  const punctuate = (s: string) => (s && !/[.!?…]$/.test(s) ? s + '.' : s);
  const citation = [
    punctuate(published),
    punctuate(heading),
    punctuate(clean(item.paper?.venue || '')),
    ...dois,
  ]
    .filter(Boolean)
    .join(' ');
  const prompt = [
    'I’m working on “' +
      title +
      '”' +
      (published ? ' (' + [authors, year].filter(Boolean).join(', ') + ')' : '') +
      '.',
    'If you don’t have the document, ask me for the PDF or an excerpt with page numbers and wait for my reply.',
    'Explain the main idea and how it works in American English. For each claim you attribute to the authors, verify the passage and cite the exact page. Flag anything you can’t verify. Distinguish what the authors wrote from your interpretation and your hypotheses.',
    'Apply the idea to a college coach’s decision about who should fill a particular role on the team. Offer an alternative explanation and describe an observation that would help distinguish between the two.',
    'Check my understanding by asking one question at a time. Wait for my answer before moving on.',
  ].join('\n\n');
  return { citation, prompt };
}

// A saved selection is bound to its DOI, even if the card's links are edited.
export function inChatSelection(item: Entry) {
  const doi = item.chatRequest?.doi;
  return (
    !!doi &&
    !item.chatAnalysis &&
    !item.archived &&
    !item.watch &&
    !item.paper &&
    item.links.some((link) => doiKey(link.url) === doi)
  );
}

function StudyPanel({
  item,
  busy,
  change,
}: {
  item: Entry;
  busy: boolean;
  change: (study: Entry['study']) => void;
}) {
  const { study } = item;
  const dois = item.links.map((link) => doiKey(link.url)).filter(Boolean);
  const doi = dois[0];
  const changed = !!study && !dois.includes(study.doi);
  const queued = study?.state === 'queued';
  const ready = study?.state === 'ready';
  const limited = study?.state === 'limited';
  const guide = ready && (study.engine === 'extract' || study.engine === 'fallback');
  const canRequest = !!doi && !item.archived && !item.paper && !item.watch;
  if (!study && !canRequest) return null;
  const completed = study?.date && new Date(study.date + 'T12:00:00');
  const date =
    completed && Number.isFinite(completed.valueOf())
      ? completed.toLocaleDateString('en-US', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        })
      : '';
  const basis =
    study?.basis === 'full' ? 'Full text' : study?.basis === 'abstract' ? 'Abstract only' : '';
  return (
    <div className={'rd-study' + (ready ? ' done' : '')}>
      <div role="status">
        <div className="rd-study-heading">
          {queued ? <Clock /> : <BookOpen />}
          {ready
            ? [guide ? 'Automated study guide' : studyLabel(study), basis, date]
                .filter(Boolean)
                .join(' · ')
            : queued
              ? 'Preparing study guide'
              : limited
                ? 'Analysis unavailable'
                : 'Study guide'}
        </div>
        {guide && (
          <p>
            {study.engine === 'fallback' ? 'AI analysis is unavailable. ' : ''}This guide highlights key
            points from the source. Excerpts appear in the original language.
          </p>
        )}
        {changed && (
          <p className="rd-study-change">
            The DOI for this card changed. {ready ? 'This analysis' : 'This request'} uses the previous
            DOI, {study.doi}.
          </p>
        )}
        {limited && (
          <p>{study.reason || 'No abstract or source text with enough detail could be verified.'}</p>
        )}
        {queued
          ? !changed && (
              <p>
                Your study guide will appear here when it’s ready. You can take notes or close this page
                in the meantime.
              </p>
            )
          : !ready &&
            canRequest && (
              <p>
                The study guide uses public sources for DOI {doi}. If you enabled OpenAI or Gemini in
                Settings, the service you chose analyzes those sources in American English. Your notes
                and PDFs stay private.
              </p>
            )}
      </div>
      {queued ? (
        <button type="button" disabled={busy} onClick={() => change(undefined)}>
          Cancel request
        </button>
      ) : !ready && canRequest ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => change({ state: 'queued', doi, ticket: crypto.randomUUID() })}
        >
          {limited && !changed ? 'Try again' : 'Create study guide'}
        </button>
      ) : null}
    </div>
  );
}

function ReviewBlock({
  question,
  answer,
  kind,
  evidence,
}: {
  question?: string;
  answer?: string;
  kind?: string;
  evidence?: string;
}) {
  if (!question?.trim() && !answer?.trim()) return null;
  return (
    <section className="rd-review">
      <h2>{kind === 'Application' ? 'Application (hypothetical scenario)' : kind || 'Review'}</h2>
      {question && <p>{emphasis(question)}</p>}
      {evidence && <blockquote>{evidence}</blockquote>}
      {answer && (
        <details>
          <summary>
            <span>Show answer</span>
            <span>Hide answer</span>
            <ChevronDown />
          </summary>
          {prose(answer)}
        </details>
      )}
    </section>
  );
}

export default function Reader({ item, items, back, go, map, edit, update, openPdf, removePdf }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [writing, setWriting] = useState(false);
  const [manualCopy, setManualCopy] = useState('');
  async function copy(kind: 'citation' | 'prompt') {
    const text = bibliographicText(item)[kind];
    setManualCopy('');
    setNotice('');
    try {
      await navigator.clipboard.writeText(text);
      setNotice(
        kind === 'citation'
          ? 'Reference copied. Check the details before citing it.'
          : 'Prompt copied. Paste it into ChatGPT and attach the PDF you want to use. Nothing was sent.',
      );
    } catch {
      setManualCopy(text);
      setNotice('Couldn’t copy automatically. Select and copy the text below.');
    }
  }
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setError('');
    setNotice('');
    setManualCopy('');
    setBusy(true);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t complete this action. Try again in a moment.');
    } finally {
      setBusy(false);
    }
  }
  const related = items.filter(
    (e) => e.id !== item.id && (item.related.includes(e.id) || e.related.includes(item.id)),
  );
  const favoriteLabel = item.favorite ? 'Remove from favorites' : 'Add to favorites';
  const selectedForChat = inChatSelection(item);
  const chat = item.chatAnalysis?.state === 'ready' ? item.chatAnalysis : undefined;
  const chatDoi =
    !chat && !item.archived && !item.paper && !item.watch
      ? item.links.map((link) => doiKey(link.url)).find(Boolean)
      : undefined;
  const archiveLabel = item.archived ? 'Restore' : 'Archive';
  const exercises = questionsFor(item);
  const partial =
    !isLegacyQuestion(item.question, item.answer) && !!item.question.trim() !== !!item.answer.trim();
  const review = exercises.length || partial;
  const byline = [item.authors, item.year].filter(Boolean).join(' · ');
  // On cards already edited by their owner, the analysis stays separate from the original text.
  const extra = item.study?.state === 'ready' ? item.study : undefined;
  const links = [...item.links];
  for (const link of [...(extra?.links ?? []), ...(chat?.links ?? [])]) {
    if (sourceUrl(link.url)?.protocol === 'https:' && !links.some((l) => l.url === link.url))
      links.push(link);
  }
  const tags = [...new Set([...item.tags, ...(extra?.tags ?? []), ...(chat?.tags ?? [])])];
  const sources = links.length > 0 || item.files.length > 0;
  const updated =
    item.updated && Number.isFinite(new Date(item.updated).valueOf())
      ? new Date(item.updated).toLocaleDateString('en-US', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        })
      : '';

  return (
    <article className="reader" key={item.id}>
      <div className="rd-tools">
        <button type="button" onClick={back}>
          <ChevronLeft />
          Back
        </button>
        <div>
          <button
            type="button"
            title={favoriteLabel}
            aria-label={favoriteLabel}
            aria-pressed={item.favorite}
            disabled={busy}
            onClick={() => run(() => update({ ...item, favorite: !item.favorite }))}
          >
            <Star fill={item.favorite ? 'currentColor' : 'none'} />
          </button>
          <button type="button" title="Print" aria-label="Print" onClick={() => window.print()}>
            <Printer />
          </button>
          <button
            type="button"
            title={archiveLabel}
            aria-label={archiveLabel}
            disabled={busy}
            onClick={() =>
              run(() => update({ ...item, archived: !item.archived, chatRequest: undefined }))
            }
          >
            {item.archived ? <ArchiveRestore /> : <Archive />}
            <span>{archiveLabel}</span>
          </button>
          <button type="button" className="rd-edit" disabled={busy} onClick={edit}>
            <Pencil />
            Edit
          </button>
        </div>
      </div>
      {error && <div role="alert">{error}</div>}
      <div className="rd-title">
        <div className="rd-meta">
          {item.archived && <b>Archived</b>}
          {[item.kind, item.domain].filter(Boolean).join(' / ')}
          {item.autoDomain && item.domain && <small> · Assigned automatically</small>}
        </div>
        <h1>{displayTitle(item)}</h1>
        {displayTitle(item) !== item.title && (
          <details className="rd-original">
            <summary>English translation · View published title</summary>
            <p>{item.title}</p>
          </details>
        )}
        {byline && <p>{byline}</p>}
        {item.paper && <PaperSummary paper={item.paper} />}
        <div className="rd-actions">
          <select
            aria-label="Reading status"
            disabled={busy}
            value={item.reading ?? ''}
            onChange={(event) => {
              const value = event.currentTarget.value;
              const reading =
                value === 'queue' || value === 'reading' || value === 'read' ? value : undefined;
              void run(async () => {
                await update({ ...item, reading });
                setNotice(reading ? 'Reading status saved.' : 'Reading status cleared.');
              });
            }}
          >
            <option value="">No status</option>
            <option value="queue">To read</option>
            <option value="reading">Reading</option>
            <option value="read">Read</option>
          </select>
          <button type="button" className="rd-write" disabled={busy} onClick={() => setWriting(true)}>
            <NotebookPen />
            Take notes
          </button>
          {map && (
            <button type="button" onClick={() => map(item.id)}>
              <Network />
              Mind map
            </button>
          )}
          <button type="button" onClick={() => void copy('citation')}>
            <Copy />
            Copy reference
          </button>
          {chatDoi && (
            <button
              type="button"
              disabled={busy}
              aria-pressed={selectedForChat}
              onClick={() =>
                run(() =>
                  update({
                    ...item,
                    chatRequest: selectedForChat
                      ? undefined
                      : { doi: chatDoi, ticket: crypto.randomUUID() },
                  }),
                )
              }
            >
              {selectedForChat ? <ListMinus /> : <ListPlus />}
              {selectedForChat ? 'Remove from ChatGPT selection' : 'Select for ChatGPT'}
            </button>
          )}
          <button type="button" onClick={() => void copy('prompt')}>
            <MessagesSquare />
            Copy ChatGPT prompt
          </button>
        </div>
        <div className="rd-notice" role="status">
          {selectedForChat &&
            'Type “Analyze my selection” in your ChatGPT conversation with Supabase connected.'}
        </div>
        <div className="rd-notice" role="status">
          {notice}
        </div>
        {manualCopy && (
          <textarea
            className="rd-clipboard"
            aria-label="Text to copy"
            readOnly
            value={manualCopy}
            rows={5}
            onFocus={(e) => e.currentTarget.select()}
          />
        )}
        <StudyPanel
          item={item}
          busy={busy}
          change={(study) => void run(() => update({ ...item, study }))}
        />
        {item.summary && <div className="rd-lead">{emphasis(item.summary)}</div>}
      </div>
      <div className="rd-grid">
        <div className="rd-article">
          {chat && (
            <section className="rd-supplement">
              <h2>
                <MessagesSquare />
                ChatGPT analysis
              </h2>
              <p className="rd-meta">
                {chat.basis === 'full' ? 'Full text' : 'Abstract only'} · {chat.doi}
              </p>
              {!item.links.some((l) => doiKey(l.url) === chat.doi) && (
                <p role="status">The DOI for this card has changed since the analysis.</p>
              )}
              {chat.summary && <div className="rd-lead">{emphasis(chat.summary)}</div>}
              {chat.body && prose(chat.body)}
            </section>
          )}
          {cardBody(item.body)}
          {extra && (extra.summary || extra.body || extra.question || extra.answer) && (
            <section className="rd-supplement">
              <h2>
                <BookOpen />
                Study guide
              </h2>
              {extra.summary && <div className="rd-lead">{emphasis(extra.summary)}</div>}
              {extra.body && prose(extra.body)}
            </section>
          )}
          <section className="rd-notes">
            <h2>
              <NotebookPen />
              Personal notes
            </h2>
            {item.notes && <div className="rd-note-body">{prose(item.notes)}</div>}
            <button type="button" disabled={busy} onClick={() => setWriting(true)}>
              <Pencil />
              {item.notes ? 'Edit my notes' : 'Add a note'}
            </button>
          </section>
          {partial && <ReviewBlock question={item.question} answer={item.answer} />}
          {exercises.map((exercise) => (
            <ReviewBlock key={exercise.question} {...exercise} />
          ))}
          {!item.body && !item.notes && !review && !sources && (
            <button type="button" className="rd-fill" disabled={busy} onClick={edit}>
              <Pencil />
              Complete this card
            </button>
          )}
        </div>
        <aside>
          {sources && (
            <section className="rd-sources">
              <h2>Sources and documents</h2>
              {item.files.map((f) => (
                <div className="rd-file" key={f.id}>
                  <button type="button" onClick={() => run(() => openPdf(f))} disabled={busy}>
                    <FileText />
                    <span>
                      {f.name}
                      <small>
                        Private PDF ·{' '}
                        {f.size < 1048576
                          ? Math.max(1, Math.round(f.size / 1024)) + ' KB'
                          : (f.size / 1048576).toLocaleString('en-US', {
                              maximumFractionDigits: 1,
                            }) + ' MB'}
                      </small>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="rd-remove"
                    title="Delete this PDF"
                    aria-label={'Delete ' + f.name}
                    disabled={busy}
                    onClick={() => {
                      if (window.confirm('Permanently delete “' + f.name + '”? You’ll keep the card.'))
                        void run(() => removePdf(f));
                    }}
                  >
                    <Trash2 />
                  </button>
                </div>
              ))}
              {links.map((link, i) => {
                const url = sourceUrl(link.url);
                if (!url) return <p key={i}>{link.label || 'Reference without a valid link'}</p>;
                const pdf = /\.pdf$/i.test(url.pathname);
                return (
                  <a
                    key={i}
                    href={url.href}
                    data-doi={doiFrom(url) || undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                    referrerPolicy="no-referrer"
                  >
                    {pdf && <FileText />}
                    <span>
                      {link.label || url.hostname}
                      <small>
                        {pdf && 'Open PDF · '}
                        {url.hostname.replace(/^www\./, '')}
                      </small>
                    </span>
                    <ExternalLink />
                  </a>
                );
              })}
            </section>
          )}
          {tags.length > 0 && (
            <section>
              <h2>Keywords</h2>
              <ul>
                {tags.map((tag, i) => (
                  <li key={i}>{tag}</li>
                ))}
              </ul>
            </section>
          )}
          {related.length > 0 && (
            <section>
              <h2>Linked cards</h2>
              {related.map((v) => (
                <button type="button" className="rd-related" onClick={() => go(v.id)} key={v.id}>
                  <span>
                    {displayTitle(v)}
                    <small>
                      {[v.authors, v.year, v.archived && 'Archived'].filter(Boolean).join(' · ')}
                    </small>
                  </span>
                </button>
              ))}
            </section>
          )}
          {updated && <small className="rd-date">Updated {updated}</small>}
        </aside>
      </div>
      {writing && <Notebook key={item.id} item={item} update={update} close={() => setWriting(false)} />}
    </article>
  );
}
