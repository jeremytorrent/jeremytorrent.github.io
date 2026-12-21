import { browserCall } from './store';

// A non-extractable Web Crypto key, never a password, MFA secret or persistent user session.
type Grant = { id: string; key: CryptoKey; expires: number };
const name = 'jt-bibliotheque-browser-v1';
const unavailable = 'Le navigateur ne peut pas mémoriser cet accès.';
async function stored(write?: Grant | null): Promise<Grant | undefined> {
  if (!globalThis.indexedDB || !window.isSecureContext || !globalThis.crypto?.subtle)
    throw Error(unavailable);
  return new Promise((resolve, reject) => {
    let ended = false;
    const timeout = setTimeout(fail, 4500);
    function fail() {
      ended = true;
      clearTimeout(timeout);
      reject(Error(unavailable));
    }
    const open = indexedDB.open(name, 1);
    open.onblocked = open.onerror = fail;
    open.onupgradeneeded = () => open.result.createObjectStore('grants');
    open.onsuccess = () => {
      const conn = open.result;
      if (ended) {
        conn.close();
        return;
      }
      try {
        const tx = conn.transaction('grants', write === undefined ? 'readonly' : 'readwrite');
        const area = tx.objectStore('grants');
        const req =
          write === undefined ? area.get('this') : write ? area.put(write, 'this') : area.delete('this');
        tx.onabort = tx.onerror = fail;
        tx.oncomplete = () => {
          clearTimeout(timeout);
          resolve(write === undefined ? req.result : undefined);
        };
      } catch {
        fail();
      } finally {
        conn.close();
      }
    };
  });
}
async function grant() {
  const value = await stored();
  if (
    value &&
    (value.expires <= Date.now() ||
      !Number.isFinite(value.expires) ||
      !(value.key instanceof CryptoKey) ||
      value.key.extractable ||
      value.key.algorithm.name !== 'HMAC')
  ) {
    await stored(null);
    return;
  }
  return value;
}
export async function trustExpires() {
  return (await grant().catch(() => undefined))?.expires ?? 0;
}
export async function rememberBrowser() {
  const prior = await grant();
  const r = await browserCall('enroll', prior?.id);
  if (!r.secret || !/^[0-9a-f]{64}$/.test(r.secret) || !r.browser || !r.expires)
    throw Error(unavailable);
  const bytes = Uint8Array.from(r.secret.match(/../g)!, (x) => parseInt(x, 16));
  try {
    const key = await crypto.subtle.importKey('raw', bytes, { name: 'HMAC', hash: 'SHA-256' }, false, [
      'sign',
    ]);
    await stored({ key, id: r.browser, expires: r.expires });
    if ((await grant())?.id !== r.browser) throw Error(unavailable);
  } catch {
    await browserCall('forget', r.browser).catch(() => {});
    throw Error(unavailable);
  } finally {
    bytes.fill(0);
  }
}
export async function resumeBrowser() {
  const saved = await grant();
  if (!saved) return 0;
  const r = await browserCall('challenge', saved.id);
  if (r.forgotten) {
    await stored(null);
    return 0;
  }
  if (r.seconds && r.seconds > 0) return r.seconds;
  if (!r.nonce || !/^[a-f0-9]{64}$/.test(r.nonce)) return 0;
  const message = new TextEncoder().encode('jt-library-v1:' + saved.id + ':' + r.nonce);
  const signed = await crypto.subtle.sign('HMAC', saved.key, message);
  const answer = Array.from(new Uint8Array(signed), (v) => v.toString(16).padStart(2, '0')).join('');
  const done = await browserCall('prove', saved.id, answer);
  return done.seconds ?? 0;
}
export async function forgetBrowser() {
  const saved = await grant();
  if (saved) await browserCall('forget', saved.id);
  await stored(null);
}
export async function forgetAllBrowsers() {
  await browserCall('all');
  await stored(null).catch(() => {});
}
export async function forgetOtherBrowsers() {
  const current = await grant().catch(() => undefined);
  await browserCall('others', current?.id);
}
