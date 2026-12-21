import { mergeNote } from './study';
import { createClient } from '@supabase/supabase-js';
import { forgetAllBrowsers, forgetOtherBrowsers } from './trust';
import type { Entry } from './types';

const base = 'https://kombunjdtuxlruryxhpb.supabase.co';
const key = 'sb_publishable_cPITPTtjIWNW9_mXfhiGuA_u2Vyklf0'; // Public browser key. Server policies protect records and objects.
const storageKey = 'jt-carnet-v2';
sessionStorage.removeItem('jt-carnet-v1');
const db = createClient(base, key, {
  auth: {
    storage: sessionStorage,
    storageKey,
    detectSessionInUrl: false,
    persistSession: true,
    autoRefreshToken: true,
  },
});
const pdfs = db.storage.from('library-pdf');
const table = () => db.from('library_records');
const columns = 'id,data,created,updated';
type Row = {
  id: string;
  data: Omit<Entry, 'id' | 'created' | 'updated'>;
  created: number;
  updated: number;
};
const unpack = ({ id, data, created, updated }: Row): Entry => ({ ...data, id, created, updated });
const stale =
  'This card changed on another device. Refresh your library and try again.';
export const errorText = (error: unknown) =>
  error instanceof Error ? error.message : 'Unable to complete this action right now.';
export const cap = 1_000_000_000;
export const volume = (items: Entry[]) =>
  items.reduce((s, e) => s + e.files.reduce((a, b) => a + b.size, 0), 0);
export const empty = (): Entry => ({
  id: crypto.randomUUID(),
  created: 0,
  updated: 0,
  title: '',
  authors: '',
  kind: 'Note',
  year: '',
  domain: '',
  summary: '',
  body: '',
  notes: '',
  files: [],
  tags: [],
  links: [],
  related: [],
  favorite: false,
  archived: false,
  question: '',
  answer: '',
});
export const signedOut = (onExit: () => void) =>
  db.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') onExit();
  }).data.subscription;
