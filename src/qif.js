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
  const securities = [], prices = [];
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
    if (section === 'security') { if (rec.N) securities.push({ name: rec.N.trim(), symbol: (rec.S || '').trim(), type: (rec.T || '').trim() }); rec = {}; return; }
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
    if (section === 'prices') {
      const m = line.match(/^"?([^",]+)"?\s*,\s*([\d.,/ ]+)\s*,\s*"?([^"]+)"?/);
      if (m) {
        let pr = m[2].trim();
        if (pr.includes(' ')) { const [w, f] = pr.split(' '); const [a, b] = f.split('/'); pr = String(+w + a / b); } // "12 3/4"
        const d = qifDate(m[3], dayFirst);
        if (d && +pr > 0) prices.push({ symbol: m[1].trim(), price: +pr, date: d });
      }
      continue;
    }
    const code = line[0], val = line.slice(1);
    if (code === 'S' || code === 'E' || code === '$') {
      rec.splits ||= [];
      if (code === 'S') rec.splits.push({ L: val });
      else { const sp = rec.splits[rec.splits.length - 1] || (rec.splits.push({}), rec.splits[rec.splits.length - 1]); sp[code] = val; }
    } else rec[code] = rec[code] === undefined ? val : rec[code];
  }
  if (Object.keys(rec).length) finishRecord();
  return { accounts: accounts.filter((a) => a.txns.length), warnings, dayFirst, securities, prices };
}

