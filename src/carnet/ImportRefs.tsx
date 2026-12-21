import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Check, ClipboardPaste, FileUp, X } from 'lucide-react';
import { empty } from './store';
import type { Entry } from './types';
import {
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
  items: Entry[];
  save: (item: Entry, files: File[]) => Promise<void>;
  close: () => void;
  openEntry: (id: string) => void;
};
type Row = { entry: Entry; existing?: boolean };
const num = (n: number, one: string, plural = one + 's') => n + ' ' + (n === 1 ? one : plural);

export default function ImportRefs({ items, save, close, openEntry }: Props) {
  const modal = useRef<HTMLDialogElement>(null),
    picker = useRef<HTMLInputElement>(null),
    doiText = useRef<HTMLTextAreaElement>(null);
  const task = useRef<AbortController | null>(null);
  const [mode, setMode] = useState<'doi' | 'ris'>('doi'),
    [dois, setDois] = useState(''),
    [ris, setRis] = useState('');
  const [domain, setDomain] = useState('');
  const [detailed, setDetailed] = useState(true);
  const [queued, setQueued] = useState(0);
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
  const available = rows.filter((r) => !r.existing && !saved.has(r.entry.id));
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
    setFraction(0);
    setRows([]);
    setSaved(new Set());
    setQueued(0);
    setSelected(new Set());
    setInfo('');
    setError('');
  };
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
        let requested = false,
          networkFailures = 0;
        for (let i = 0; i < ids.length; i++) {
          const id = ids[i];
          if (job.signal.aborted) {
            failed.push(...ids.slice(i));
            break;
          }
          setFraction(i / ids.length);
          setProgress('Recherche de la référence ' + (i + 1) + ' sur ' + ids.length + '…');
          const previous = index.dois.get(id);
          if (previous) {
            add(previous);
            continue;
          }
          // At most one lookup at a time; keep inside both registries’ public limits.
          if (requested) await new Promise<void>((resolve) => setTimeout(resolve, 650));
          if (job.signal.aborted) {
            failed.push(...ids.slice(i));
            break;
          }
          requested = true;
          const call = new AbortController(),
            stop = () => call.abort();
          job.signal.addEventListener('abort', stop);
          const timer = setTimeout(stop, 15000);
          try {
            const ref = await lookupDOI(id, call.signal);
            add({ ...empty(), ...ref });
            networkFailures = 0;
          } catch (e) {
            const reason = e instanceof Error ? e.message : '';
            networkFailures = reason === '404' ? 0 : networkFailures + 1;
            if (job.signal.aborted || ['403', '429', '503'].includes(reason) || networkFailures >= 3) {
              failed.push(...ids.slice(i));
              notes.push(
                job.signal.aborted
                  ? 'Recherche interrompue.'
                  : 'Service temporairement indisponible. Réessaie plus tard.',
              );
              break;
            }
            failed.push(id);
          } finally {
            clearTimeout(timer);
            job.signal.removeEventListener('abort', stop);
          }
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
      for (let i = 0; i < chosen.length; i++) {
        if (job.signal.aborted) break;
        const entry = chosen[i].entry;
        const doi = mode === 'doi' && detailed ? doiKey(entry.links[0]?.url ?? '') : '';
        setFraction(i / chosen.length);
        setProgress('Enregistrement de la fiche ' + (i + 1) + ' sur ' + chosen.length + '…');
        const record = { ...entry, domain: domain.trim() };
        if (doi)
          record.study = {
            state: 'queued',
            doi,
            ticket: crypto.randomUUID(),
            original: { summary: entry.summary, body: entry.body },
          };
        await save(record, []);
        if (!task.current) return;
        if (doi) setQueued((count) => count + 1);
        setSaved((prev) => new Set(prev).add(entry.id));
        setSelected((prev) => {
          const next = new Set(prev);
          next.delete(entry.id);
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
            {available.length > 0 && mode === 'doi' && (
              <div className="imp-study">
                <input
                  id="imp-details"
                  type="checkbox"
                  checked={detailed}
                  onChange={(e) => setDetailed(e.target.checked)}
                  disabled={busy}
                  aria-describedby="imp-study-info"
                />
                <label htmlFor="imp-details">Créer des fiches détaillées en français</label>
                <small id="imp-study-info">
                  ChatGPT traite les nouveaux DOI par petits lots, chaque heure. Seuls les DOI lui sont
                  transmis. Tes notes et tes PDF restent privés. Le niveau de détail dépend des sources
                  accessibles.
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
                  placeholder="Choisir ou créer"
                />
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
            ) : (
              <p role="status" className="imp-ready">
                {saved.size
                  ? 'Les fiches sont dans ta bibliothèque.'
                  : 'Ces références sont déjà dans ta bibliothèque.'}
              </p>
            )}
            {!busy && queued > 0 && (
              <p role="status" className="imp-ready">
                {num(queued, 'fiche détaillée en attente', 'fiches détaillées en attente')}. Tu peux
                fermer cette fenêtre.
              </p>
            )}
            {rows.map(({ entry: e, existing }) => {
              const added = saved.has(e.id);
              const meta = [e.authors, e.year].filter(Boolean).join(' · ');
              return (
                <div key={e.id} className="imp-row">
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
                      {(existing || added) && (
                        <b>
                          {added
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
                      className="round"
                      aria-label={'Ouvrir ' + e.title}
                      title="Ouvrir la fiche"
                      disabled={busy}
                      onClick={() => pick(e.id)}
                    >
                      <BookOpen />
                    </button>
                  )}
                </div>
              );
            })}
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
            <span role="status">{stopping ? 'Arrêt après la fiche en cours…' : progress}</span>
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
