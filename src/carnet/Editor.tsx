'use client';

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
    ? Math.max(1, Math.ceil(f.size / 1024)) + ' Ko'
    : (f.size / 1048576).toLocaleString('fr-CH', { maximumFractionDigits: 1 }) + ' Mo';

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
    if (
      !saving.current &&
      (!dirty || window.confirm('Fermer la fiche et abandonner les modifications en cours ?'))
    )
      close();
  };
  const attach = (incoming: FileList | null) => {
    if (!incoming?.length || saving.current) return;
    const picked = Array.from(incoming);
    if (picked.some((f) => !/\.pdf$/i.test(f.name) || !f.size || f.size > 40 * 1048576)) {
      setError('Choisis des PDF non vides de 40 Mo maximum chacun.');
      return;
    }
    const next = [...files];
    for (const f of picked) {
      if (!next.some((v) => v.name === f.name && v.size === f.size && v.lastModified === f.lastModified))
        next.push(f);
    }
    if (next.length > 8) {
      setError('Ajoute huit PDF au maximum par enregistrement.');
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
        clean([other.title, other.authors, other.domain, ...other.tags].join(' ')).includes(
          clean(search.trim()),
        ),
    )
    .sort(
      (a, b) =>
        Number(draft.related.includes(b.id)) - Number(draft.related.includes(a.id)) ||
        a.title.localeCompare(b.title, 'fr'),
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
      setError('Une fiche accepte jusqu’à 100 mots-clés et 100 sources.');
      return;
    }
    if (JSON.stringify({ ...draft, tags }).length >= 600000) {
      setError('La fiche est trop longue. Répartis le contenu sur deux fiches.');
      return;
    }
    if (!draft.title.trim()) {
      setError('Donne un titre à la fiche.');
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
        setError('Indique une adresse web complète ou un DOI pour la source ' + (i + 1) + '.');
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
      setError(
        e instanceof Error ? e.message : 'Échec de l’enregistrement. Ton texte est toujours ici.',
      );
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
            {draft.paper
              ? isNew
                ? 'Nouvel article'
                : 'Modifier l’article'
              : isNew
                ? 'Nouvelle fiche'
                : 'Modifier la fiche'}
          </h2>
          <button
            type="button"
            className="ed-icon"
            onClick={dismiss}
            disabled={busy}
            aria-label="Fermer"
          >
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
                <Paperclip /> Joindre un PDF
              </button>
              <small>Jusqu’à 8 PDF à la fois, 40 Mo chacun</small>
            </div>
            {item.files.map((file) => (
              <div className="ed-file" key={file.id}>
                <FileText />
                <span>{file.name}</span>
                <small>Déjà joint</small>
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
                  aria-label={'Retirer ' + file.name}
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
              Titre
              <input
                name="title"
                required
                maxLength={300}
                {...field('title')}
                placeholder={draft.paper ? 'Titre de l’article' : 'Titre de la fiche'}
              />
            </label>
            <section className="ed-paper" aria-label="Suivi de publication">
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
                Ajouter à Mes articles
              </label>
              {draft.paper ? (
                <div className="ed-group" id="ed-paper-fields">
                  <div className="ed-pair">
                    <label>
                      Statut du manuscrit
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
                      Échéance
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
                    Revue
                    <input
                      maxLength={300}
                      value={draft.paper.venue}
                      onChange={(e) => patchPaper({ venue: e.target.value })}
                      placeholder="Nom de la revue"
                      list="ed-journals"
                    />
                  </label>
                  <datalist id="ed-journals">
                    {distinct(items.map((i) => i.paper?.venue || ''))
                      .sort((a, b) => a.localeCompare(b, 'fr'))
                      .map((venue) => (
                        <option key={venue} value={venue} />
                      ))}
                  </datalist>
                  <label>
                    Prochaine étape
                    <input
                      maxLength={500}
                      value={draft.paper.next}
                      onChange={(e) => patchPaper({ next: e.target.value })}
                      placeholder="Ex. préparer la réponse aux évaluateurs"
                    />
                  </label>
                  <small>Le suivi reste privé, même avec le statut « Publié ».</small>
                </div>
              ) : (
                item.paper && (
                  <small>
                    En enregistrant, tu retireras le suivi de publication. La fiche et les PDF seront
                    conservés.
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
                  Domaine
                  <input list="ed-domains" {...field('domain')} placeholder="Classement automatique" />
                </label>
                <small>
                  {draft.autoDomain && draft.domain ? (
                    <button
                      type="button"
                      className="text-action"
                      onClick={() => patch({ autoDomain: false })}
                    >
                      Garder ce domaine
                    </button>
                  ) : draft.domain.trim() ? (
                    'Domaine manuel. Vide le champ pour rétablir le classement automatique.'
                  ) : (
                    'La bibliothèque choisira le domaine à l’enregistrement.'
                  )}
                </small>
              </div>
            </div>
            <datalist id="ed-types">
              {distinct([
                'Note',
                'Théorie',
                'Concept',
                'Article',
                'Livre',
                'Méthode',
                'Cours',
                'Idée',
                ...items.map((v) => v.kind),
              ]).map((kind) => (
                <option value={kind} key={kind} />
              ))}
            </datalist>
            <datalist id="ed-domains">
              {distinct(items.map((v) => v.domain))
                .sort((a, b) => a.localeCompare(b, 'fr'))
                .map((domain) => (
                  <option value={domain} key={domain} />
                ))}
            </datalist>
            <label>
              Résumé
              <textarea
                rows={2}
                maxLength={2400}
                {...field('summary')}
                placeholder="L’idée à retenir en une phrase"
              />
            </label>
            <label>
              Contenu
              <textarea
                rows={7}
                maxLength={250000}
                {...field('body')}
                placeholder="Explication, exemples, limites ou texte libre…"
              />
              <small>## pour un sous-titre, **texte** pour le gras</small>
            </label>
            <label>
              Mots-clés
              <input
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="Sépare les mots-clés par des virgules"
              />
            </label>
            <div className="ed-sections">
              <details>
                <summary>
                  <BookOpen />
                  Sources et liens kDrive{draft.links.length ? ' (' + draft.links.length + ')' : ''}
                  <ChevronDown />
                </summary>
                <div className="ed-group">
                  <small>
                    Pour kDrive, copie le lien privé du fichier. Aucun partage public n’est nécessaire.
                  </small>
                  <div className="ed-pair ed-authors">
                    <label>
                      Auteurs
                      <input {...field('authors')} />
                    </label>
                    <label>
                      Année
                      <input {...field('year')} inputMode="numeric" />
                    </label>
                  </div>
                  {draft.links.map((link, i) => (
                    <div className="ed-source" key={i}>
                      <label>
                        Référence {i + 1}
                        <input
                          value={link.label}
                          onChange={(e) => updateLink(i, { label: e.target.value })}
                          placeholder="Titre, auteur, page…"
                        />
                      </label>
                      <label>
                        Adresse, lien privé kDrive ou DOI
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
                        aria-label={'Retirer la référence ' + (i + 1)}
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
                    <Plus /> Ajouter une source ou un lien kDrive
                  </button>
                </div>
              </details>
              <details>
                <summary>
                  <Link2 />
                  Fiches liées{draft.related.length ? ' (' + draft.related.length + ')' : ''}
                  <ChevronDown />
                </summary>
                <div className="ed-group">
                  <div className="ed-search">
                    <Search />
                    <input
                      type="search"
                      aria-label="Rechercher une fiche à lier"
                      placeholder="Titre, auteur ou mot-clé"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.preventDefault();
                      }}
                    />
                  </div>
                  <div className="ed-results">
                    {choices.length === 0 && <small>Aucune autre fiche à afficher.</small>}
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
                        {v.title}
                      </label>
                    ))}
                  </div>
                </div>
              </details>
              <details>
                <summary>
                  <NotebookPen />
                  Notes et révision
                  <ChevronDown />
                </summary>
                <div className="ed-group">
                  <label>
                    Notes personnelles
                    <textarea maxLength={150000} {...field('notes')} rows={4} />
                  </label>
                  <label>
                    Question de révision
                    <textarea {...field('question')} rows={2} />
                  </label>
                  <label>
                    Réponse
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
            Annuler
          </button>
          <button type="submit" className="ed-save" disabled={busy}>
            {busy ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </footer>
      </form>
      {drag && (
        <div className="ed-drop">
          <Paperclip /> Déposer les PDF ici
        </div>
      )}
    </dialog>
  );
}
