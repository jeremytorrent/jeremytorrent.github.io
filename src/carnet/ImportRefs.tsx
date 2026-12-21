import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Check, FileUp, X } from 'lucide-react';
import { empty } from './store';
import type { Entry } from './types';
import { doiInput, duplicateIndex, fromRIS, lookupDOI, maxDois, maxRefs, maxSize } from './references';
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
    picker = useRef<HTMLInputElement>(null);
  const task = useRef<AbortController | null>(null);
  const [mode, setMode] = useState<'doi' | 'ris'>('doi'),
    [dois, setDois] = useState(''),
    [ris, setRis] = useState('');
  const [domain, setDomain] = useState('');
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
  const clear = () => {
    setRows([]);
    setSaved(new Set());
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
  async function readFile(file: File) {
    if (task.current) return;
    clear();
    setRis('');
    if (file.size > maxSize)
      return setError('Le fichier dépasse 5 Mo. Exporte une sélection plus petite depuis Zotero.');
    const job = (task.current = new AbortController());
    setProgress('Lecture du fichier…');
    try {
      const value = await file.text();
      if (!job.signal.aborted) setRis(value);
    } catch {
      setError('Lecture impossible. Colle le texte de ton export RIS.');
    } finally {
      finish(job);
    }
  }
  async function preview() {
    if (task.current) return;
    const job = (task.current = new AbortController());
    clear();
    const list: Row[] = [],
      local = duplicateIndex([]),
      failed: string[] = [],
      notes: string[] = [];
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
    }
    try {
      if (mode === 'ris') {
        const { results, ignored } = fromRIS(source);
        for (const r of results) add({ ...empty(), ...r });
        if (ignored)
          notes.push(num(ignored, 'notice sans titre ignorée', 'notices sans titre ignorées') + '.');
      } else {
        const ids = doiInput(dois);
        for (let i = 0; i < ids.length; i++) {
          if (job.signal.aborted) return;
          const id = ids[i],
            previous = index.dois.get(id);
          setProgress('Recherche de la référence ' + (i + 1) + ' sur ' + ids.length + '…');
          if (previous) {
            add(previous);
            continue;
          }
          // Crossref public pool: one request at a time, fewer than five per second.
          if (i) await new Promise<void>((resolve) => setTimeout(resolve, 300));
          if (job.signal.aborted) return;
          const call = new AbortController(),
            stop = () => call.abort();
          job.signal.addEventListener('abort', stop);
          const timer = setTimeout(stop, 10000);
          try {
            const ref = await lookupDOI(id, call.signal);
            add({ ...empty(), ...ref });
          } catch (e) {
            if (job.signal.aborted) return;
            if (e instanceof Error && ['429', '403', '503'].includes(e.message)) {
              failed.push(...ids.slice(i));
              break;
            }
            failed.push(id);
            if (call.signal.aborted || failed.length >= 4) {
              failed.push(...ids.slice(i + 1));
              break;
            }
          } finally {
            clearTimeout(timer);
            job.signal.removeEventListener('abort', stop);
          }
        }
      }
      if (job.signal.aborted) return;
      if (repeated) notes.push(num(repeated, 'doublon écarté', 'doublons écartés') + '.');
      if (failed.length)
        notes.push(
          'Crossref n’a pas pu fournir ces références. Réessaie plus tard ou utilise un export RIS. ' +
            failed.join(', '),
        );
      setRows(list);
      setSelected(new Set(list.filter((r) => !r.existing).map((r) => r.entry.id)));
      if (list.length) setInfo(notes.join(' '));
      else setError(notes.join(' ') || 'Aucune référence à afficher.');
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
        setProgress('Enregistrement de la fiche ' + (i + 1) + ' sur ' + chosen.length + '…');
        await save({ ...entry, domain: domain.trim() }, []);
        if (!task.current) return;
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
        {!rows.length ? (
          <fieldset disabled={busy}>
            <div className="imp-modes">
              <button
                aria-pressed={mode === 'doi'}
                onClick={() => {
                  setMode('doi');
                  setError('');
                }}
              >
                DOI
              </button>
              <button
                aria-pressed={mode === 'ris'}
                onClick={() => {
                  setMode('ris');
                  setError('');
                }}
              >
                Zotero · RIS
              </button>
            </div>
            {mode === 'doi' ? (
              <>
                <label>
                  DOI ou liens doi.org
                  <textarea
                    autoCapitalize="none"
                    autoComplete="off"
                    spellCheck={false}
                    rows={5}
                    maxLength={15000}
                    value={dois}
                    onChange={(e) => setDois(e.target.value)}
                    placeholder={'10.1287/orsc.2.1.71\nhttps://doi.org/10.2307/2095101'}
                  />
                </label>
                <small>
                  Un DOI par ligne, jusqu’à {maxDois}. En cliquant sur « Prévisualiser », tu envoies les
                  DOI à Crossref pour récupérer les références manquantes. Tes notes et tes PDF restent
                  privés.
                </small>
              </>
            ) : (
              <>
                <p>Dans Zotero, sélectionne tes références, puis exporte-les au format RIS en UTF-8.</p>
                <input
                  hidden
                  type="file"
                  ref={picker}
                  accept=".ris,.txt,application/x-research-info-systems"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void readFile(f);
                    e.target.value = '';
                  }}
                />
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
            {info && <p className="imp-info">{info}</p>}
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
            <button className="solid" disabled={!source.trim()} onClick={preview}>
              Prévisualiser
            </button>
          </>
        )}
      </footer>
    </dialog>
  );
}
