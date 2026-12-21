import { displayTitle } from './types.ts';
import { Activity, useState, useEffect, useEffectEvent, useRef, useMemo, type SubmitEvent } from 'react';
import {
  BookOpen,
  Network,
  ScanSearch,
  Search,
  Star,
  Archive,
  Bookmark,
  LogOut,
  Settings2,
  Plus,
  Folder,
  FileText,
  RefreshCw,
  Download,
  ExternalLink,
  X,
  Layers,
  Menu,
  GraduationCap,
  Trash2,
  Files,
  FileInput,
  Inbox,
  NotebookPen,
} from 'lucide-react';
import type { Entry } from './types';
import { startRoute, useDialogHistory, useLibraryNavigation } from './navigation';
import { buildDiscovery } from './discovery';
import { isLegacyQuestion, questionsFor } from './questions';
import Research from './Research';
import MindMap from './MindMap';
import { delivered, studyLabel } from './study';
import Watch, { WatchDetail } from './Watch';
import Gate from './Gate';
import ReaderSettings from './Gemini';
import Security, { Devices } from './Security';
import Papers from './Papers';
import Review, { dueCount } from './Review';
import ImportRefs from './ImportRefs';
import Reader, { inChatSelection } from './Reader';
import Editor from './Editor';
import * as db from './store';

type Viewer = { id: string; email?: string };
const clean = (text: string) =>
  text
    .toLocaleLowerCase('en-US')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
const today = () =>
  new Date().toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' });
