// Encrypted copy of the ledger on this device, for working offline.
// The data is encrypted with AES-GCM. The key is a non-extractable WebCrypto key kept in
// this app's IndexedDB: the browser will use it only for this app's own address on this
// device, and it can't be read out or copied elsewhere. Each person who signs in on the device
// has their own copy and their own key; signing out deletes that person's copy and key only.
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
const del = (k) => tx('readwrite', (s) => s.delete(k));
const keys = () => tx('readonly', (s) => s.getAllKeys());

async function key(owner) {
  const name = 'key:' + owner;
  let k = await get(name);
  if (!k) {
    // copies made before each person had their own key used one shared key
    const legacy = await get('key');
    k = legacy && (await get('ledger:' + owner)) ? legacy : await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    await put(name, k);
  }
  return k;
}

export function createLocalCache(owner) {
  const slot = 'ledger:' + owner;
  let timer = null, last = null;
  const write = async (state) => {
    const k = await key(owner);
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
        const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: rec.iv }, await key(owner), rec.ct);
        return { ...JSON.parse(new TextDecoder().decode(pt)), savedAt: rec.savedAt };
      } catch { return null; }
    },
  };
}
// Who has a copy on this device
export async function cachedOwners() {
  try { return (await keys()).filter((k) => String(k).startsWith('ledger:')).map((k) => String(k).slice(7)); } catch { return []; }
}
// Remove one person's copy and key; the whole store goes when nobody is left.
export async function clearOwnerCache(owner) {
  try {
    await del('ledger:' + owner); await del('key:' + owner);
    const left = await cachedOwners();
    if (!left.length) await clearLocalCache();
  } catch { await clearLocalCache(); }
}
export async function clearLocalCache() {
  await new Promise((res) => { const r = indexedDB.deleteDatabase(DB); r.onsuccess = r.onerror = r.onblocked = () => res(); });
}
