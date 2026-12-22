// Quicken Interchange Format (QIF) import. Quicken for Windows exports this via
// File > Export > QIF file. Covers bank, cash, credit card, asset/liability and the
// cash side of investment accounts. Security holdings and prices are not imported.

import { parseMoney } from './ledger.js';

const TYPE_MAP = {
  bank: 'current', cash: 'cash', ccard: 'credit', 'oth a': 'other', 'oth l': 'loan', invst: 'investment', port: 'investment',
  'invoice': null, memorized: null, cat: null, class: null, security: null, prices: null,
};

// Dates: 25/12'03, 25/12/2003, 25/12/03, 25.12.2003, 2003-12-25. dayFirst decides 1/2/03.
export function qifDate(s, dayFirst = true) {
  s = s.trim().replace(/\s/g, '').replace("'", '/');
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/);
  if (!m) return null;
  let a = +m[1], b = +m[2], y = +m[3];
  if (y < 100) y += y < 50 ? 2000 : 1900;
  return dayFirst ? iso(y, b, a) : iso(y, a, b);
}
function iso(y, mo, d) {
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCMonth() === mo - 1 ? dt.toISOString().slice(0, 10) : null;
}

// Guess date order: any first field > 12 means day-first; any second field > 12 means month-first.
export function guessDayFirst(text) {
  let dayFirst = 0, monthFirst = 0;
  for (const m of text.matchAll(/^D\s*(\d{1,2})[\/.\-](\d{1,2})/gm)) {
    if (+m[1] > 12) dayFirst++;
    if (+m[2] > 12) monthFirst++;
  }
  return monthFirst > dayFirst ? false : true;
}

function cleanCategory(l) {
  return l.split('/')[0].trim().split(':').map((x) => x.trim()).filter(Boolean).join(': '); // drop Quicken "/class"
}

// Returns { accounts: [{name, type, txns: [...]}], warnings }
export function parseQIF(text, { dayFirst = guessDayFirst(text), defaultName = 'Imported account' } = {}) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const accounts = [];
  const warnings = [];
  let section = null; // current !Type
  let inAccountList = false;
  let pendingAccount = null; // from !Account block
  let current = null; // account receiving transactions
  let rec = {};
  const getAccount = (name, type) => {
    let a = accounts.find((x) => x.name === name);
    if (!a) { a = { name, type, qifType: section, txns: [] }; accounts.push(a); }
    return a;
  };
  const finishRecord = () => {
    if (inAccountList) {
      if (rec.N) pendingAccount = { name: rec.N, type: TYPE_MAP[(rec.T || '').toLowerCase()] || 'other', desc: rec.D };
      rec = {}; return;
    }
    if (!section || TYPE_MAP[section] === null || TYPE_MAP[section] === undefined) { rec = {}; return; }
    if (!current) current = getAccount(pendingAccount?.name || defaultName, TYPE_MAP[section]);
    if (rec.D) {
      const t = toTxn(rec, section, dayFirst);
      if (t) current.txns.push(t); else warnings.push(`Skipped an entry dated ${rec.D}`);
    }
    rec = {};
  };
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '');
    if (!line) continue;
    if (line[0] === '!') {
      const tag = line.slice(1).toLowerCase();
      if (tag.startsWith('option') || tag.startsWith('clear')) {
        if (tag === 'option:autoswitch') inAccountList = true;
        if (tag === 'clear:autoswitch') inAccountList = false;
        continue;
      }
      if (tag === 'account') { inAccountList = true; continue; }
      if (tag.startsWith('type:')) {
        section = tag.slice(5).trim();
        inAccountList = false;
        if (TYPE_MAP[section]) current = getAccount(pendingAccount?.name || defaultName, pendingAccount?.type || TYPE_MAP[section]);
        else current = null;
        continue;
      }
      continue;
    }
    if (line[0] === '^') { finishRecord(); continue; }
    const code = line[0], val = line.slice(1);
    if (code === 'S' || code === 'E' || code === '$') {
      rec.splits ||= [];
      if (code === 'S') rec.splits.push({ L: val });
      else { const sp = rec.splits[rec.splits.length - 1] || (rec.splits.push({}), rec.splits[rec.splits.length - 1]); sp[code] = val; }
    } else rec[code] = rec[code] === undefined ? val : rec[code];
  }
  if (Object.keys(rec).length) finishRecord();
  return { accounts: accounts.filter((a) => a.txns.length), warnings, dayFirst };
}

