// Import a pension statement (PDF or screenshot): the value and date are read on this device, checked
// by you, and saved as the pot's valuation. From the Statement Inbox, or Import a statement on a pension.
import { todayISO, fmtDate, uid, parseMoney, accountById } from './ledger.js';
import { parsePensionStatement, matchPensionAccount } from './penstatement.js';
import { kindOf } from './pension.js';

export function installPenImport(api) {
  const { esc, actions, views } = api;
  const L = () => api.L;
  let st = null; // { name, acct, found, inbox, busy }
  const pounds = (p) => (p == null ? '' : (p / 100).toFixed(2));
  const gbp = (p) => '£' + (Math.round(p) / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // read a file, then show what was found; acct may be a guess or empty
  api.penImportStart = async (file, acct, extra = {}) => {
    st = { name: file.name, acct: acct || null, found: null, busy: true, ...extra };
    location.hash = '#/penimport'; api.render();
    try {
      const text = await api.readText(file);
      const found = parsePensionStatement(text);
      const m = !st.acct ? matchPensionAccount(L().accounts, found) : null;
      st = { ...st, found, acct: st.acct || m?.id || null, matchedBy: m?.by || null, busy: false, empty: !text.trim() };
    } catch (e) { st = { ...st, busy: false, error: e.message || String(e) }; }
    api.render();
  };
  // does a file look like a pension statement? (used by the Inbox when it can't tell from the account)
  api.looksLikePension = (text) => { const f = parsePensionStatement(text); return f.isPension && (f.value != null || f.dbAnnual != null || f.dbBuilt != null); };

  views.penimport = () => {
    const head = `<header><a href="${st?.inbox ? '#/inbox' : st?.acct ? '#/pension/' + st.acct : '#/pensions'}" class="back">‹ ${st?.inbox ? 'Inbox' : 'Pensions'}</a><a class="link" href="#/help/pensions">Help</a></header><h1 class="pad">Pension statement</h1>`;
    if (!st) return `${head}<section class="card"><p class="small">Choose a statement from a pension's screen, or save one to your Statement Inbox.</p></section>`;
    if (st.busy) return `${head}<section class="card od-busy"><span class="od-spin" aria-hidden="true"></span><span>Reading ${esc(st.name)} on this device…</span></section>`;
    if (st.error) return `${head}<section class="card"><p class="bill-warn">Couldn't read ${esc(st.name)}: ${esc(st.error)}</p></section>`;
    const f = st.found, pens = L().accounts.filter((a) => !a.closed && a.type === 'pension');
    const a = st.acct ? accountById(L(), st.acct) : null, db = a ? kindOf(a) === 'db' : f.value == null && f.dbAnnual != null;
    const last = a ? [...L().valuations.filter((v) => v.account === a.id)].sort((x, y) => x.date.localeCompare(y.date)).pop() : null;
    const nothing = f.value == null && f.dbAnnual == null && f.dbBuilt == null;
    const p = a?.pension || {};
    const chargeNow = p.charge;
    return `${head}
      <p class="pad small ip-intro">Read from <b>${esc(st.name)}</b> on this device. Check the figures against the statement, change anything that's wrong, then save.</p>
      ${st.empty ? `<p class="pad bill-warn">No text found in it (it may be a scan). Save a screenshot of the page with the value instead, or type the figures below.</p>` : nothing ? `<p class="pad bill-warn">No value was found. Type it in from the statement below.</p>` : ''}
      <form class="card pi-form" data-pi>
        <label class="ip-field"><span>Pension</span><select name="acct" data-on="change" data-act="piAcct"><option value="">Choose…</option>${pens.map((x) => `<option value="${x.id}" ${x.id === st.acct ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
        ${st.matchedBy ? `<p class="small">Matched by its ${st.matchedBy === 'number' ? 'plan number' : "provider's name"}.</p>` : ''}
        <label class="ip-field"><span>Date of the value</span><input type="date" name="date" value="${f.date || todayISO()}"></label>
        ${db ? `<label class="ip-field"><span>Pension a year £</span><input name="pension" inputmode="decimal" value="${pounds(f.dbAnnual ?? f.dbBuilt)}"></label>
          <label class="ip-field"><span>Estimate is for</span><select name="basis"><option value="age" ${f.npaAge && f.dbAnnual != null ? 'selected' : ''}>Age${f.npaAge ? ` ${f.npaAge}` : ''} (normal pension age)</option><option value="now" ${f.dbAnnual == null ? 'selected' : ''}>Built up so far</option></select></label>
          <input type="hidden" name="atAge" value="${f.npaAge || ''}">
          <label class="ip-field"><span>Lump sum £ (optional)</span><input name="lump" inputmode="decimal" value="${pounds(f.dbLump)}"></label>
          ${f.dbBuilt != null && f.dbAnnual != null ? `<p class="small">Also on the statement: ${gbp(f.dbBuilt)} a year built up so far.</p>` : ''}`
        : `<label class="ip-field big-field"><span>Value £</span><input name="value" inputmode="decimal" value="${pounds(f.value)}" required></label>
          ${f.line ? `<p class="small pi-line">Found: “${esc(f.line.slice(0, 120))}”</p>` : ''}
          ${f.others?.filter((o) => o.value !== f.value).length ? `<p class="small">Other amounts that looked like a value: ${f.others.filter((o) => o.value !== f.value).map((o) => `<button type="button" class="link" data-act="piUse" data-v="${o.value}">${gbp(o.value)}</button>`).join(', ')}</p>` : ''}`}
        ${last ? `<p class="small">Last value: ${last.value != null ? gbp(last.value) : last.pension ? gbp(last.pension) + ' a year' : ''} on ${fmtDate(last.date)}.${f.date && f.date < last.date ? ' This statement is older, so it\'s added to the history and today\'s value stays the latest.' : ''}</p>` : ''}
        ${!db && f.charge != null && a ? `<label class="check-row small"><input type="checkbox" name="charge" ${chargeNow == null || +chargeNow !== f.charge ? 'checked' : ''}> Set the yearly charge to ${f.charge}%${chargeNow != null ? ` (now ${chargeNow}%)` : ''}</label>` : ''}
        ${f.policy && a && !a.number ? `<label class="check-row small"><input type="checkbox" name="policy" checked> Save plan number ${esc(f.policy)}, so the next statement is matched</label>` : ''}
        <div class="buttons"><button type="button" data-act="piCancel">Cancel</button><button class="primary" type="button" data-act="piSave">Save</button></div>
      </form>
      <p class="foot pad">The statement stays where it is${st.inbox ? ' until you save, then it moves to Inbox › Imported' : ''}. Nothing is sent anywhere.</p>`;
  };
  const form = () => document.querySelector('[data-pi]');
  actions.piAcct = (el) => { st.acct = el.value || null; st.matchedBy = null; api.render(); };
  actions.piUse = (el) => { const i = form()?.querySelector('[name=value]'); if (i) i.value = pounds(+el.dataset.v); };
  actions.piCancel = () => { const s = st; st = null; location.hash = s?.inbox ? '#/inbox' : s?.acct ? '#/pension/' + s.acct : '#/pensions'; };
  actions.piSave = async () => {
    const F = form(); if (!F || !st) return;
    const acct = F.acct.value; if (!acct) { alert('Choose which pension this statement is for.'); return; }
    const a = accountById(L(), acct), db = kindOf(a) === 'db';
    const date = F.date.value || todayISO();
    const same = L().valuations.find((v) => v.account === acct && v.date === date);
    const rec = { id: same?.id || uid('v'), account: acct, date, note: `From statement ${st.name}`.slice(0, 120) };
    if (db) {
      rec.pension = parseMoney(F.pension.value) || 0; rec.lump = parseMoney(F.lump.value) || 0; rec.value = same?.value ?? null;
      if (F.basis.value === 'age') { rec.atAge = parseInt(F.atAge.value, 10) || null; if (!rec.atAge) { const ag = parseInt(prompt('The estimate is for which age?', '65'), 10); if (!ag) return; rec.atAge = ag; } }
      if (!rec.pension) { alert('Enter the pension a year.'); return; }
    } else {
      rec.value = parseMoney(F.value.value);
      if (rec.value == null) { alert('Enter the value.'); return; }
    }
    const ops = [{ type: 'upsertValuation', valuation: rec }];
    const patch = {};
    if (F.charge?.checked && st.found.charge != null) patch.pension = { ...a.pension, charge: st.found.charge };
    if (F.policy?.checked && st.found.policy) patch.number = st.found.policy;
    if (Object.keys(patch).length) ops.push({ type: 'upsertAccount', account: { ...a, ...patch } });
    api.store.apply(...ops);
    const s = st; st = null;
    api.toast(`${a.name}: ${db ? 'statement' : 'value'} saved for ${fmtDate(date)}`);
    if (s.inbox && api.inboxDone) await api.inboxDone(s.inbox, acct, '#/pension/' + acct); else location.hash = '#/pension/' + acct;
  };
  // on a pension's screen
  actions.piFile = async (el) => { const f = el.files?.[0]; if (f) await api.penImportStart(f, el.dataset.id); el.value = ''; };
}