export async function login(email: string, password: string) {
  const { data, error } = await db.auth.signInWithPassword({ email, password });
  if (error || !data.user) throw Error('Sign-in failed.');
  return data.user;
}
export async function restore() {
  const { data } = await db.auth.getSession();
  if (!data.session) return null;
  const checked = await db.auth.getUser();
  return checked.error ? null : checked.data.user;
}
export async function logout() {
  // Hide sensitive content immediately even if revocation cannot reach the service.
  document.getElementById('library')?.setAttribute('hidden', '');
  const finish = () => {
    sessionStorage.removeItem(storageKey);
    location.replace('/bibliotheque/');
  };
  const timeout = window.setTimeout(finish, 3500);
  try {
    await db.auth.signOut({ scope: 'local' });
  } finally {
    window.clearTimeout(timeout);
    finish();
  }
}
export async function browserCall(
  operation: 'enroll' | 'challenge' | 'prove' | 'forget' | 'all' | 'others',
  browser_id?: string,
  answer?: string,
) {
  const { data, error } = await db.rpc('library_browser', {
    operation,
    browser_id: browser_id ?? null,
    answer: answer ?? null,
  });
  if (error || !data || data.ok !== true) throw Error('Browser verification is unavailable.');
  return data as {
    browser?: string;
    secret?: string;
    expires?: number;
    nonce?: string;
    seconds?: number;
    forgotten?: boolean;
  };
}
export async function revokeOthers() {
  await forgetOtherBrowsers();
  const { error } = await db.auth.signOut({ scope: 'others' });
  if (error) throw Error('Couldn’t sign out of your other devices.');
}
export async function changePassword(email: string, password: string, replacement: string) {
  if (
    Array.from(replacement).length < 15 ||
    new TextEncoder().encode(replacement).length > 72 ||
    password === replacement
  )
    throw Error('Invalid password.');
  // Never overwrite the verified AAL2 session with a password-only session.
  const check = createClient(base, key, {
    auth: {
      storageKey: 'jt-password-check',
      persistSession: false,
      detectSessionInUrl: false,
      autoRefreshToken: false,
    },
  });
  const result = await check.auth.signInWithPassword({ email, password });
  if (result.error || !result.data.user) throw Error('Your current password is incorrect.');
  await check.auth.signOut({ scope: 'local' });
  await forgetAllBrowsers();
  const { error } = await db.auth.updateUser({ current_password: password, password: replacement });
  if (error) throw Error('Couldn’t change your password.');
  const revocation = await db.auth.signOut({ scope: 'others' });
  return !revocation.error;
}
export type Device = { id: string; name: string };
export type Setup = { id: string; qr: string; secret: string };
export async function devices(): Promise<Device[]> {
  const { data, error } = await db.auth.mfa.listFactors();
  if (error) throw Error('Couldn’t check your devices.');
  return data.totp.map((f, i) => ({
    id: f.id,
    // Translate only the default names assigned to devices before the language change.
    name: f.friendly_name
      ?.replace(/^JT · Bibliothèque (?=[0-9a-f]{5}$)/, 'JT · Library ')
      .replace(/^JT · Secours (?=[0-9a-f]{5}$)/, 'JT · Backup ') || 'Authenticator app ' + (i + 1),
  }));
}
export async function beginSetup(backup: boolean): Promise<Setup> {
  const factors = await db.auth.mfa.listFactors();
  if (factors.error || (backup ? factors.data.totp.length !== 1 : factors.data.totp.length !== 0))
    throw Error('Refresh your device list.');
  // Only clear unfinished pairings from this single-user app when explicitly restarting setup.
  for (const f of factors.data.all.filter(
    (x) => x.factor_type === 'totp' && x.status === 'unverified' && x.friendly_name?.startsWith('JT · '),
  )) {
    await db.auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await db.auth.mfa.enroll({
    factorType: 'totp',
    issuer: 'Jeremy Torrent',
    friendlyName:
      'JT · ' + (backup ? 'Backup' : 'Library') + ' ' + crypto.randomUUID().slice(0, 5),
  });
  if (error || !data?.totp) throw Error('Couldn’t set up your authenticator app.');
  const raw = data.totp.qr_code;
  if (!raw.startsWith('data:image/svg+xml;')) throw Error('Invalid QR code image.');
  const svg = raw.slice(raw.indexOf(',') + 1);
  const qr = svg.trimStart().startsWith('<')
    ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
    : raw;
  return { id: data.id, qr, secret: data.totp.secret };
}
export async function forget(id: string) {
  const { error } = await db.auth.mfa.unenroll({ factorId: id });
  if (error) throw Error('Couldn’t remove this device.');
}
export async function verifyCode(factorId: string, code: string) {
  if (!/^\d{6}$/.test(code)) throw Error('Enter all six digits.');
  const { error } = await db.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) throw Error('The code is invalid or has expired.');
}
export async function elevated() {
  const { data, error } = await db.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error) throw Error('Your session is unavailable.');
  return data.currentLevel === 'aal2';
}
export async function touch() {
  const { data, error } = await db.rpc('library_touch');
  if (error || typeof data !== 'number') throw Error('Couldn’t access your session.');
  return data;
}
export async function list() {
  const entries: Entry[] = [];
  for (;;) {
    const { data, error } = await table()
      .select(columns)
      .order('id')
      .range(entries.length, entries.length + 99);
    if (error) throw Error('Couldn’t load your library. Check your connection and try again.');
    entries.push(...(data as Row[]).map(unpack));
    if (data.length < 100) return entries;
  }
}
export async function recentStudies(after: number, signal: AbortSignal) {
  const rows: Entry[] = [];
  for (;;) {
    const { data, error } = await table()
      .select(columns)
      .gt('updated', after)
      .or('data->study->>state.in.(ready,limited),data->chatAnalysis->>state.eq.ready')
      .order('updated')
      .order('id')
      .range(rows.length, rows.length + 99)
      .abortSignal(signal);
    if (error) throw Error('Couldn’t refresh your library.');
    rows.push(...(data as Row[]).map(unpack));
    if (data.length < 100) return rows;
  }
}
// Only freshly prepared references may enter this insert-only path.
// The server applies ownership and access policies to the whole transaction.
export async function insertReferences(entries: Entry[]): Promise<Entry[]> {
  if (entries.length < 1 || entries.length > 50) throw Error('Import between 1 and 50 references at a time.');
  const input = entries.map(({ id, created, updated, ...data }) => {
    if (created || updated || data.files.length || JSON.stringify(data).length > 600000)
      throw Error('Invalid reference.');
    return { id, data };
  });
  const { data, error } = await table().insert(input).select(columns);
  if (error || !data || data.length !== entries.length) throw Error('Couldn’t confirm that all references were saved.');
  const returned = new Map((data as Row[]).map((row) => [row.id, unpack(row)]));
  return entries.map(({ id }) => {
    const entry = returned.get(id);
    if (!entry) throw Error('Couldn’t confirm that this reference was saved.');
    return entry;
  });
}
export async function write(item: Entry, prior?: Entry, retries = 2): Promise<Entry> {
  const { id, created, updated, ...data } = item;
  if (JSON.stringify(data).length > 600000) throw Error('This card is too long to save.');
  const q = updated
    ? table().update({ data }).eq('id', id).eq('updated', updated)
    : table().insert({ id, data });
  const res = await q.select(columns).maybeSingle();
  if (res.error) throw Error('Couldn’t save this card. Check your connection and try again.');
  if (
    !res.data &&
    retries > 0 &&
    prior &&
    (prior.study?.state === 'queued' || prior.chatRequest) &&
    item.notes !== prior.notes
  ) {
    const current = await table().select(columns).eq('id', id).maybeSingle();
    if (!current.error && current.data) {
      // A guide and a separate ChatGPT delivery can both land during one save.
      const latest = unpack(current.data as Row);
      const note = mergeNote(prior, item, latest);
      if (note) return write(note, latest, retries - 1);
    }
  }
  if (!res.data) throw Error(stale);
  return unpack(res.data as Row);
}
const path = (uid: string, id: string) => uid + '/' + id + '.pdf';
export async function upload(item: Entry, files: File[], uid: string, items: Entry[]) {
  if (volume(items) + files.reduce((sum, f) => sum + f.size, 0) > cap)
    throw Error('Not enough storage. Add a private kDrive link to your sources.');
  for (const f of files) {
    if (f.size > 41943040 || !(await f.slice(0, 1024).text()).includes('%PDF-'))
      throw Error('Choose a PDF no larger than 40 MB.');
  }
  const attached: Entry['files'] = [];
  try {
    for (const f of files) {
      const id = crypto.randomUUID();
      const { error } = await pdfs.upload(path(uid, id), f, {
        contentType: 'application/pdf',
        cacheControl: '0',
        upsert: false,
      });
      if (error) throw Error('PDF upload failed. Check your connection or add a kDrive link.');
      attached.push({ id, name: f.name, size: f.size });
    }
    return await write({ ...item, files: [...item.files, ...attached] });
  } catch (e) {
    // Avoid deleting a PDF if a save was committed and only its response was lost.
    if (attached.length) {
      const check = await table().select('data').eq('id', item.id).maybeSingle();
      if (!check.error) {
        const unused = attached.filter(
          (x) => !check.data?.data.files.some((f: { id: string }) => f.id === x.id),
        );
        if (unused.length) await pdfs.remove(unused.map((f) => path(uid, f.id)));
      }
    }
    throw e;
  }
}
export async function viewPDF(uid: string, id: string) {
  const { data, error } = await pdfs.download(path(uid, id), {}, { cache: 'no-store' });
  if (error || !data) throw Error('Couldn’t open this document. Sign in again and retry.');
  return URL.createObjectURL(new Blob([data], { type: 'application/pdf' }));
}
export async function removeFile(uid: string, item: Entry, id: string) {
  const saved = await write({ ...item, files: item.files.filter((f) => f.id !== id) });
  const result = await pdfs.remove([path(uid, id)]);
  if (result.error) {
    await write({ ...saved, files: item.files });
    throw Error('Couldn’t delete the file. Refresh your library.');
  }
  return saved;
}
export async function erase(item: Entry) {
  if (!item.archived || item.files.length)
    throw Error('Remove all attached PDFs before permanently deleting this card.');
  const res = await table().delete().eq('id', item.id).eq('updated', item.updated).select('id');
  if (res.error || !res.data?.length) throw Error(stale);
}