function toTxn(r, section, dayFirst) {
  const date = qifDate(r.D, dayFirst);
  if (!date) return null;
  const base = { date, payee: (r.P || '').trim(), memo: (r.M || '').trim(), cleared: /[xX*cR]/.test(r.C || ''), number: r.N || '' };
  if (section === 'invst') {
    const action = (r.N || '').toLowerCase();
    const amt = parseMoney(r.T || r.U || '');
    base.number = '';
    base.payee = base.payee || (r.Y ? r.Y.trim() : '');
    if (amt === null) return null;
    const transfer = r.L && /^\[.*\]$/.test(r.L.trim()) ? r.L.trim().slice(1, -1) : null;
    switch (action) {
      case 'div': case 'divx': return { ...base, amount: Math.abs(amt), category: 'Dividends', transfer: action === 'divx' ? transfer : null, sign: 1 };
      case 'intinc': case 'intincx': return { ...base, amount: Math.abs(amt), category: 'Interest', transfer: action === 'intincx' ? transfer : null };
      case 'miscinc': case 'miscincx': return { ...base, amount: Math.abs(amt), category: r.L ? cleanCategory(r.L) : 'Investment income' };
      case 'miscexp': case 'miscexpx': return { ...base, amount: -Math.abs(amt), category: r.L ? cleanCategory(r.L) : 'Investment costs' };
      case 'xin': case 'contribx': return { ...base, amount: Math.abs(amt), transfer, category: transfer ? null : 'Transfer in' };
      case 'xout': case 'withdrwx': return { ...base, amount: -Math.abs(amt), transfer, category: transfer ? null : 'Transfer out' };
      case 'cgshort': case 'cglong': case 'cgmid': return { ...base, amount: Math.abs(amt), category: 'Capital gains distribution' };
      default: return { ...base, amount: 0, skip: `investment action ${r.N}` };
    }
  }
  const amount = parseMoney(r.T ?? r.U ?? '');
  if (amount === null) return null;
  const t = { ...base, amount };
  const L = (r.L || '').trim();
  if (/^\[.*\]$/.test(L)) t.transfer = L.slice(1, -1).split('/')[0];
  else if (L) t.category = cleanCategory(L);
  if (r.splits?.length > 1 || (r.splits?.length === 1 && r.splits[0].$)) {
    t.splits = r.splits.map((s) => {
      const l = (s.L || '').trim();
      const sp = { amount: parseMoney(s.$ || '0') || 0, memo: (s.E || '').trim() };
      if (/^\[.*\]$/.test(l)) sp.transfer = l.slice(1, -1).split('/')[0]; else if (l) sp.category = cleanCategory(l);
      return sp;
    });
  }
  return t;
}

// Turn parsed QIF accounts into ledger records.
// plan: { [qifName]: { target: 'new' | 'skip' | <existing account id>, type, name, before: 'YYYY-MM-DD' | '' } }
export function buildQifImport(parsed, plan, L, { uid, categoryLookup }) {
  const idFor = new Map(); // qif name -> account id
  const newAccounts = [];
  const openingUpdates = [];
  const summary = [];
  for (const a of parsed.accounts) {
    const p = plan[a.name];
    if (!p || p.target === 'skip') continue;
    if (p.target === 'new') {
      const acc = { id: uid('a'), name: (p.name || a.name).trim(), type: p.type || a.type || 'other', opening: 0, closed: false };
      newAccounts.push(acc); idFor.set(a.name, acc.id);
    } else idFor.set(a.name, p.target);
  }
  const existingByName = new Map(L.accounts.map((x) => [x.name.toLowerCase(), x.id]));
  const resolve = (name) => idFor.get(name) || existingByName.get((name || '').toLowerCase()) || null;

  const plain = [];
  const transfers = new Map();
  for (const a of parsed.accounts) {
    const id = idFor.get(a.name);
    if (!id) continue;
    const p = plan[a.name];
    let opening = 0, count = 0, skippedInv = 0, firstDate = null, lastDate = null, total = 0;
    for (const t of a.txns) {
      if (t.skip) { skippedInv++; continue; }
      const isOpening = t.transfer && t.transfer === a.name;
      if (isOpening || /^opening balance$/i.test(t.payee) && !t.category && !t.transfer) { opening += t.amount; continue; }
      if (p.before && t.date >= p.before) continue;
      const parts = t.splits ? t.splits.map((s) => ({ ...t, ...s, memo: [t.memo, s.memo].filter(Boolean).join(' · '), splits: undefined })) : [t];
      for (const s of parts) {
        if (!s.amount) continue;
        count++; total += s.amount;
        firstDate = !firstDate || s.date < firstDate ? s.date : firstDate;
        lastDate = !lastDate || s.date > lastDate ? s.date : lastDate;
        const other = s.transfer ? resolve(s.transfer) : null;
        if (s.transfer && other && other !== id) {
          const [from, to, amt] = s.amount < 0 ? [id, other, s.amount] : [other, id, -s.amount];
          const key = `${s.date}|${from}|${to}|${amt}`;
          const side = s.amount < 0 ? 'out' : 'in';
          const e = transfers.get(key) || { out: 0, in: 0, txn: null };
          e[side]++;
          if (!e.txn || side === 'out') e.txn = { date: s.date, account: from, to, amount: amt, payee: s.payee, memo: s.memo, category: null, cleared: s.cleared };
          transfers.set(key, e);
        } else {
          let category = s.category ? categoryLookup(s.category) : null;
          let memo = s.memo;
          if (s.transfer && !other) { category = categoryLookup('Transfer: ' + s.transfer); }
          plain.push({ date: s.date, account: id, amount: s.amount, payee: s.payee, memo, category, to: null, cleared: s.cleared });
        }
      }
    }
    const existing = L.accounts.find((x) => x.id === id);
    if (existing) openingUpdates.push({ ...existing, opening });
    else newAccounts.find((x) => x.id === id).opening = opening;
    summary.push({ name: a.name, id, count, skippedInv, firstDate, lastDate, opening, closing: opening + total });
  }
  const txns = [...plain];
  for (const e of transfers.values()) {
    const n = Math.max(e.out, e.in);
    for (let i = 0; i < n; i++) txns.push({ ...e.txn });
  }
  txns.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return { newAccounts, openingUpdates, transactions: txns.map((t) => ({ id: uid('t'), ...t })), summary };
}

