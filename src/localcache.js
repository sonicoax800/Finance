// Encrypted copy of the ledger on this device, for working offline.
// The data is encrypted with AES-GCM. The key is a non-extractable WebCrypto key kept in
// this app's IndexedDB: the browser will use it only for this app's own address on this
// device, and it can't be read out or copied elsewhere. Signing out deletes both.
const DB = 'mfs-local', STORE = 'kv', VERSION = 1;

function open() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, VERSION);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx(mode, fn) {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, mode);
    const out = fn(t.objectStore(STORE));
    t.oncomplete = () => { db.close(); res(out instanceof IDBRequest ? out.result : out); };
    t.onerror = () => { db.close(); rej(t.error); };
  });
}
const get = (k) => tx('readonly', (s) => s.get(k));
const put = (k, v) => tx('readwrite', (s) => s.put(v, k));

async function key() {
  let k = await get('key');
  if (!k) {
    k = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    await put('key', k);
  }
  return k;
}

export function createLocalCache(owner) {
  const slot = 'ledger:' + owner;
  let timer = null, last = null;
  const write = async (state) => {
    const k = await key();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = new TextEncoder().encode(JSON.stringify(state));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, data);
    await put(slot, { iv, ct, savedAt: Date.now() });
  };
  return {
    // Debounced so typing quickly doesn't re-encrypt on every keystroke
    save(state) { last = state; clearTimeout(timer); timer = setTimeout(() => write(last).catch(() => {}), 400); },
    async saveNow(state) { clearTimeout(timer); await write(state); },
    async load() {
      try {
        const rec = await get(slot);
        if (!rec) return null;
        const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: rec.iv }, await key(), rec.ct);
        return { ...JSON.parse(new TextDecoder().decode(pt)), savedAt: rec.savedAt };
      } catch { return null; }
    },
  };
}
export async function clearLocalCache() {
  await new Promise((res) => { const r = indexedDB.deleteDatabase(DB); r.onsuccess = r.onerror = r.onblocked = () => res(); });
}
