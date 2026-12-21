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
  const heading = item.kind === 'Article' ? title : 'Fiche « ' + title + ' »';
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
    'Je travaille sur « ' +
      title +
      ' »' +
      (published ? ' (' + [authors, year].filter(Boolean).join(', ') + ')' : '') +
      '.',
    'Si tu n’as pas le document, demande-moi le PDF ou un extrait paginé et attends ma réponse.',
    'Explique en français l’idée centrale et son mécanisme. Pour chaque affirmation attribuée aux auteurs, vérifie le passage et indique la page exacte. Signale les éléments invérifiables. Distingue le texte, ton interprétation et tes hypothèses.',
    'Applique cette idée à la décision d’un entraîneur qui doit attribuer un rôle dans une équipe universitaire. Propose une autre explication et une observation qui permettrait de les départager.',
    'Pour vérifier ma compréhension, pose-moi une seule question à la fois et attends ma réponse avant de continuer.',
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
      ? completed.toLocaleDateString('fr-CH', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        })
      : '';
  const basis =
    study?.basis === 'full' ? 'Texte intégral' : study?.basis === 'abstract' ? 'Résumé uniquement' : '';
  return (
    <div className={'rd-study' + (ready ? ' done' : '')}>
      <div role="status">
        <div className="rd-study-heading">
          {queued ? <Clock /> : <BookOpen />}
          {ready
            ? [guide ? 'Guide de lecture automatique' : studyLabel(study), basis, date]
                .filter(Boolean)
                .join(' · ')
            : queued
              ? 'Fiche en préparation'
              : limited
                ? 'Analyse indisponible'
                : 'Fiche de lecture en français'}
        </div>
        {guide && (
          <p>
            {study.engine === 'fallback' ? 'L’analyse IA est indisponible. ' : ''}Ce guide relève les
            éléments repérables dans la source. Les extraits restent dans leur langue d’origine.
          </p>
        )}
        {changed && (
          <p className="rd-study-change">
            Le DOI de cette fiche a changé. {ready ? 'Cette analyse concerne' : 'La demande concerne'}{' '}
            l’ancien DOI {study.doi}.
          </p>
        )}
        {limited && (
          <p>{study.reason || 'Aucun résumé ni texte suffisamment détaillé n’a pu être vérifié.'}</p>
        )}
        {queued
          ? !changed && (
              <p>
                La fiche s’affichera ici dès qu’elle sera prête. Tu peux déjà écrire tes notes ou fermer
                cette page.
              </p>
            )
          : !ready &&
            canRequest && (
              <p>
                Le guide se prépare dès la validation à partir des sources publiques du DOI {doi}. Si tu
                as activé OpenAI ou Gemini dans « Mon espace », le service choisi analyse ces sources en
                français. Tes notes et tes PDF restent privés.
              </p>
            )}
      </div>
      {queued ? (
        <button type="button" disabled={busy} onClick={() => change(undefined)}>
          Annuler la demande
        </button>
      ) : !ready && canRequest ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => change({ state: 'queued', doi, ticket: crypto.randomUUID() })}
        >
          {limited && !changed ? 'Réessayer' : 'Créer une fiche détaillée'}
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
      <h2>{kind === 'Mise en situation' ? 'Mise en situation (cas fictif)' : kind || 'Révision'}</h2>
      {question && <p>{emphasis(question)}</p>}
      {evidence && <blockquote>{evidence}</blockquote>}
      {answer && (
        <details>
          <summary>
            <span>Voir la réponse</span>
            <span>Masquer la réponse</span>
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
          ? 'Référence copiée. Vérifie les informations avant de la citer.'
          : 'Consigne copiée. Colle-la dans ChatGPT avec le PDF de ton choix. Rien n’a été envoyé.',
      );
    } catch {
      setManualCopy(text);
      setNotice('Copie automatique indisponible. Sélectionne le texte ci-dessous et copie-le.');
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
  const selectedForChat = inChatSelection(item);
  const chat = item.chatAnalysis?.state === 'ready' ? item.chatAnalysis : undefined;
  const chatDoi =
    !chat && !item.archived && !item.paper && !item.watch
      ? item.links.map((link) => doiKey(link.url)).find(Boolean)
      : undefined;
  const archiveLabel = item.archived ? 'Restaurer' : 'Archiver';
  const exercises = questionsFor(item);
  const partial = !isLegacyQuestion(item.question) && !!item.question.trim() !== !!item.answer.trim();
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
            onClick={() =>
              run(() => update({ ...item, archived: !item.archived, chatRequest: undefined }))
            }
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
          {item.autoDomain && item.domain && <small> · Classement automatique</small>}
        </div>
        <h1>{item.title}</h1>
        {byline && <p>{byline}</p>}
        {item.paper && <PaperSummary paper={item.paper} />}
        <div className="rd-actions">
          <select
            aria-label="Statut de lecture"
            disabled={busy}
            value={item.reading ?? ''}
            onChange={(event) => {
              const value = event.currentTarget.value;
              const reading =
                value === 'queue' || value === 'reading' || value === 'read' ? value : undefined;
              void run(async () => {
                await update({ ...item, reading });
                setNotice(reading ? 'Statut de lecture enregistré.' : 'Statut de lecture retiré.');
              });
            }}
          >
            <option value="">Sans statut</option>
            <option value="queue">À lire</option>
            <option value="reading">En cours</option>
            <option value="read">Lu</option>
          </select>
          <button type="button" className="rd-write" disabled={busy} onClick={() => setWriting(true)}>
            <NotebookPen />
            Écrire
          </button>
          {map && (
            <button type="button" onClick={() => map(item.id)}>
              <Network />
              Carte mentale
            </button>
          )}
          <button type="button" onClick={() => void copy('citation')}>
            <Copy />
            Copier la référence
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
              {selectedForChat ? 'Retirer de la sélection ChatGPT' : 'Sélectionner pour ChatGPT'}
            </button>
          )}
          <button type="button" onClick={() => void copy('prompt')}>
            <MessagesSquare />
            Copier la consigne pour ChatGPT
          </button>
        </div>
        <div className="rd-notice" role="status">
          {selectedForChat &&
            'Écris « Approfondis ma sélection » dans notre conversation ChatGPT avec Supabase.'}
        </div>
        <div className="rd-notice" role="status">
          {notice}
        </div>
        {manualCopy && (
          <textarea
            className="rd-clipboard"
            aria-label="Texte à copier"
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
                Analyse ChatGPT
              </h2>
              <p className="rd-meta">
                {chat.basis === 'full' ? 'Texte intégral' : 'Résumé uniquement'} · {chat.doi}
              </p>
              {!item.links.some((l) => doiKey(l.url) === chat.doi) && (
                <p role="status">Le DOI de cette fiche a changé depuis l’analyse.</p>
              )}
              {chat.summary && <div className="rd-lead">{emphasis(chat.summary)}</div>}
              {chat.body && prose(chat.body)}
            </section>
          )}
          {prose(item.body)}
          {extra && (extra.summary || extra.body || extra.question || extra.answer) && (
            <section className="rd-supplement">
              <h2>
                <BookOpen />
                Complément de lecture
              </h2>
              {extra.summary && <div className="rd-lead">{emphasis(extra.summary)}</div>}
              {extra.body && prose(extra.body)}
            </section>
          )}
          <section className="rd-notes">
            <h2>
              <NotebookPen />
              Notes personnelles
            </h2>
            {item.notes && <div className="rd-note-body">{prose(item.notes)}</div>}
            <button type="button" disabled={busy} onClick={() => setWriting(true)}>
              <Pencil />
              {item.notes ? 'Modifier mes notes' : 'Ajouter une note'}
            </button>
          </section>
          {partial && <ReviewBlock question={item.question} answer={item.answer} />}
          {exercises.map((exercise) => (
            <ReviewBlock key={exercise.question} {...exercise} />
          ))}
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
                          : (f.size / 1048576).toLocaleString('fr-CH', {
                              maximumFractionDigits: 1,
                            }) + ' Mo'}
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
              {links.map((link, i) => {
                const url = sourceUrl(link.url);
                if (!url) return <p key={i}>{link.label || 'Référence sans lien valide'}</p>;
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
          {tags.length > 0 && (
            <section>
              <h2>Mots-clés</h2>
              <ul>
                {tags.map((tag, i) => (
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
      {writing && <Notebook key={item.id} item={item} update={update} close={() => setWriting(false)} />}
    </article>
  );
}