const hasDoc = (e: Entry) =>
  !!e.files.length ||
  e.links.some(
    (l) =>
      l.label === 'Open access PDF' ||
      l.label === 'PDF en accès libre' ||
      /\.pdf(?:[?#]|$)|(?:drive|kdrive)\.infomaniak\./i.test(l.url),
  );
const unique = (xs: string[]) =>
  Array.from(new Set(xs.filter(Boolean))).sort((a, b) => a.localeCompare(b, 'en-US'));
const labelSize = (bytes: number) =>
  (bytes / 1000000).toLocaleString('en-US', { maximumFractionDigits: 1 }) + ' MB';
const names = [
  { label: 'All cards', icon: BookOpen },
  { label: 'Favorites', icon: Star },
  { label: 'Documents', icon: FileText },
  { label: 'Review', icon: GraduationCap },
  { label: 'Archives', icon: Archive },
  { label: 'Settings', icon: Settings2 },
  { label: 'My papers', icon: Files },
  { label: 'Research alerts', icon: Inbox },
  { label: 'Research question', icon: ScanSearch },
  { label: 'Mind map', icon: Network },
];
function editable(item: Entry) {
  if (!isLegacyQuestion(item.question, item.answer)) return item;
  const first = questionsFor(item).find((q) => q.kind !== 'ChatGPT analysis');
  return { ...item, question: first?.question ?? '', answer: first?.answer ?? '' };
}
function exportEntries(items: Entry[]) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify({ version: 2, cards: items }, null, 2)], { type: 'application/json' }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = 'Library-' + new Date().toISOString().slice(0, 10) + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
function PDF({ url, name, close }: { url: string; name: string; close: () => void }) {
  const modal = useRef<HTMLDialogElement>(null);
  useDialogHistory(modal);
  useEffect(() => {
    modal.current?.showModal();
    return () => URL.revokeObjectURL(url);
  }, [url]);
  return (
    <dialog className="pdf-modal" aria-label="Private document" ref={modal} onCancel={close}>
      <div className="pdf-bar">
        <strong>{name}</strong>
        <a href={url} target="_blank" rel="noopener noreferrer">
          <ExternalLink />
          Open
        </a>
        <a href={url} download={name}>
          <Download /> Download
        </a>
        <button onClick={close} aria-label="Close">
          <X />
        </button>
      </div>
      <iframe src={url} title={name} />
    </dialog>
  );
}
function Account({ items, user }: { items: Entry[]; user: Viewer }) {
  const [elevated, setElevated] = useState(false);
  const [message, setMessage] = useState(''),
    [saving, busy] = useState(false);
  async function change(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    if (f.get('next') !== f.get('confirm')) return setMessage('Passwords do not match.');
    busy(true);
    setMessage('');
    try {
      const closed = await db.changePassword(
        user.email!,
        String(f.get('current')),
        String(f.get('next')),
      );
      form.reset();
      setMessage(closed ? 'Password changed.' : 'Password changed. Check your other sessions, too.');
    } catch {
      setMessage(
        'Check your current password. Choose a new password with at least 15 characters and no more than 72 bytes.',
      );
    } finally {
      busy(false);
    }
  }
  const used = db.volume(items);
  return (
    <div className="account">
      <Devices onAssurance={setElevated} />
      <ReaderSettings elevated={elevated} />
      <h2>Private files</h2>
      <p>{labelSize(used)} of 1 GB used by PDF attachments, including archived cards.</p>
      <progress value={used} max={db.cap} />
      <p>
        To keep a file in kDrive, add its private link to the sources on your card. Only PDFs uploaded
        here count toward your storage limit.
      </p>
      <h2>Library backup</h2>
      <p>
        The JSON file includes card content, notes, and references. Download attached PDFs separately
        from each card.
      </p>
      <button className="basic" onClick={() => exportEntries(items)}>
        <Download />
        Export cards
      </button>
      <h2>Password</h2>
      <p>Use your password manager to create a unique, random password.</p>
      <p>{user.email}</p>
      {!elevated ? (
        <p>
          <a href="#verify-security">Verify your identity with a code</a> to change your password.
        </p>
      ) : (
        <form onSubmit={change}>
          <input hidden readOnly value={user.email} autoComplete="username" />
          <label>
            Current password
            <input type="password" name="current" required autoComplete="current-password" />
          </label>
          <label>
            New password
            <input
              type="password"
              minLength={15}
              name="next"
              required
              autoComplete="new-password"
              placeholder="At least 15 characters"
            />
          </label>
          <label>
            Confirm new password
            <input type="password" name="confirm" autoComplete="new-password" required />
          </label>
          <button disabled={saving} className="solid">
            Change password
          </button>
          <p role="status">{message}</p>
        </form>
      )}
    </div>
  );
}
function Desk({ user }: { user: Viewer }) {
  const [items, setItems] = useState<Entry[]>([]),
    [loading, load] = useState(true);
  const { route, change, back, visitKey } = useLibraryNavigation();
  const { mode, domain, kind, query, watchTab, reading, filter, selected, focus, question } = route;
  const [importing, showImport] = useState<string | null>(null);
  const [draft, edit] = useState<Entry | null>(null);
  const [notice, note] = useState(''),
    [drawer, open] = useState(false),
    [pdf, view] = useState<{ name: string; url: string } | null>(null);
  const [busy, wait] = useState(false);
  const active = useMemo(
    () => items.filter((v) => !v.archived && (!v.watch || v.watch.state === 'saved')),
    [items],
  );
  const archived = items.filter((v) => v.archived);
  const discovering = mode === 8 || mode === 9;
  const discovery = useMemo(() => (discovering ? buildDiscovery(active) : null), [active, discovering]);
  const due = useMemo(() => dueCount(active), [active, visitKey]);
  const groups = [
    active,
    active.filter((v) => v.favorite),
    active.filter(hasDoc),
    [],
    archived,
    [],
    active.filter((v) => v.paper),
    items.filter((v) => !v.archived && v.watch?.state === 'inbox'),
  ];
  const picked = items.find((x) => x.id === selected);
  const domainCounts = new Map<string, number>();
  for (const { domain: name } of active)
    if (name) domainCounts.set(name, (domainCounts.get(name) ?? 0) + 1);
  const domains = [...domainCounts.keys()].sort((a, b) => a.localeCompare(b, 'en-US'));
  const scope = (groups[mode] || []).filter((x) => !domain || x.domain === domain);
  const chatCount = scope.filter(inChatSelection).length;
  const terms = clean(query).trim().split(/\s+/).filter(Boolean);
  const searching = terms.length > 0;
  const index = useMemo(
    () =>
      !searching
        ? new Map<string, string>()
        : new Map(
            items.map((i) => [
              i.id,
              clean(
                [
                  i.title,
                  displayTitle(i),
                  i.paper?.venue,
                  i.paper?.next,
                  i.watch?.venue,
                  i.watch?.reason,
                  i.paper?.deadline,
                  i.authors,
                  i.year,
                  i.kind,
                  i.summary,
                  i.body,
                  i.chatAnalysis?.summary,
                  i.chatAnalysis?.body,
                  i.chatAnalysis?.question,
                  i.chatAnalysis?.answer,
                  ...(i.chatAnalysis?.tags || []),
                  i.study?.summary,
                  i.study?.body,
                  i.study?.question,
                  i.study?.answer,
                  ...(i.study?.tags || []),
                  i.domain,
                  i.notes,
                  i.question,
                  i.answer,
                  ...i.tags,
                  ...i.links.map((l) => l.label + ' ' + l.url),
                  ...i.files.map((f) => f.name),
                ].join(' '),
              ),
            ]),
          ),
    [items, searching],
  );
  const results = scope
    .filter(
      (x) =>
        (!kind || x.kind === kind) &&
        (!reading ||
          x.reading === reading ||
          (reading === 'chatgpt' && inChatSelection(x)) ||
          (reading === 'analysed' && x.chatAnalysis?.state === 'ready') ||
          (reading === 'openai' && x.study?.state === 'ready' && x.study.engine === 'openai') ||
          (x.study && 'study:' + x.study.state === reading)) &&
        terms.every((t) => index.get(x.id)?.includes(t)),
    )
    .sort((a, b) =>
      filter === 'recent'
        ? b.updated - a.updated || displayTitle(a).localeCompare(displayTitle(b), 'en-US')
        : filter === 'year'
          ? b.year.localeCompare(a.year, 'en-US', { numeric: true })
          : filter === 'authors'
            ? a.authors.localeCompare(b.authors, 'en-US')
            : displayTitle(a).localeCompare(displayTitle(b), 'en-US'),
    );
  useEffect(() => {
    open(false);
    note('');
  }, [visitKey]);
  function nav(mode: number, domain = '') {
    change({ ...startRoute, mode, domain, filter, question });
    open(false);
    note('');
    window.scrollTo(0, 0);
  }
  function go(id: string) {
    change({ selected: id });
  }
  function browseMap(id: string) {
    change({ ...startRoute, mode: 9, focus: id, question, filter });
  }
  function bibliography(label: string, rows: Entry[], body: string) {
    const shared = rows[0]?.domain;
    edit({
      ...db.empty(),
      title: label.slice(0, 300).replace(/[\uD800-\uDBFF]$/, ''),
      kind: 'Bibliography',
      summary: label,
      body,
      related: rows.map((r) => r.id),
      domain: shared && rows.every((r) => r.domain === shared) ? shared : '',
    });
  }
  async function reload() {
    note('');
    load(true);
    try {
      setItems(await db.list());
    } catch (e) {
      note(db.errorText(e));
    } finally {
      load(false);
    }
  }
  useEffect(() => {
    void reload();
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') open(false);
    };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, []);
  const pending = useMemo(
    () => items.filter((e) => !e.archived && !e.watch && !e.paper && e.study?.state === 'queued'),
    [items],
  );
  const chatPending = useMemo(() => items.filter(inChatSelection), [items]);
  const getPending = useEffectEvent(() => [...pending, ...chatPending]);
  const follow = !draft && !loading && (pending.length > 0 || chatPending.length > 0);
  useEffect(() => {
    if (!follow) return;
    const controller = new AbortController();
    let timer: number | undefined,
      loadingResults = false,
      cursor = 0,
      started = Date.now(),
      failures = 0;
    const schedule = () => {
      window.clearTimeout(timer);
      if (controller.signal.aborted || document.visibilityState !== 'visible') return;
      const elapsed = Date.now() - started;
      const delay = elapsed < 120000 ? 3000 : elapsed < 600000 ? 10000 : 30000;
      timer = window.setTimeout(check, failures ? Math.min(60000, delay * 2 ** failures) : delay);
    };
    async function check() {
      window.clearTimeout(timer);
      if (controller.signal.aborted || loadingResults || document.visibilityState !== 'visible') return;
      const waiting = getPending();
      if (!waiting.length) return;
      loadingResults = true;
      try {
        const after = Math.min(...waiting.map((e) => e.updated));
        const rows = await db.recentStudies(Math.max(after, cursor), controller.signal);
        failures = 0;
        if (controller.signal.aborted || !rows.length) return;
        // Keep a short overlap for concurrent commits without downloading every completed card
        // repeatedly while a long import is still running.
        cursor = Math.max(cursor, ...rows.map((r) => r.updated - 2000));
        const fresh = new Map(rows.map((r) => [r.id, r]));
        setItems((existing) => {
          let changed = false;
          const next = existing.map((e) => {
            const newer = fresh.get(e.id);
            if (!newer || !delivered(e, newer)) return e;
            changed = true;
            return newer;
          });
          return changed ? next : existing;
        });
      } catch {
        failures = Math.min(5, failures + 1);
      } finally {
        loadingResults = false;
        schedule();
      }
    }
    function resume() {
      started = Date.now();
      void check();
    }
    schedule();
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('online', resume);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('online', resume);
    };
  }, [follow]);
  function put(item: Entry) {
    setItems((all) => {
      // A background delivery can arrive before an earlier save returns.
      if (all.some((x) => x.id === item.id && x.updated > item.updated)) return all;
      return [item, ...all.filter((x) => x.id !== item.id)];
    });
  }
  async function update(item: Entry) {
    put(
      await db.write(
        item,
        items.find((e) => e.id === item.id),
      ),
    );
  }
  async function action(f: () => Promise<void>) {
    if (busy) return;
    wait(true);
    note('');
    try {
      await f();
    } catch (e) {
      note(db.errorText(e));
    } finally {
      wait(false);
    }
  }
  async function save(item: Entry, files: File[]) {
    if (item.chatRequest && !inChatSelection(item)) item = { ...item, chatRequest: undefined };
    const saved = await db.upload(
      item.paper && item.watch ? { ...item, watch: { ...item.watch, state: 'saved' } } : item,
      files,
      user.id,
      items,
    );
    put(saved);
    go(saved.id);
  }
  async function remove(item: Entry) {
    if (item.files.length)
      throw Error('Open the card and remove its attached PDFs before permanently deleting it.');
    if (!confirm('Permanently delete “' + displayTitle(item) + '” and its notes?')) return;
    await db.erase(item);
    setItems((all) => all.filter((e) => e.id !== item.id));
  }
  const newItem = () =>
    mode === 6
      ? edit({
          ...db.empty(),
          kind: 'Article',
          paper: { status: 'draft', venue: '', deadline: '', next: '' },
        })
      : edit({ ...db.empty(), domain, kind: kind || 'Note' });
  const section = domain || names[mode]!.label;
  return (
    <div className="desk">
      <div className="mobile-h">
        <button className="round" onClick={() => open(true)} aria-label="Menu">
          <Menu />
        </button>
        <button onClick={() => nav(0)}>
          <BookOpen />
          Library
        </button>
        <button className="round" aria-label={mode === 6 ? 'New paper' : 'New card'} onClick={newItem}>
          <Plus />
        </button>
      </div>
      {drawer && <button className="veil" aria-label="Close menu" onClick={() => open(false)} />}
      <aside className={'sidebar ' + (drawer ? 'opened' : '')}>
        <div className="brand">
          <BookOpen />
          <span>
            Library<small>Jeremy Torrent</small>
          </span>
          {drawer && (
            <button className="round" aria-label="Close" onClick={() => open(false)}>
              <X />
            </button>
          )}
        </div>
        <nav>
          {[0, 8, 9, 3, 7, 6, 1, 2, 4].map((i) => {
            const { icon: I, label } = names[i]!;
            return (
              <button className={i === mode && !domain ? 'sel' : ''} key={label} onClick={() => nav(i)}>
                <I />
                <span>{label}</span>
                {i < 8 && <small>{(i === 3 ? due : groups[i]?.length)?.toLocaleString('en-US')}</small>}
              </button>
            );
          })}
          <div className="eyebrow">Domains</div>
          {domains.length ? (
            domains.map((d) => (
              <button key={d} className={domain === d ? 'sel' : ''} onClick={() => nav(0, d)}>
                <Folder />
                <span>{d}</span>
                <small>{domainCounts.get(d)?.toLocaleString('en-US')}</small>
              </button>
            ))
          ) : (
            <p>Leave the domain blank to let the library categorize your cards.</p>
          )}
        </nav>
        <div className="side-end">
          <button onClick={() => nav(5)}>
            <Settings2 />
            <span>Settings</span>
          </button>
          <button onClick={() => void db.logout()}>
            <LogOut />
            <span>Sign out</span>
          </button>
        </div>
      </aside>
      <main className="content">
        {notice && (
          <div className="warning" role="alert">
            {notice} <button onClick={() => void reload()}>Refresh</button>
          </div>
        )}
        {picked && (
          <>
            {picked.watch && <WatchDetail key={'tri-' + picked.id} entry={picked} update={update} />}
            <Reader
              key={picked.id}
              item={picked}
              items={items.filter((v) => !v.watch || v.watch.state === 'saved' || v.id === picked.id)}
              back={back}
              map={active.includes(picked) ? browseMap : undefined}
              go={go}
              edit={() => edit(editable(picked))}
              update={update}
              openPdf={async (f) => view({ name: f.name, url: await db.viewPDF(user.id, f.id) })}
              removePdf={async (f) => put(await db.removeFile(user.id, picked, f.id))}
            />
          </>
        )}
        <Activity mode={picked ? 'hidden' : 'visible'}>
          <div className={'browse' + (mode === 9 ? ' browse-map' : '')}>
            <div className="eyebrow">{today()}</div>
            <div className="head">
              <h1>{section}</h1>
              <div className="actions">
                <button
                  className="round"
                  onClick={() => void reload()}
                  disabled={loading}
                  aria-label="Refresh"
                  title="Refresh"
                >
                  <RefreshCw />
                </button>
                {mode !== 7 && !discovering && (
                  <button className="solid" onClick={newItem}>
                    <Plus />
                    {mode === 6 ? 'New paper' : 'New card'}
                  </button>
                )}
              </div>
            </div>
            <Activity mode={mode === 3 && !loading ? 'visible' : 'hidden'}>
              <Review items={active} go={go} update={update} />
            </Activity>
            {loading ? (
              <p role="status">Loading…</p>
            ) : discovery ? (
              <>
                <Activity mode={mode === 8 ? 'visible' : 'hidden'}>
                  <Research
                    items={active}
                    allItems={items}
                    discovery={discovery}
                    question={question}
                    submit={(question) => change({ question })}
                    go={go}
                    map={browseMap}
                    save={bibliography}
                    importDois={showImport}
                  />
                </Activity>
                {mode === 9 && (
                  <MindMap
                    items={active}
                    discovery={discovery}
                    focus={focus}
                    onFocus={(focus) => change({ focus })}
                    go={go}
                  />
                )}
              </>
            ) : mode === 3 ? null : mode === 5 ? (
              <Account user={user} items={items} />
            ) : mode === 7 ? (
              <Watch
                entries={items}
                tab={watchTab}
                setTab={(watchTab) => change({ watchTab })}
                go={go}
                update={update}
              />
            ) : mode === 6 ? (
              <Papers items={active} go={go} create={newItem} edit={(item) => edit(editable(item))} />
            ) : (
              <>
                <div className="tools">
                  <label className="find">
                    <Search />
                    <input
                      type="search"
                      aria-label="Search"
                      value={query}
                      placeholder="Title, keyword, author, year, DOI…"
                      onChange={(e) => change({ query: e.target.value }, false)}
                    />
                  </label>
                  <select
                    aria-label="Card type"
                    value={kind}
                    onChange={(e) => change({ kind: e.target.value })}
                  >
                    <option value="">All types</option>
                    {unique(scope.map((v) => v.kind)).map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                  <select
                    aria-label="Sort by"
                    value={filter}
                    onChange={(e) => change({ filter: e.target.value })}
                  >
                    <option value="recent">Recently updated</option>
                    <option value="alpha">Title A to Z</option>
                    <option value="year">Year</option>
                    <option value="authors">Author</option>
                  </select>
                </div>
                <div className="quick-row">
                  <select
                    aria-label="Filter by reading status"
                    value={reading}
                    onChange={(e) => change({ reading: e.target.value })}
                  >
                    <option value="">All reading statuses</option>
                    <option value="queue">To read</option>
                    <option value="reading">Reading</option>
                    <option value="read">Read</option>
                    {mode !== 4 && <option value="chatgpt">ChatGPT selection ({chatCount})</option>}
                    <option value="analysed">ChatGPT analyses</option>
                    <option value="openai">OpenAI analyses</option>
                    {(reading.startsWith('study:') || scope.some((x) => x.study)) && (
                      <optgroup label="DOI imports">
                        <option value="study:queued">In progress</option>
                        <option value="study:ready">Ready</option>
                        <option value="study:limited">Needs more information</option>
                      </optgroup>
                    )}
                  </select>
                  <button className="text-action" onClick={() => showImport('')}>
                    <FileInput />
                    Import DOIs<span> or RIS files</span>
                  </button>
                </div>
                <div className="count" aria-live="polite">
                  {results.length.toLocaleString('en-US')} card{results.length === 1 ? '' : 's'}
                  {mode === 0 && !reading && pending.length > 0 && !domain && !query && !kind && (
                    <span> · {pending.length.toLocaleString('en-US')} in progress</span>
                  )}
                </div>
                <div className="book-list">
                  {results.map((e) => {
                    const Icon =
                      e.kind === 'Theory' ? Layers : e.kind === 'Note' ? NotebookPen : Bookmark;
                    return (
                      <article key={e.id} className="row">
                        <button className="row-main" onClick={() => go(e.id)}>
                          <span className="glyph">
                            <Icon />
                          </span>
                          <span className="row-text">
                            <span className="eyebrow">
                              {[e.kind, e.domain].filter(Boolean).join('  /  ')}
                            </span>
                            <strong>{displayTitle(e)}</strong>
                            {(e.authors || e.year) && (
                              <span className="by">
                                {[e.authors, e.year].filter(Boolean).join(' · ')}
                              </span>
                            )}
                            {e.summary && <span className="summary">{e.summary}</span>}
                            <span className="words">
                              {e.chatAnalysis?.state === 'ready' && (
                                <span className="reading-label">ChatGPT analysis</span>
                              )}
                              {inChatSelection(e) && (
                                <span className="reading-label">ChatGPT selection</span>
                              )}
                              {e.study && <span className="reading-label">{studyLabel(e.study)}</span>}
                              {e.reading && (
                                <span className="reading-label">
                                  {{ queue: 'To read', reading: 'Reading', read: 'Read' }[e.reading]}
                                </span>
                              )}
                              {hasDoc(e) && (
                                <span className="doc">
                                  <FileText />{' '}
                                  {e.files.length
                                    ? e.files.length + ' PDF'
                                    : e.links.some((l) => /infomaniak\./.test(l.url))
                                      ? 'kDrive'
                                      : 'PDF'}
                                </span>
                              )}
                              {e.tags.slice(0, 3).map((tag, i) => (
                                <span key={i}>{tag}</span>
                              ))}
                            </span>
                          </span>
                        </button>
                        {e.archived ? (
                          <div className="del">
                            <button
                              className="round"
                              aria-label="Delete permanently"
                              disabled={busy}
                              onClick={() => void action(() => remove(e))}
                            >
                              <Trash2 />
                            </button>
                          </div>
                        ) : (
                          <button
                            aria-label={e.favorite ? 'Remove from favorites' : 'Add to favorites'}
                            aria-pressed={e.favorite}
                            className="round fav"
                            disabled={busy}
                            onClick={() => void action(() => update({ ...e, favorite: !e.favorite }))}
                          >
                            <Star fill={e.favorite ? 'currentColor' : 'none'} />
                          </button>
                        )}
                      </article>
                    );
                  })}
                </div>
                {!results.length && (
                  <section className="empty">
                    <BookOpen />
                    <h2>{query || kind || reading ? 'No results' : 'No cards here yet'}</h2>
                    {query || kind || reading ? (
                      <button
                        className="basic"
                        onClick={() => {
                          change({ query: '', kind: '', reading: '' });
                        }}
                      >
                        Clear filters
                      </button>
                    ) : mode === 2 ? (
                      <p>Add a PDF or a private kDrive link to a card.</p>
                    ) : mode === 1 ? (
                      <p>Select the star on a card to see it here.</p>
                    ) : null}
                  </section>
                )}
              </>
            )}
          </div>
        </Activity>
      </main>
      {importing !== null && (
        <ImportRefs
          initialDois={importing}
          items={items}
          close={() => showImport(null)}
          openEntry={(id) => {
            showImport(null);
            go(id);
          }}
          saveBatch={async (entries) => {
            const inserted = await db.insertReferences(entries);
            setItems((all) => [...inserted, ...all]);
          }}
        />
      )}
      {draft && <Editor item={draft} items={items} save={save} close={() => edit(null)} />}
      {pdf && <PDF {...pdf} close={() => view(null)} />}
    </div>
  );
}
export default function Library() {
  const [user, setUser] = useState<Viewer | null | undefined>(undefined);
  const [notice, tell] = useState('');
  useEffect(() => {
    const sub = db.signedOut(() => setUser(null));
    void db
      .restore()
      .then(setUser)
      .catch(() => {
        tell('Unable to connect. Try again in a moment.');
        setUser(null);
      });
    const reset = (ev: PageTransitionEvent) => {
      if (ev.persisted) location.reload();
    };
    window.addEventListener('pageshow', reset);
    return () => {
      sub.unsubscribe();
      window.removeEventListener('pageshow', reset);
    };
  }, []);
  if (user === undefined) return <p className="loading">Opening library…</p>;
  if (!user)
    return (
      <Gate
        notice={notice}
        login={async (email, pwd) => {
          setUser(await db.login(email, pwd));
        }}
      />
    );
  return (
    <Security key={user.id}>
      <Desk user={user} />
    </Security>
  );
}
