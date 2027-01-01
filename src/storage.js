// OneDrive storage via Microsoft Graph. Everything lives in the app's own folder
// (OneDrive > Apps > <app name>), which is all the Files.ReadWrite.AppFolder
// permission can reach. Nothing is stored anywhere else, including the browser.

import { touched, snapshot, entries } from './history.js';
import { emptyLedger, applyOp, normalize } from './ledger.js';
import { checkFile, describeOps } from './filecheck.js';

const GRAPH = 'https://graph.microsoft.com/v1.0/me/drive/special/approot';
const LEDGER_FILE = 'ledger.json';
const SIMPLE_LIMIT = 4 * 1024 * 1024 - 1024;

export class ConflictError extends Error {}

export class GraphStorage {
  constructor(getToken) { this.getToken = getToken; }

  async req(url, opts = {}) {
    const token = await this.getToken();
    const res = await fetch(url, { ...opts, headers: { Authorization: `Bearer ${token}`, ...(opts.headers || {}) } });
    return res;
  }

  async ensureFolder() {
    const r = await this.req(GRAPH);
    if (!r.ok) throw new Error(`Couldn't open the app folder in OneDrive (${r.status})`);
    return r.json();
  }

  async load() {
    await this.ensureFolder();
    const r = await this.req(`${GRAPH}:/${LEDGER_FILE}`);
    if (r.status === 404) return { ledger: null, etag: null };
    if (!r.ok) throw new Error(`Couldn't read your ledger from OneDrive (${r.status})`);
    const meta = await r.json();
    const c = await fetch(meta['@microsoft.graph.downloadUrl'], { cache: 'no-store' });
    if (!c.ok) throw new Error(`Couldn't download your ledger (${c.status})`);
    return { ledger: JSON.parse(await c.text()), etag: meta.eTag };
  }

  // etag null => the file must not exist yet.
  async saveLedger(ledger, etag) {
    const body = JSON.stringify(ledger);
    const item = await this.upload(LEDGER_FILE, new Blob([body], { type: 'application/json' }), etag ?? false);
    return item.eTag;
  }

  // ifMatch: string => only overwrite that version; false => fail if exists; undefined => replace.
  async upload(name, blob, ifMatch) {
    const path = `${GRAPH}:/${name.split('/').map(encodeURIComponent).join('/')}:`;
    const headers = {};
    if (typeof ifMatch === 'string') headers['If-Match'] = ifMatch;
    const behaviour = ifMatch === false ? 'fail' : 'replace';
    if (blob.size <= SIMPLE_LIMIT) {
      const r = await this.req(`${path}/content?@microsoft.graph.conflictBehavior=${behaviour}`, {
        method: 'PUT', headers: { ...headers, 'Content-Type': blob.type || 'application/octet-stream' }, body: blob,
      });
      if (r.status === 412 || r.status === 409) throw new ConflictError('Changed on another device');
      if (!r.ok) throw new Error(`Couldn't save ${name} to OneDrive (${r.status})`);
      return r.json();
    }
    // Large file: resumable upload session
    const s = await this.req(`${path}/createUploadSession`, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ item: { '@microsoft.graph.conflictBehavior': behaviour } }),
    });
    if (s.status === 412 || s.status === 409) throw new ConflictError('Changed on another device');
    if (!s.ok) throw new Error(`Couldn't start upload of ${name} (${s.status})`);
    const { uploadUrl } = await s.json();
    const CHUNK = 320 * 1024 * 20;
    let last;
    for (let start = 0; start < blob.size; start += CHUNK) {
      const end = Math.min(start + CHUNK, blob.size);
      last = await fetch(uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Range': `bytes ${start}-${end - 1}/${blob.size}` },
        body: blob.slice(start, end),
      });
      if (!last.ok && last.status !== 202) throw new Error(`Upload of ${name} failed (${last.status})`);
    }
    return last.json();
  }
}

