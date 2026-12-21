import { createClient } from '@supabase/supabase-js';
import type { Entry } from './types';

const base = 'https://kombunjdtuxlruryxhpb.supabase.co';
const key = 'sb_publishable_cPITPTtjIWNW9_mXfhiGuA_u2Vyklf0'; // Public browser key. Server policies protect records and objects.
const storageKey = 'jt-carnet-v1';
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
  'Cette fiche a changé sur un autre appareil. Actualise la bibliothèque avant de réessayer.';
export const errorText = (error: unknown) =>
  error instanceof Error ? error.message : 'Action impossible pour le moment.';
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
export async function login(email: string, password: string, code?: string) {
  if (code) {
    const res = await fetch(base + '/functions/v1/activate-library', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: key },
      body: JSON.stringify({ email, password, code }),
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
    });
    if (!res.ok || !(await res.json()).ok) throw Error('Activation refusée.');
  }
  const { data, error } = await db.auth.signInWithPassword({ email, password });
  if (error || !data.user) throw Error('Connexion impossible.');
  return data.user;
}
export async function restore() {
  const local = await db.auth.getSession();
  if (!local.data.session) return null;
  const { data, error } = await db.auth.getUser();
  if (error || !data.user) return null;
  return data.user;
}
export async function logout() {
  try {
    await db.auth.signOut({ scope: 'local' });
  } finally {
    sessionStorage.removeItem(storageKey);
    location.replace('/bibliotheque/');
  }
}
export async function changePassword(email: string, password: string, replacement: string) {
  if (Array.from(replacement).length < 12 || new TextEncoder().encode(replacement).length > 72)
    throw Error('Utilise au moins 12 caractères et au maximum 72 octets.');
  await login(email, password);
  const { error } = await db.auth.updateUser({ password: replacement });
  if (error)
    throw Error('Impossible de modifier le mot de passe. Choisis un nouveau mot de passe différent.');
  await db.auth.signOut({ scope: 'others' });
}
export async function list() {
  const entries: Entry[] = [];
  for (;;) {
    const { data, error } = await table()
      .select(columns)
      .order('id')
      .range(entries.length, entries.length + 99);
    if (error) throw Error('Impossible de charger la bibliothèque. Vérifie ta connexion et réessaie.');
    entries.push(...(data as Row[]).map(unpack));
    if (data.length < 100) return entries;
  }
}
export async function write(item: Entry) {
  const { id, created, updated, ...data } = item;
  if (JSON.stringify(data).length > 600000) throw Error('Cette fiche est trop longue.');
  const q = updated
    ? table().update({ data }).eq('id', id).eq('updated', updated)
    : table().insert({ id, data });
  const res = await q.select(columns).maybeSingle();
  if (res.error) throw Error('Enregistrement impossible. Vérifie ta connexion, puis réessaie.');
  if (!res.data) throw Error(stale);
  return unpack(res.data as Row);
}
const path = (uid: string, id: string) => uid + '/' + id + '.pdf';
export async function upload(item: Entry, files: File[], uid: string, items: Entry[]) {
  if (volume(items) + files.reduce((sum, f) => sum + f.size, 0) > cap)
    throw Error('Espace insuffisant. Utilise un lien privé kDrive dans les sources.');
  for (const f of files) {
    if (f.size > 41943040 || !(await f.slice(0, 1024).text()).includes('%PDF-'))
      throw Error('Le document doit être un PDF de 40 Mo maximum.');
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
      if (error) throw Error('Échec de l’envoi du PDF. Vérifie ta connexion ou ajoute un lien kDrive.');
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
  if (error || !data) throw Error('Impossible d’ouvrir ce document. Reconnecte-toi et réessaie.');
  return URL.createObjectURL(new Blob([data], { type: 'application/pdf' }));
}
export async function removeFile(uid: string, item: Entry, id: string) {
  const saved = await write({ ...item, files: item.files.filter((f) => f.id !== id) });
  const result = await pdfs.remove([path(uid, id)]);
  if (result.error) {
    await write({ ...saved, files: item.files });
    throw Error('Suppression interrompue. Actualise la bibliothèque.');
  }
  return saved;
}
export async function erase(item: Entry) {
  if (!item.archived || item.files.length)
    throw Error('Retire les PDF joints avant de supprimer définitivement cette fiche.');
  const res = await table().delete().eq('id', item.id).eq('updated', item.updated).select('id');
  if (res.error || !res.data?.length) throw Error(stale);
}
