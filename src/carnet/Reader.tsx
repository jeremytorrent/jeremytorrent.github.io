'use client';

import { useState, type ReactNode } from 'react';
import {
  Archive,
  ArchiveRestore,
  ChevronDown,
  ChevronLeft,
  ExternalLink,
  FileText,
  NotebookPen,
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

function sourceUrl(raw: string) {
  try {
    const url = new URL(raw);
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) return url;
  } catch {
    /* An old citation may no longer have a usable URL. */
  }
  return null;
}

export default function Reader({ item, items, back, go, edit, update, openPdf, removePdf }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      await action();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : 'Impossible de terminer cette action. Réessaie dans un instant.',
      );
    } finally {
      setBusy(false);
    }
  }
  const related = items.filter(
    (e) => e.id !== item.id && (item.related.includes(e.id) || e.related.includes(item.id)),
  );
  const favoriteLabel = item.favorite ? 'Retirer des favoris' : 'Ajouter aux favoris';
  const archiveLabel = item.archived ? 'Restaurer' : 'Archiver';
  const review = item.question.trim() || item.answer.trim();
  const byline = [item.authors, item.year].filter(Boolean).join(' · ');
  const sources = item.links.length > 0 || item.files.length > 0;
  const updated =
    item.updated && Number.isFinite(new Date(item.updated).valueOf())
      ? new Date(item.updated).toLocaleDateString('fr-CH', {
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
          Retour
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
          <button type="button" title="Imprimer" aria-label="Imprimer" onClick={() => window.print()}>
            <Printer />
          </button>
          <button
            type="button"
            title={archiveLabel}
            aria-label={archiveLabel}
            disabled={busy}
            onClick={() => run(() => update({ ...item, archived: !item.archived }))}
          >
            {item.archived ? <ArchiveRestore /> : <Archive />}
            <span>{archiveLabel}</span>
          </button>
          <button type="button" className="rd-edit" disabled={busy} onClick={edit}>
            <Pencil />
            Modifier
          </button>
        </div>
      </div>
      {error && <div role="alert">{error}</div>}
      <div className="rd-title">
        <div className="rd-meta">
          {item.archived && <b>Archivée</b>}
          {[item.kind, item.domain].filter(Boolean).join(' / ')}
        </div>
        <h1>{item.title}</h1>
        {byline && <p>{byline}</p>}
        {item.summary && <div className="rd-lead">{emphasis(item.summary)}</div>}
      </div>
      <div className="rd-grid">
        <div className="rd-article">
          {prose(item.body)}
          {item.notes && (
            <section className="rd-notes">
              <h2>
                <NotebookPen />
                Notes personnelles
              </h2>
              {prose(item.notes)}
            </section>
          )}
          {review && (
            <section className="rd-review">
              <h2>Révision</h2>
              {item.question && <p>{emphasis(item.question)}</p>}
              {item.answer && (
                <details>
                  <summary>
                    <span>Voir la réponse</span>
                    <span>Masquer la réponse</span>
                    <ChevronDown />
                  </summary>
                  {prose(item.answer)}
                </details>
              )}
            </section>
          )}
          {!item.body && !item.notes && !review && !sources && (
            <button type="button" className="rd-fill" disabled={busy} onClick={edit}>
              <Pencil />
              Compléter la fiche
            </button>
          )}
        </div>
        <aside>
          {sources && (
            <section className="rd-sources">
              <h2>Sources et documents</h2>
              {item.files.map((f) => (
                <div className="rd-file" key={f.id}>
                  <button type="button" onClick={() => run(() => openPdf(f))} disabled={busy}>
                    <FileText />
                    <span>
                      {f.name}
                      <small>
                        PDF privé ·{' '}
                        {f.size < 1048576
                          ? Math.max(1, Math.round(f.size / 1024)) + ' Ko'
                          : (f.size / 1048576).toLocaleString('fr-CH', { maximumFractionDigits: 1 }) +
                            ' Mo'}
                      </small>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="rd-remove"
                    title="Supprimer ce PDF"
                    aria-label={'Supprimer ' + f.name}
                    disabled={busy}
                    onClick={() => {
                      if (
                        window.confirm(
                          'Supprimer définitivement le fichier « ' +
                            f.name +
                            ' » ? La fiche sera conservée.',
                        )
                      )
                        void run(() => removePdf(f));
                    }}
                  >
                    <Trash2 />
                  </button>
                </div>
              ))}
              {item.links.map((link, i) => {
                const url = sourceUrl(link.url);
                if (!url) return <p key={i}>{link.label || 'Référence sans lien valide'}</p>;
                const pdf = /\.pdf$/i.test(url.pathname);
                return (
                  <a
                    key={i}
                    href={url.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    referrerPolicy="no-referrer"
                  >
                    {pdf && <FileText />}
                    <span>
                      {link.label || url.hostname}
                      <small>
                        {pdf && 'Ouvrir le PDF · '}
                        {url.hostname.replace(/^www\./, '')}
                      </small>
                    </span>
                    <ExternalLink />
                  </a>
                );
              })}
            </section>
          )}
          {item.tags.length > 0 && (
            <section>
              <h2>Mots-clés</h2>
              <ul>
                {item.tags.map((tag, i) => (
                  <li key={i}>{tag}</li>
                ))}
              </ul>
            </section>
          )}
          {related.length > 0 && (
            <section>
              <h2>Fiches liées</h2>
              {related.map((v) => (
                <button type="button" className="rd-related" onClick={() => go(v.id)} key={v.id}>
                  <span>
                    {v.title}
                    <small>
                      {[v.authors, v.year, v.archived && 'Archivée'].filter(Boolean).join(' · ')}
                    </small>
                  </span>
                </button>
              ))}
            </section>
          )}
          {updated && <small className="rd-date">Mise à jour le {updated}</small>}
        </aside>
      </div>
    </article>
  );
}