// Backups live in a Backups folder inside the app folder.
GraphStorage.prototype.list = async function (folder) {
  const r = await this.req(`${GRAPH}:/${folder.split('/').map(encodeURIComponent).join('/')}:/children?$select=name,size,lastModifiedDateTime,folder&$top=200`);
  if (r.status === 404) return [];
  if (!r.ok) throw new Error(`Couldn't list ${folder} (${r.status})`);
  return (await r.json()).value.map((x) => ({ name: x.name, size: x.size, modified: x.lastModifiedDateTime, isFolder: !!x.folder }));
};
// Make a folder inside the app folder if it isn't there (for the statement Inbox).
GraphStorage.prototype.ensureSubfolder = async function (name) {
  const r = await this.req(`${GRAPH}/children`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, folder: {}, '@microsoft.graph.conflictBehavior': 'fail' }) });
  if (!r.ok && r.status !== 409) throw new Error(`Couldn't make the ${name} folder (${r.status})`);
};
// Move a file within the app folder (used to file away imported statements).
GraphStorage.prototype.move = async function (from, toFolder, newName) {
  const blob = await this.downloadBlob(from);
  await this.upload(`${toFolder}/${newName}`, blob);
  await this.remove(from);
};
GraphStorage.prototype.download = async function (path) {
  const r = await this.req(`${GRAPH}:/${path.split('/').map(encodeURIComponent).join('/')}`);
  if (!r.ok) throw new Error(`Couldn't open ${path} (${r.status})`);
  const meta = await r.json();
  const c = await fetch(meta['@microsoft.graph.downloadUrl'], { cache: 'no-store' });
  return c.text();
};

GraphStorage.prototype.downloadBlob = async function (path) {
  const r = await this.req(`${GRAPH}:/${path.split('/').map(encodeURIComponent).join('/')}`);
  if (!r.ok) throw new Error(`Couldn't open ${path} (${r.status})`);
  const meta = await r.json();
  const c = await fetch(meta['@microsoft.graph.downloadUrl']);
  return c.blob();
};
GraphStorage.prototype.remove = async function (path) {
  const r = await this.req(`${GRAPH}:/${path.split('/').map(encodeURIComponent).join('/')}`, { method: 'DELETE' });
  if (!r.ok && r.status !== 404) throw new Error(`Couldn't delete ${path} (${r.status})`);
};

// In-memory storage for demo mode and tests. Nothing persists.
export class MemoryStorage {
  constructor(initial = null) { this.data = initial ? JSON.stringify(initial) : null; this.etag = initial ? 'v1' : null; this.n = 1; this.files = {}; }
  async load() { return { ledger: this.data ? JSON.parse(this.data) : null, etag: this.etag }; }
  async saveLedger(ledger, etag) {
    if ((etag ?? null) !== this.etag) throw new ConflictError('Changed on another device');
    this.data = JSON.stringify(ledger); this.etag = 'v' + ++this.n; return this.etag;
  }
  async upload(name, blob) { this.files[name] = blob; return { name, webUrl: null }; }
  async list(folder) {
    return Object.entries(this.files).filter(([k]) => k.startsWith(folder + '/') && !k.slice(folder.length + 1).includes('/')).map(([k, b]) => ({ name: k.slice(folder.length + 1), size: b.size, modified: new Date().toISOString() }));
  }
  async download(path) { return this.files[path] ? this.files[path].text() : ''; }
  async remove(path) { delete this.files[path]; }
  async downloadBlob(path) { return this.files[path]; }
  async ensureSubfolder() {}
  async move(from, toFolder, newName) { this.files[`${toFolder}/${newName}`] = this.files[from]; delete this.files[from]; }
}

// Holds the current ledger plus local edits not yet saved. On a conflict it reloads
// the OneDrive copy, replays the pending edits on top, and tries again.
const isNetworkError = (e) => e instanceof TypeError || /network|failed to fetch|load failed|offline/i.test(e?.message || '') || (typeof navigator !== 'undefined' && navigator.onLine === false);

export class Store {
  constructor(storage, cache = null) {
    this.storage = storage; this.cache = cache; this.ledger = null; this.etag = null;
    this.pending = []; this.saving = null; this.listeners = new Set(); this.status = 'idle'; this.error = null;
    this.undoStack = []; this.lastChange = 0; this.offline = false;
    if (typeof window !== 'undefined') window.addEventListener('online', () => { if (this.pending.length) this.save(); });
  }
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { for (const fn of this.listeners) fn(this); }
  persist() { this.cache?.save({ ledger: this.ledger, etag: this.etag, pending: this.pending }); }

  // Load from OneDrive. Edits made offline on this device last time are replayed on top.
  async load() {
    const { ledger, etag } = await this.storage.load();
    this.ledger = normalize(ledger || emptyLedger());
    this.etag = etag;
    this.isNew = !ledger;
    this.fileCheck = checkFile(this.ledger);
    this.offline = false;
    const local = await this.cache?.load();
    if (local?.pending?.length) {
      for (const op of local.pending) applyOp(this.ledger, op);
      this.pending = local.pending;
      this.save();
    }
    this.persist();
    this.emit();
  }