export async function lastWatch() {
  const { data, error } = await db
    .from('library_watch_runs')
    .select('run_day,added')
    .order('run_day', { ascending: false })
    .limit(1);
  if (error) throw Error('History is temporarily unavailable.');
  return (data?.[0] || null) as { run_day: string; added: number } | null;
}

export type ReaderProvider = 'openai' | 'gemini';
export class ReaderSetupError extends Error {}
export async function readerStatus(provider: ReaderProvider): Promise<boolean> {
  const op = provider === 'openai' ? 'openai_status' : 'status';
  const { data, error } = await db.rpc('library_reader_option', { op, credential: null });
  if (error || typeof data !== 'boolean') throw Error('Verification is unavailable.');
  return data;
}
export async function setReader(provider: ReaderProvider, value: string | null): Promise<boolean> {
  if (value === null) {
    const op = provider === 'openai' ? 'openai_delete' : 'delete';
    const { data, error } = await db.rpc('library_reader_option', { op, credential: null });
    if (error || typeof data !== 'boolean') throw Error('Couldn’t confirm key removal.');
    return data;
  }
  const { data } = await db.auth.getSession();
  if (!data.session) throw Error('Sign in to continue.');
  const response = await fetch(base + '/functions/v1/doi-reader/configure', {
    method: 'POST',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(28000),
    headers: {
      'Content-Type': 'application/json',
      apikey: key,
      Authorization: 'Bearer ' + data.session.access_token,
    },
    body: JSON.stringify({ provider, credential: value }),
  });
  if (response.status === 422)
    throw new ReaderSetupError(
      provider === 'openai'
        ? 'OpenAI rejected the verification request. Check your API key, model read permissions, and access to GPT-5.4 mini.'
        : 'Google rejected the verification request. Check your API key and your project’s access to Gemini.',
    );
  if (response.status === 401 || response.status === 403)
    throw new ReaderSetupError('The server couldn’t save your key. Make sure you’re signed in and try again.');
  if (response.status !== 204) throw new ReaderSetupError('Verification is unavailable. Try again in a moment.');
  return await readerStatus(provider);
}
