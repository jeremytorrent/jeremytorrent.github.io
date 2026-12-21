import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Check, ClipboardPaste, FileUp, X } from 'lucide-react';
import { empty } from './store';
import { studyLabel } from './study';
import { useDialogHistory } from './navigation';
import type { Entry } from './types';
import {
  batchSize,
  lookupBatch,
  doiKey,
  extractDOIs,
  duplicateIndex,
  fromRIS,
  lookupDOI,
  maxDois,
  maxRefs,
  maxSize,
} from './references';
import './imports.css';

type Props = {
  initialDois?: string;
  items: Entry[];
  saveBatch: (entries: Entry[]) => Promise<void>;
  close: () => void;
  openEntry: (id: string) => void;
};
type Row = { entry: Entry; existing?: boolean };
const num = (n: number, one: string, plural = one + 's') => n + ' ' + (n === 1 ? one : plural);

export default function ImportRefs({ items, saveBatch, close, openEntry, initialDois }: Props) {
  const modal = useRef<HTMLDialogElement>(null),
    picker = useRef<HTMLInputElement>(null),
    doiText = useRef<HTMLTextAreaElement>(null);
  const task = useRef<AbortController | null>(null);
  const [mode, setMode] = useState<'doi' | 'ris'>('doi'),
    [dois, setDois] = useState(initialDois ?? ''),
    [ris, setRis] = useState('');
  const [domain, setDomain] = useState('');
  const [detailed, setDetailed] = useState(true);
  const [selectChat, setSelectChat] = useState(false);
  const [rows, setRows] = useState<Row[]>([]),
    [selected, setSelected] = useState(new Set<string>()),
    [saved, setSaved] = useState(new Set<string>());
  const [info, setInfo] = useState(''),
    [error, setError] = useState(''),
    [progress, setProgress] = useState('');
  const [saving, setSaving] = useState(false),
    [stopping, setStopping] = useState(false);
  const busy = !!progress;
  const index = useMemo(() => duplicateIndex(items), [items]);
  // A preview can stay open while the server completes the reading cards.
  const live = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  const studies = [...saved].map((id) => live.get(id)?.study?.state);
  const queued = studies.filter((s) => s === 'queued').length;
  const ready = studies.filter((s) => s === 'ready').length;
  const limited = studies.filter((s) => s === 'limited').length;
  const available = rows.filter((r) => !r.existing && !saved.has(r.entry.id));
  const doiCount = available.filter(
    ({ entry }) => selected.has(entry.id) && doiKey(entry.links[0]?.url ?? ''),
  ).length;
  const hasDoi = doiCount > 0 || available.some(({ entry }) => doiKey(entry.links[0]?.url ?? ''));
  const inChat = [...saved].filter((id) => live.get(id)?.chatRequest).length;
  const source = mode === 'doi' ? dois : ris;
  const [missing, setMissing] = useState<string[]>([]);
  const [fraction, setFraction] = useState(0);
  const parsed = useMemo(() => {
    if (mode !== 'doi' || !dois.trim()) return null;
    try {
      return extractDOIs(dois);
    } catch (e) {
      return e instanceof Error ? e.message : 'Vérifie tes DOI.';
    }
  }, [dois, mode]);
  const reset = mode === 'doi' ? setDois : setRis;
  const clear = () => {
    setMissing([]);
    setSelectChat(false);
    setFraction(0);
    setRows([]);
    setSaved(new Set());
    setSelected(new Set());
    setInfo('');
    setError('');
  };
  useDialogHistory(modal);
  useEffect(() => {
    const d = modal.current!,
      old = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    d.showModal();
    return () => {
      task.current?.abort();
      task.current = null;
      d.close();
      document.body.style.overflow = old;
    };
  }, []);
  function dismiss() {
    if (saving) return;
    task.current?.abort();
    close();
  }
  function finish(job: AbortController) {
    if (task.current === job) {
      task.current = null;
      setProgress('');
      setSaving(false);
      setStopping(false);
    }
  }
  async function pasteDOIs() {
    const field = doiText.current;
    if (!field || task.current) return;
    try {
      // Only request clipboard access in response to the user's explicit click.
      const text = await navigator.clipboard.readText();
      if (field !== doiText.current || task.current) return;
      if (!text.trim()) {
        field.focus();
        setError('Le presse-papiers ne contient pas de texte. Colle tes DOI dans le champ.');
        return;
      }
      const value = field.value ? field.value.trimEnd() + '\n' + text : text;
      clear();
      setDois(value);
    } catch {
      if (field !== doiText.current || task.current) return;
      field.focus();
      setError('Colle tes DOI directement dans le champ avec un appui long, Ctrl + V ou ⌘ + V.');
    }
  }
  async function readFile(file: File) {
    if (task.current) return;
    clear();
    if (file.size > maxSize)
      return setError('Le fichier dépasse 5 Mo. Choisis une sélection plus petite.');
    const job = (task.current = new AbortController());
    setProgress('Lecture du fichier…');
    try {
      const value = await file.text();
      if (!job.signal.aborted) reset(value);
    } catch {
      setError('Lecture impossible. Colle les références directement.');
    } finally {
      finish(job);
    }
  }
  async function preview(retry = false) {
    if (task.current) return;
    const job = (task.current = new AbortController());
    if (!retry) clear();
    else {
      setMissing([]);
      setInfo('');
      setError('');
      setFraction(0);
    }
    const list: Row[] = retry ? [...rows] : [],
      local = duplicateIndex(list.map((l) => l.entry)),
      failed: string[] = [],
      notes: string[] = [];
    const marked = retry ? new Set(selected) : new Set<string>();
    let repeated = 0;
    function add(entry: Entry) {
      const match = index.find(entry);
      const shown = match ?? entry;
      if (local.find(shown)) {
        repeated++;
        return;
      }
      local.add(shown);
      list.push({ entry: shown, existing: !!match });
      if (!match) marked.add(shown.id);
    }
    try {
      if (mode === 'ris') {
        const { results, ignored } = fromRIS(source);
        for (const ref of results) add({ ...empty(), ...ref });
        if (ignored)
          notes.push(num(ignored, 'notice sans titre ignorée', 'notices sans titre ignorées') + '.');
      } else {
        if (typeof parsed === 'string') throw Error(parsed);
        if (!parsed?.ids.length)
          throw Error('Aucun DOI reconnu. Vérifie le texte ou essaie un export RIS.');
        const ids = retry ? missing : parsed.ids;
        if (!retry) {
          repeated = parsed.repeated;
          if (parsed.ignored)
            notes.push(num(parsed.ignored, 'DOI invalide écarté', 'DOI invalides écartés') + '.');
        }
        const pending = ids.filter((id) => !index.dois.has(id));
        const grouped = pending.filter((id) => !id.startsWith('10.5281/zenodo.'));
        const found = new Map<string, Entry>();
        let networkFailures = 0,
          nextRequest = 0,
          nextBatch = 0;
        async function request<T>(batch: boolean, lookup: (signal: AbortSignal) => Promise<T>) {
          // Keep only one request active and leave a full second between Crossref list queries.
          const delay = Math.max(nextRequest, batch ? nextBatch : 0) - Date.now();
          if (delay > 0 && !job.signal.aborted) {
            await new Promise<void>((resolve) => {
              const wake = () => {
                clearTimeout(timer);
                job.signal.removeEventListener('abort', wake);
                resolve();
              };
              const timer = setTimeout(wake, delay);
              job.signal.addEventListener('abort', wake);
            });
          }
          job.signal.throwIfAborted();
          const call = new AbortController(),
            stop = () => call.abort();
          job.signal.addEventListener('abort', stop);
          const timer = setTimeout(stop, 15000);
          nextRequest = Date.now() + 650;
          if (batch) nextBatch = Date.now() + 1050;
          try {
            const result = await lookup(call.signal);
            networkFailures = 0;
            return result;
          } catch (e) {
            const reason = e instanceof Error ? e.message : '';
            networkFailures = reason === '404' ? 0 : networkFailures + 1;
            if (job.signal.aborted || ['403', '429', '503'].includes(reason) || networkFailures >= 3)
              throw e;
          } finally {
            clearTimeout(timer);
            job.signal.removeEventListener('abort', stop);
          }
        }
        try {
          if (grouped.length > 5) {
            for (let start = 0; start < grouped.length; start += batchSize) {
              const batch = grouped.slice(start, start + batchSize);
              setFraction((ids.length - pending.length + found.size) / ids.length);
              setProgress(
                'Recherche groupée · ' +
                  (start + 1) +
                  ' à ' +
                  (start + batch.length) +
                  ' sur ' +
                  grouped.length +
                  '…',
              );
              const matches = await request(true, (signal) => lookupBatch(batch, signal));
              if (matches) for (const [id, ref] of matches) found.set(id, { ...empty(), ...ref });
            }
          }
          // This includes DataCite, long identifiers and incomplete Crossref responses.
          const remaining = pending.filter((id) => !found.has(id));
          for (let i = 0; i < remaining.length; i++) {
            const id = remaining[i];
            setFraction((ids.length - remaining.length + i) / ids.length);
            setProgress('Recherche individuelle · ' + (i + 1) + ' sur ' + remaining.length + '…');
            const ref = await request(false, (signal) => lookupDOI(id, signal));
            if (ref) found.set(id, { ...empty(), ...ref });
          }
        } catch {
          notes.push(
            job.signal.aborted
              ? 'Recherche interrompue.'
              : 'Service temporairement indisponible. Réessaie plus tard.',
          );
        }
        // Keep both successful and unprocessed items in paste order, even after cancellation.
        for (const id of ids) {
          const entry = index.dois.get(id) ?? found.get(id);
          if (entry) add(entry);
          else failed.push(id);
        }
      }
      if (task.current !== job) return;
      if (repeated) notes.push(num(repeated, 'doublon écarté', 'doublons écartés') + '.');
      setMissing(failed);
      setRows(list);
      setSelected(marked);
      setInfo(notes.join(' '));
      if (!list.length && !failed.length) setError('Aucune référence à afficher.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Vérifie les références et réessaie.');
    } finally {
      finish(job);
    }
  }
  async function commit() {
    if (task.current || !selected.size) return;
    const job = (task.current = new AbortController());
    const chosen = available.filter((r) => selected.has(r.entry.id));
    setSaving(true);
    setError('');
    try {
      const encoder = new TextEncoder();
      for (let i = 0; i < chosen.length && !job.signal.aborted;) {
        const batch: Entry[] = [];
        let bytes = 0;
        while (i + batch.length < chosen.length && batch.length < 50) {
          const entry = chosen[i + batch.length].entry;
          const doi = doiKey(entry.links[0]?.url ?? '');
          const record = { ...entry, domain: domain.trim() };
          if (doi && selectChat) record.chatRequest = { doi, ticket: crypto.randomUUID() };
          if (doi && detailed)
            record.study = {
              state: 'queued',
              doi,
              ticket: crypto.randomUUID(),
              original: { summary: entry.summary, body: entry.body },
            };
          const size = encoder.encode(JSON.stringify(record)).length + 16;
          if (batch.length && bytes + size > 512 * 1024) break;
          bytes += size;
          batch.push(record);
        }
        setFraction(i / chosen.length);
        setProgress(
          batch.length === 1
            ? 'Enregistrement de la fiche ' + (i + 1) + ' sur ' + chosen.length + '…'
            : 'Enregistrement des fiches ' +
                (i + 1) +
                ' à ' +
                (i + batch.length) +
                ' sur ' +
                chosen.length +
                '…',
        );
        // Let an in-flight transaction finish. Stop only between confirmed batches.
        await saveBatch(batch);
        if (task.current !== job) return;
        i += batch.length;
        setSaved((prev) => {
          const next = new Set(prev);
          for (const e of batch) next.add(e.id);
          return next;
        });
        setSelected((prev) => {
          const next = new Set(prev);
          for (const e of batch) next.delete(e.id);
          return next;
        });
      }
    } catch {
      setError(
        'Enregistrement interrompu. Les fiches ajoutées sont conservées. Actualise la bibliothèque avant de relancer l’import si la connexion a été coupée.',
      );
    } finally {
      finish(job);
    }
  }
  function toggle(id: string) {
    setSelected((old) => {
      const next = new Set(old);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  const pick = (id: string) => {
    close();
    openEntry(id);
  };
  return (
    <dialog
      ref={modal}
      className="ref-import"
      aria-labelledby="import-heading"
      onCancel={(e) => {
        e.preventDefault();
        dismiss();
      }}
    >
      <header>
        <h2 id="import-heading">Importer des références</h2>
        <button className="round" aria-label="Fermer" disabled={saving} onClick={dismiss}>
          <X />
        </button>
      </header>
      <div className="imp-scroll" key={rows.length ? 'preview' : 'source'}>
        {info && <p className="imp-info">{info}</p>}
        {missing.length > 0 && (
          <div className="imp-missing">
            <details>
              <summary>{num(missing.length, 'DOI à reprendre', 'DOI à reprendre')}</summary>
              <p>
                Ces DOI restent introuvables ou n’ont pas encore été vérifiés. Tu peux copier cette
                liste.
              </p>
              <pre>{missing.join('\n')}</pre>
            </details>
            <button className="basic" disabled={busy} onClick={() => void preview(true)}>
              Réessayer les DOI manquants
            </button>
          </div>
        )}
        {!rows.length ? (
          <fieldset disabled={busy}>
            <div className="imp-modes">
              <button
                aria-pressed={mode === 'doi'}
                onClick={() => {
                  setMode('doi');
                  clear();
                }}
              >
                DOI
              </button>
              <button
                aria-pressed={mode === 'ris'}
                onClick={() => {
                  setMode('ris');
                  clear();
                }}
              >
                Zotero · RIS
              </button>
            </div>
            <input
              hidden
              type="file"
              ref={picker}
              accept={
                mode === 'doi'
                  ? '.txt,.csv,.tsv,text/plain,text/csv,text/tab-separated-values'
                  : '.ris,.txt,application/x-research-info-systems'
              }
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void readFile(file);
                e.target.value = '';
              }}
            />
            {mode === 'doi' ? (
              <>
                <div className="imp-paste">
                  <div className="imp-paste-head">
                    <label htmlFor="imp-dois">Colle un ou plusieurs DOI</label>
                    {typeof navigator.clipboard?.readText === 'function' && (
                      <button className="basic" onClick={pasteDOIs}>
                        <ClipboardPaste size={17} aria-hidden="true" />
                        {dois.trim() ? 'Coller à la suite' : 'Coller'}
                      </button>
                    )}
                  </div>
                  <textarea
                    id="imp-dois"
                    ref={doiText}
                    aria-describedby="imp-dois-hint"
                    autoCorrect="off"
                    autoCapitalize="none"
                    autoComplete="off"
                    spellCheck={false}
                    rows={5}
                    value={dois}
                    onChange={(e) => {
                      clear();
                      setDois(e.target.value);
                    }}
                    placeholder={'10.1287/orsc.2.1.71\nhttps://doi.org/10.2307/2095101'}
                  />
                  <small id="imp-dois-hint">
                    Jusqu’à {maxDois} DOI par lot. Tu peux aussi coller des liens ou une bibliographie
                    complète contenant des DOI.
                  </small>
                </div>
                {typeof parsed === 'string' ? (
                  <p role="alert">{parsed}</p>
                ) : (
                  parsed &&
                  (parsed.ids.length ? (
                    <details className="imp-detected">
                      <summary>
                        {num(parsed.ids.length, 'DOI détecté', 'DOI détectés')} sur {maxDois}{' '}
                        {parsed.repeated > 0 ? ' · ' + num(parsed.repeated, 'doublon') : ''}
                      </summary>
                      <pre>{parsed.ids.join('\n')}</pre>
                    </details>
                  ) : (
                    <small>Aucun DOI détecté. Vérifie le texte ou utilise un fichier RIS.</small>
                  ))
                )}
                <button className="text-action imp-file" onClick={() => picker.current?.click()}>
                  <FileUp size={18} aria-hidden="true" />
                  Ou choisir un fichier CSV, TSV ou TXT (5 Mo max.)
                </button>
                <small>
                  Ton appareil détecte les DOI. « Prévisualiser » transmet seulement les DOI absents de
                  ta bibliothèque à Crossref ou DataCite.
                </small>
              </>
            ) : (
              <>
                <p>Dans Zotero, sélectionne tes références, puis exporte-les au format RIS en UTF-8.</p>
                <button className="basic" onClick={() => picker.current?.click()}>
                  <FileUp />
                  Choisir un fichier RIS
                </button>
                <label>
                  Ou colle le texte RIS
                  <textarea
                    rows={4}
                    spellCheck={false}
                    autoCapitalize="none"
                    autoComplete="off"
                    value={ris}
                    onChange={(e) => setRis(e.target.value)}
                    placeholder={'TY  - JOUR\nTI  - …\nER  -'}
                  />
                </label>
                <small>
                  Lecture locale, jusqu’à {maxRefs} références et 5 Mo. Seules les fiches que tu valides
                  seront enregistrées. Les fichiers joints et les notes Zotero sont exclus.
                </small>
              </>
            )}
          </fieldset>
        ) : (
          <>
            {hasDoi && (
              <div className="imp-study">
                <input
                  id="imp-details"
                  type="checkbox"
                  checked={detailed}
                  onChange={(e) => setDetailed(e.target.checked)}
                  disabled={busy}
                  aria-describedby="imp-study-info"
                />
                <label htmlFor="imp-details">Préparer les fiches dès l’import ({doiCount} DOI)</label>
                <small id="imp-study-info">
                  Avec une clé active dans « Mon espace », OpenAI ou Gemini analyse chaque source
                  publique disponible. Des frais par DOI peuvent s’appliquer. Sans clé, tu reçois un
                  guide de lecture. Tes notes et tes PDF privés restent dans la bibliothèque.{' '}
                  {doiCount >= 20 &&
                    'Un gros lot peut prendre plusieurs heures. Tu peux quitter la page après confirmation de l’enregistrement.'}
                </small>
                <input
                  id="imp-chat"
                  type="checkbox"
                  checked={selectChat}
                  onChange={(e) => setSelectChat(e.target.checked)}
                  disabled={busy}
                  aria-describedby="imp-chat-info"
                />
                <label htmlFor="imp-chat">Ajouter ces DOI à ma sélection ChatGPT</label>
                <small id="imp-chat-info">
                  Facultatif. Pour les approfondir dans la conversation avec Supabase, écris «
                  Approfondis ma sélection » après l’import.
                </small>
              </div>
            )}
            {available.length > 0 && (
              <label>
                Domaine des nouvelles fiches (facultatif)
                <input
                  disabled={busy}
                  value={domain}
                  onChange={(e) => setDomain(e.target.value)}
                  maxLength={100}
                  list="import-domains"
                  placeholder="Automatique pour chaque fiche"
                />
                <small>
                  Laisse ce champ vide pour classer chaque fiche selon son sujet. Un domaine saisi ici
                  s’applique à tout le lot et restera prioritaire après l’analyse.
                </small>
                <datalist id="import-domains">
                  {Array.from(new Set(items.map((i) => i.domain).filter(Boolean))).map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
              </label>
            )}
            {available.length > 0 ? (
              <div className="imp-all">
                <span>{num(selected.size, 'fiche sélectionnée', 'fiches sélectionnées')}</span>
                <button
                  className="text-action"
                  disabled={busy}
                  onClick={() =>
                    setSelected(
                      selected.size === available.length
                        ? new Set()
                        : new Set(available.map((r) => r.entry.id)),
                    )
                  }
                >
                  {selected.size === available.length ? 'Tout désélectionner' : 'Tout sélectionner'}
                </button>
              </div>
            ) : null}
            {!busy &&
              (queued || ready || limited ? (
                <div role="status" className="imp-ready">
                  {queued > 0 && (
                    <p>
                      {num(queued, 'fiche en préparation', 'fiches en préparation')}. Tu peux fermer
                      cette fenêtre.
                    </p>
                  )}
                  {ready > 0 && <p>{num(ready, 'fiche prête', 'fiches prêtes')}.</p>}
                  {limited > 0 && (
                    <p>
                      {num(limited, 'référence sans analyse', 'références sans analyse')}. Ouvre la fiche
                      pour en savoir plus.
                    </p>
                  )}
                </div>
              ) : (
                !available.length && (
                  <p role="status" className="imp-ready">
                    {saved.size ? 'Import terminé.' : 'Ces références sont déjà dans ta bibliothèque.'}
                  </p>
                )
              ))}
            {!busy && inChat > 0 && (
              <p role="status" className="imp-info">
                {inChat} DOI dans ta sélection ChatGPT. Écris « Approfondis ma sélection » dans la
                conversation avec Supabase.
              </p>
            )}
            {saving && rows.length > 100 ? (
              <p className="imp-info">
                Laisse cette fenêtre ouverte pendant l’enregistrement. Tu peux arrêter après le lot en
                cours.
              </p>
            ) : (
              rows.map(({ entry, existing }) => {
                const added = saved.has(entry.id);
                const e = live.get(entry.id) ?? entry;
                const single = rows.length === 1 && (existing || added);
                const meta = [e.authors, e.year].filter(Boolean).join(' · ');
                return (
                  <div key={e.id} className={single ? 'imp-row imp-single' : 'imp-row'}>
                    <label>
                      {added || existing ? (
                        <Check aria-hidden="true" />
                      ) : (
                        <input
                          type="checkbox"
                          checked={selected.has(e.id)}
                          onChange={() => toggle(e.id)}
                          disabled={busy}
                        />
                      )}
                      <span>
                        {e.title}
                        {meta && <small>{meta}</small>}
                        {e.links[0] && <small>{e.links[0].label}</small>}
                        {(existing || added) && e.domain && (
                          <small>
                            {e.domain}
                            {e.autoDomain ? ' · Classement automatique' : ''}
                          </small>
                        )}
                        {(existing || added) && (
                          <b>
                            {e.study && !e.archived
                              ? studyLabel(e.study)
                              : added
                                ? 'Ajoutée'
                                : e.archived
                                  ? 'Déjà dans les archives'
                                  : 'Déjà dans la bibliothèque'}
                          </b>
                        )}
                      </span>
                    </label>
                    {(existing || added) && (
                      <button
                        className={single ? 'basic' : 'round'}
                        aria-label={single ? undefined : 'Ouvrir ' + e.title}
                        title="Ouvrir la fiche"
                        disabled={busy}
                        onClick={() => pick(e.id)}
                      >
                        <BookOpen aria-hidden="true" />
                        {single && 'Ouvrir la fiche'}
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </>
        )}
      </div>
      <footer>
        {error && <p role="alert">{error}</p>}
        {busy ? (
          <>
            <progress
              className="imp-progress"
              aria-label="Progression de l’import"
              max={1}
              value={fraction}
            />
            <span role="status">{stopping ? 'Arrêt après le lot en cours…' : progress}</span>
            <button
              className="basic"
              disabled={stopping}
              onClick={() => {
                task.current?.abort();
                if (saving) setStopping(true);
              }}
            >
              Arrêter
            </button>
          </>
        ) : rows.length ? (
          <>
            {saved.size > 0 && (
              <span role="status">{num(saved.size, 'fiche ajoutée', 'fiches ajoutées')}</span>
            )}
            <button className="text-action" onClick={clear}>
              {saved.size ? 'Nouvel import' : 'Retour'}
            </button>
            {available.length > 0 ? (
              <button className="solid" disabled={!selected.size} onClick={commit}>
                Importer ({selected.size})
              </button>
            ) : (
              <button className="solid" onClick={dismiss}>
                Terminer
              </button>
            )}
          </>
        ) : (
          <>
            <button className="text-action" onClick={dismiss}>
              Annuler
            </button>
            <button
              className="solid"
              disabled={
                !source.trim() ||
                (mode === 'doi' && (!parsed || typeof parsed === 'string' || !parsed.ids.length))
              }
              onClick={() => void preview()}
            >
              Prévisualiser
            </button>
          </>
        )}
      </footer>
    </dialog>
  );
}