function toTxn(r, section, dayFirst) {
  const date = qifDate(r.D, dayFirst);
  if (!date) return null;
  const base = { date, payee: (r.P || '').trim(), memo: (r.M || '').trim(), cleared: /[xX*cR]/.test(r.C || ''), number: r.N || '' };
  if (section === 'invst') {
    const action = (r.N || '').toLowerCase().replace(/\s/g, '');
    const total = parseMoney(r.T || r.U || '');
    const xferAmt = parseMoney(r.$ ?? r.splits?.[0]?.$ ?? '');
    base.number = '';
    const sec = r.Y ? r.Y.trim() : null;
    base.payee = base.payee || sec || '';
    const transfer = r.L && /^\[.*\]$/.test(r.L.trim()) ? r.L.trim().slice(1, -1) : null;
    const units = r.Q ? parseFloat(r.Q.replace(/,/g, '')) : 0;
    const price = r.I ? parseFloat(r.I.replace(/,/g, '')) : 0;
    const fees = parseMoney(r.O || '') || 0;
    const T = Math.abs(total ?? Math.round(units * price * 100));
    const X = (sign) => (transfer ? { name: transfer, amount: sign * Math.abs(xferAmt ?? T) } : null);
    switch (action) {
      case 'buy': case 'buyx': return { ...base, amount: -T, inv: { action: 'buy', sec, units, price, fees }, xfer: action === 'buyx' ? X(1) : null };
      case 'sell': case 'sellx': return { ...base, amount: T, inv: { action: 'sell', sec, units, price, fees }, xfer: action === 'sellx' ? X(-1) : null };
      case 'div': case 'divx': return { ...base, amount: T, category: 'Dividends', inv: sec ? { action: 'div', sec } : null, xfer: action === 'divx' ? X(-1) : null };
      case 'intinc': case 'intincx': return { ...base, amount: T, category: 'Interest', inv: { action: 'interest', sec }, xfer: action === 'intincx' ? X(-1) : null };
      case 'reinvdiv': case 'reinvlg': case 'reinvsh': case 'reinvmd': return { ...base, amount: 0, category: 'Dividends', inv: { action: 'reinvest', sec, units, price, income: T } };
      case 'reinvint': return { ...base, amount: 0, category: 'Interest', inv: { action: 'reinvest', sec, units, price, income: T } };
      case 'shrsin': return { ...base, amount: 0, inv: { action: 'sharesIn', sec, units, price, cost: total !== null ? T : undefined } };
      case 'shrsout': return { ...base, amount: 0, inv: { action: 'sharesOut', sec, units, price } };
      case 'miscinc': case 'miscincx': return { ...base, amount: T, category: r.L && !transfer ? cleanCategory(r.L) : 'Investment income', xfer: action === 'miscincx' ? X(-1) : null };
      case 'miscexp': case 'miscexpx': return { ...base, amount: -T, category: 'Investment fees', inv: { action: 'fee', sec }, xfer: action === 'miscexpx' ? X(1) : null };
      case 'xin': case 'contribx': return { ...base, amount: T, transfer, category: transfer ? null : 'Transfer in' };
      case 'xout': case 'withdrwx': return { ...base, amount: -T, transfer, category: transfer ? null : 'Transfer out' };
      case 'cgshort': case 'cglong': case 'cgmid': case 'cgshortx': case 'cglongx': case 'cgmidx': return { ...base, amount: T, category: 'Capital gains distribution', inv: sec ? { action: 'div', sec } : null, xfer: action.endsWith('x') ? X(-1) : null };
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
  // investments: match by name or symbol, else create
  const newSecurities = [];
  const symbolName = new Map((parsed.securities || []).map((x) => [x.name, x.symbol]));
  const secId = (name) => {
    if (!name) return null;
    const sym = symbolName.get(name) || '';
    const ex = [...L.securities, ...newSecurities].find((x) => x.name.toLowerCase() === name.toLowerCase() || (sym && x.ticker === sym.toUpperCase()));
    if (ex) return ex.id;
    const kindOf = (t) => (/stock|share/i.test(t) ? 'share' : /fund|unit|oeic/i.test(t) ? 'fund' : /etf/i.test(t) ? 'etf' : /bond|gilt/i.test(t) ? 'bond' : 'fund');
    const s = { id: uid('s'), name, ticker: sym.toUpperCase(), isin: '', kind: kindOf((parsed.securities || []).find((x) => x.name === name)?.type || '') };
    newSecurities.push(s);
    return s.id;
  };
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
      if (t.inv || t.xfer) {
        count++; total += t.amount;
        firstDate = !firstDate || t.date < firstDate ? t.date : firstDate;
        lastDate = !lastDate || t.date > lastDate ? t.date : lastDate;
        if (t.inv) {
          const { sec, ...inv } = t.inv;
          plain.push({ date: t.date, account: id, amount: t.amount, payee: t.payee, memo: t.memo, category: t.category ? categoryLookup(t.category) : null, to: null, cleared: t.cleared, inv: { ...inv, security: secId(sec) } });
        } else if (t.amount) {
          plain.push({ date: t.date, account: id, amount: t.amount, payee: t.payee, memo: t.memo, category: t.category ? categoryLookup(t.category) : null, to: null, cleared: t.cleared });
        }
        if (t.xfer) {
          const other = resolve(t.xfer.name);
          total += t.xfer.amount;
          if (other && other !== id) {
            const [from, to, amt] = t.xfer.amount < 0 ? [id, other, t.xfer.amount] : [other, id, -t.xfer.amount];
            const key = `${t.date}|${from}|${to}|${amt}`;
            const side = t.xfer.amount < 0 ? 'out' : 'in';
            const e = transfers.get(key) || { out: 0, in: 0, txn: null };
            e[side]++;
            if (!e.txn || side === 'out') e.txn = { date: t.date, account: from, to, amount: amt, payee: t.payee, memo: t.memo, category: null, cleared: t.cleared };
            transfers.set(key, e);
          }
        }
        continue;
      }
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
  const allSec = [...L.securities, ...newSecurities];
  const prices = (parsed.prices || []).map((p) => {
    const s = allSec.find((x) => x.ticker === p.symbol.toUpperCase() || x.name.toLowerCase() === p.symbol.toLowerCase());
    return s ? { security: s.id, date: p.date, price: p.price } : null;
  }).filter(Boolean);
  return { newAccounts, openingUpdates, transactions: txns.map((t) => ({ id: uid('t'), ...t })), summary, securities: newSecurities, prices };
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
  const secs = L.securities || [];
  const secName = (id) => secs.find((x) => x.id === id)?.name || 'Unknown';
  const isInv = (a) => L.transactions.some((t) => t.inv && t.account === a.id);
  const typeOf = (a) => (isInv(a) ? 'Invst' : QIF_TYPE[a.type || 'other'] || 'Oth A');
  const out = [];
  const used = new Map();
  for (const t of L.transactions) for (const p of (t.splits?.length ? t.splits : [{ category: t.category, amount: t.amount }])) if (p.category && !t.to) used.set(p.category, (used.get(p.category) || 0) + Math.sign(p.amount));
  if (used.size) {
    out.push('!Type:Cat');
    for (const c of L.categories) if (used.has(c.id)) out.push('N' + qifCat(c.name), used.get(c.id) > 0 ? 'I' : 'E', '^');
  }
  const usedSec = secs.filter((x) => L.transactions.some((t) => t.inv?.security === x.id));
  if (usedSec.length) {
    for (const x of usedSec) out.push('!Type:Security', 'N' + clean(x.name), ...(x.ticker ? ['S' + x.ticker] : []), 'T' + ({ share: 'Stock', fund: 'Mutual Fund', etf: 'ETF', trust: 'Stock', bond: 'Bond' }[x.kind] || 'Other'), '^');
  }
  out.push('!Option:AutoSwitch', '!Account');
  for (const a of accounts) out.push('N' + clean(a.name), 'T' + typeOf(a), ...(a.institution ? ['D' + clean(a.institution)] : []), '^');
  out.push('!Clear:AutoSwitch');
  const catName = (id) => qifCat(L.categories.find((c) => c.id === id)?.name || '');
  let count = 0;
  for (const a of accounts) {
    const type = typeOf(a);
    out.push('!Account', 'N' + clean(a.name), 'T' + type, '^', '!Type:' + type);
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
    // Valued accounts: add a market value change at each valuation so Quicken shows the same value
    const vals = (L.valuations || []).filter((v) => v.account === a.id && v.value != null && (!to || v.date <= to)).sort((x, y) => x.date.localeCompare(y.date));
    if (vals.length && type !== 'Invst') {
      let run = a.opening || 0, adj = 0;
      const all = L.transactions.filter((t) => t.account === a.id || t.to === a.id).map((t) => ({ date: t.date, amt: t.account === a.id ? t.amount : (t.toAmount ?? -t.amount) }));
      for (const v of vals) {
        const flows = all.filter((x) => x.date <= v.date).reduce((s2, x) => s2 + x.amt, 0);
        const diff = v.value - ((a.opening || 0) + flows + adj);
        adj += diff;
        if (from && v.date < from) { opening += diff; continue; }
        if (diff) rows.push({ t: { date: v.date, seq: 1e9, payee: 'Valuation', memo: v.note || '', cleared: true, valuation: true }, amt: diff, other: null });
        if (!firstDate || v.date < firstDate) firstDate = v.date;
      }
    }
    rows.sort((x, y) => (x.t.date + String(x.t.seq || 0).padStart(10, '0')).localeCompare(y.t.date + String(y.t.seq || 0).padStart(10, '0')));
    const openDate = from || firstDate || new Date().toISOString().slice(0, 10);
    if (type === 'Invst') {
      if (opening) out.push('D' + qd(openDate), 'NXIn', 'T' + qa(Math.abs(opening)), 'POpening Balance', `L[${clean(a.name)}]`, '$' + qa(Math.abs(opening)), '^');
    } else out.push('D' + qd(openDate), 'T' + qa(opening), 'CX', 'POpening Balance', `L[${clean(a.name)}]`, '^');
    for (const { t, amt, other } of rows) {
      out.push('D' + qd(t.date));
      if (type === 'Invst') {
        const i = t.inv;
        if (i) {
          const N = { buy: 'Buy', sell: 'Sell', div: 'Div', interest: 'IntInc', reinvest: 'ReinvDiv', sharesIn: 'ShrsIn', sharesOut: 'ShrsOut', fee: 'MiscExp' }[i.action];
          out.push('N' + N);
          if (i.security) out.push('Y' + clean(secName(i.security)));
          if (i.price) out.push('I' + i.price);
          if (i.units) out.push('Q' + i.units);
          if (i.fees) out.push('O' + qa(i.fees));
          const T = i.action === 'reinvest' ? i.income : i.action === 'sharesIn' ? (i.cost ?? 0) : Math.abs(amt);
          if (T) out.push('T' + qa(T));
        } else if (other) {
          out.push(amt >= 0 ? 'NXIn' : 'NXOut', 'T' + qa(Math.abs(amt)), `L[${clean(name(other))}]`, '$' + qa(Math.abs(amt)));
        } else {
          out.push(amt >= 0 ? 'NMiscInc' : 'NMiscExp', 'T' + qa(Math.abs(amt)));
          if (t.category) out.push('L' + catName(t.category));
        }
        if (t.payee) out.push('P' + clean(t.payee));
        if (t.memo) out.push('M' + clean(t.memo));
        out.push('^'); count++;
        continue;
      }
      out.push('T' + qa(amt));
      if (t.cleared) out.push('C*');
      if (t.payee) out.push('P' + clean(t.payee));
      if (t.memo) out.push('M' + clean(t.memo));
      if (other) out.push(`L[${clean(name(other))}]`);
      else if (t.valuation) out.push('LMarket value change');
      else if (t.splits?.length) {
        for (const p of t.splits) { out.push('S' + (p.category ? catName(p.category) : ''), ...(p.memo ? ['E' + clean(p.memo)] : []), '$' + qa(p.amount)); }
      } else if (t.category) out.push('L' + catName(t.category));
      out.push('^');
      count++;
    }
  }
  const pr = (L.prices || []).filter((p) => (!from || p.date >= from) && (!to || p.date <= to));
  if (pr.length) {
    out.push('!Type:Prices');
    for (const p of pr) { const x = secs.find((y) => y.id === p.security); if (x) out.push(`"${x.ticker || x.name}",${p.price},"${qd(p.date)}"`, '^'); }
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