  // Open the encrypted copy on this device (no connection).
  async loadOffline() {
    const local = await this.cache?.load();
    if (!local?.ledger) return false;
    this.ledger = normalize(local.ledger); this.etag = local.etag; this.pending = local.pending || [];
    this.offline = true; this.status = this.pending.length ? 'offline' : 'idle'; this.savedAt = local.savedAt;
    this.emit();
    return true;
  }

  apply(...ops) {
    if (this.guard && !this.guard(ops)) return Promise.resolve(false);
    if (!ops.every((o) => o.type === 'audit' || o.noAudit)) ops = [...ops, { type: 'audit', entry: { at: new Date().toISOString(), device: this.device || 'This device', what: describeOps(ops), n: ops.length }, noUndo: ops.every((o) => o.noUndo) }];
    const undoable = !ops.every((o) => o.noUndo);
    if (undoable) {
      this.undoStack.push(JSON.stringify(this.ledger));
      if (this.undoStack.length > 10) this.undoStack.shift();
      this.lastChange = Date.now();
    }
    const list = touched(ops), before = list.length ? snapshot(this.ledger, list) : null;
    for (const op of ops) { const { noUndo, ...o } = op; applyOp(this.ledger, o); this.pending.push(o); }
    if (before) {
      const au = ops.find((o) => o.type === 'audit')?.entry;
      const es = entries(before, snapshot(this.ledger, list), { at: au?.at || new Date().toISOString(), dev: au?.device || this.device || 'This device', what: au?.what });
      if (es.length) { const h = { type: 'history', entries: es }; applyOp(this.ledger, h); this.pending.push(h); }
    }
    this.persist();
    this.emit();
    return this.save();
  }
  canUndo() { return this.undoStack.length > 0; }
  undo() {
    const prev = this.undoStack.pop();
    if (!prev) return;
    this.lastChange = 0;
    const op = { type: 'replaceAll', ledger: JSON.parse(prev) };
    const au = { type: 'audit', entry: { at: new Date().toISOString(), device: this.device || 'This device', what: 'undid the last change', n: 1 } };
    applyOp(this.ledger, op); applyOp(this.ledger, au); this.pending.push(op, au);
    this.persist(); this.emit();
    return this.save();
  }

  save() {
    if (this.saving) return this.saving.then(() => (this.pending.length && this.status !== 'offline' ? this.save() : undefined));
    this.saving = (async () => {
      try {
        while (this.pending.length) {
          this.status = 'saving'; this.emit();
          const sent = this.pending.length;
          let ok = false;
          for (let attempt = 0; attempt < 5 && !ok; attempt++) {
            try {
              const chk = checkFile(this.ledger);
              this.fileCheck = chk;
              if (!chk.ok) throw new Error('Not saved, to protect your file: ' + chk.fatal[0] + ' Undo the last change or reload.');
              this.etag = await this.storage.saveLedger(this.ledger, this.etag);
              this.pending = this.pending.slice(sent);
              ok = true;
            } catch (e) {
              if (!(e instanceof ConflictError)) throw e;
              // Someone else saved first: take their copy and replay our edits on it.
              const { ledger, etag } = await this.storage.load();
              const merged = normalize(ledger || emptyLedger());
              for (const op of this.pending) applyOp(merged, op);
              this.ledger = merged; this.etag = etag;
              this.emit();
            }
          }
          if (!ok) throw new Error('Kept clashing with another device. Reload and try again.');
        }
        this.status = 'saved'; this.error = null; this.offline = false;
      } catch (e) {
        if (isNetworkError(e)) { this.status = 'offline'; this.error = null; this.offline = true; }
        else { this.status = 'error'; this.error = e.message || String(e); }
      } finally {
        this.saving = null;
        this.persist();
        this.emit();
      }
    })();
    return this.saving;
  }

  async refresh() {
    if (this.pending.length || this.saving) { if (this.pending.length && this.status === 'offline') this.save(); return; }
    const { ledger, etag } = await this.storage.load();
    this.offline = false;
    if (etag !== this.etag) { this.ledger = normalize(ledger || emptyLedger()); this.etag = etag; this.persist(); this.emit(); }
  }
}