// ---------- export ----------
const QIF_TYPE = { current: 'Bank', savings: 'Bank', isa: 'Bank', credit: 'CCard', cash: 'Cash', loan: 'Oth L', investment: 'Oth A', pension: 'Oth A', other: 'Oth A' };
const qifCat = (name) => name.split(':').map((x) => x.trim()).join(':');
const qd = (iso) => { const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; };
const qa = (minor) => (minor / 100).toFixed(2);
const clean = (s) => String(s || '').replace(/[\r\n]+/g, ' ').trim();

// opts: { from, to, accountIds } — all optional. Returns QIF text (UK day/month dates).
export function exportQIF(L, { from = '', to = '', accountIds = null } = {}) {
  const accounts = L.accounts.filter((a) => !accountIds || accountIds.includes(a.id));
  const name = (id) => L.accounts.find((a) => a.id === id)?.name || 'Unknown';
  const out = [];
  // categories
  const used = new Map();
  for (const t of L.transactions) if (t.category && !t.to) used.set(t.category, (used.get(t.category) || 0) + Math.sign(t.amount));
  if (used.size) {
    out.push('!Type:Cat');
    for (const c of L.categories) {
      if (!used.has(c.id)) continue;
      out.push('N' + qifCat(c.name), used.get(c.id) > 0 ? 'I' : 'E', '^');
    }
  }
  out.push('!Option:AutoSwitch', '!Account');
  for (const a of accounts) out.push('N' + clean(a.name), 'T' + QIF_TYPE[a.type || 'other'], ...(a.institution ? ['D' + clean(a.institution)] : []), '^');
  out.push('!Clear:AutoSwitch');
  let count = 0;
  for (const a of accounts) {
    out.push('!Account', 'N' + clean(a.name), 'T' + QIF_TYPE[a.type || 'other'], '^', '!Type:' + QIF_TYPE[a.type || 'other']);
    // opening balance as at the start of the range
    let opening = a.opening || 0;
    let firstDate = null;
    const rows = [];
    for (const t of L.transactions) {
      const mine = t.account === a.id, recv = t.to === a.id && t.account !== a.id;
      if (!mine && !recv) continue;
      const amt = mine ? t.amount : (t.toAmount ?? -t.amount);
      if (from && t.date < from) { opening += amt; continue; }
      if (to && t.date > to) continue;
      rows.push({ t, amt, other: mine ? t.to : t.account });
      if (!firstDate || t.date < firstDate) firstDate = t.date;
    }
    rows.sort((x, y) => (x.t.date + String(x.t.seq || 0).padStart(9, '0')).localeCompare(y.t.date + String(y.t.seq || 0).padStart(9, '0')));
    const openDate = from || firstDate || new Date().toISOString().slice(0, 10);
    out.push('D' + qd(openDate), 'T' + qa(opening), 'CX', 'POpening Balance', `L[${clean(a.name)}]`, '^');
    for (const { t, amt, other } of rows) {
      out.push('D' + qd(t.date), 'T' + qa(amt));
      if (t.cleared) out.push('C*');
      if (t.payee) out.push('P' + clean(t.payee));
      if (t.memo) out.push('M' + clean(t.memo));
      if (other) out.push(`L[${clean(name(other))}]`);
      else if (t.category) out.push('L' + qifCat(L.categories.find((c) => c.id === t.category)?.name || ''));
      out.push('^');
      count++;
    }
  }
  return { text: out.join('\r\n') + '\r\n', count, accounts: accounts.length };
}

// Quicken for Windows (UK) reads QIF as Windows-1252, so encode to that.
const CP1252 = { 0x20ac: 0x80, 0x201a: 0x82, 0x192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x2c6: 0x88, 0x2030: 0x89, 0x160: 0x8a, 0x2039: 0x8b, 0x152: 0x8c, 0x17d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x2dc: 0x98, 0x2122: 0x99, 0x161: 0x9a, 0x203a: 0x9b, 0x153: 0x9c, 0x17e: 0x9e, 0x178: 0x9f };
export function toWindows1252(text) {
  const bytes = new Uint8Array(text.length);
  let n = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0);
    bytes[n++] = c < 0x80 || (c >= 0xa0 && c <= 0xff) ? c : CP1252[c] ?? 0x3f;
  }
  return bytes.slice(0, n);
}
