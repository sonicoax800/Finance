// More › Pay records: payslips, P60s and P11Ds from PDFs. One big PDF of payslips is split into a
// PDF for each pay date, saved in your OneDrive app folder (Attachments/pay), and linked to its record.
// Everything is read on this device.
import { todayISO, fmtDate, uid, parseMoney } from './ledger.js';
import { FIELDS, guessMap, readPayslip, groupPages, fileNameFor, paySettings, byYear, p60Check, allowance, codeAllowance, tyLabel, taxYearOfDate, BENEFIT_NAMES } from './payslip.js';
import { estimateTax } from './tax.js';

export function installPay(api) {
  const { esc, actions, views } = api;
  const L = () => api.L;
  const P = () => paySettings(L());
  const gbp = (p) => '£' + Math.round((p || 0) / 100).toLocaleString('en-GB');
  const gbp2 = (p) => (p == null ? '—' : '£' + ((p || 0) / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const savePay = (patch) => api.store.apply({ type: 'setSettings', settings: { pay: { ...(L().settings?.pay || {}), ...patch } } });
  let imp = null; // { files:[{name, blob, docs}], busy, label, pct, teach }
  const head = (title, back = '#/pay', label = 'Pay records') => `<header><a href="${back}" class="back">‹ ${label}</a><a class="link" href="#/help/pay">Help</a></header><h1 class="pad">${title}</h1>`;

  // ---------- reading the PDFs
  const needsLook = (d) => d.kind === 'payslip' && (!d.date || !d.read.balanced || d.read.unknown.length >= 2);
  async function readFiles(files) {
    imp = { files: [], busy: true, label: 'Reading…', pct: 0 }; location.hash = '#/pay'; api.render();
    const map = P().map;
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      imp.label = `Reading ${f.name}…`; imp.pct = i / files.length; api.render();
      try { const pages = await api.pdfPages(f); imp.files.push({ name: f.name, blob: f, docs: groupPages(pages, map) }); }
      catch (e) { imp.files.push({ name: f.name, blob: f, docs: [], error: e.message || String(e) }); }
    }
    imp.busy = false; api.render();
  }
  const allDocs = () => (imp?.files || []).flatMap((f) => f.docs.map((d) => ({ ...d, file: f })));
  const reread = () => { const map = P().map; for (const f of imp?.files || []) for (const d of f.docs) if (d.kind === 'payslip') { d.read = readPayslip(d.text, map); d.date = d.read.date; } };

  // ---------- saving: split each into its own PDF, upload, and record
  async function saveAll() {
    const docs = allDocs().filter((d) => d.kind !== 'payslip' || d.date);
    imp.busy = true; imp.label = 'Getting the PDF tools ready…'; imp.pct = 0; api.render();
    const lib = await import(/* @vite-ignore */ new URL('vendor/pdf-lib/pdf-lib.esm.min.js', location.href).href);
    const sources = new Map();
    const cur = P();
    const slips = [...cur.slips], p60s = [...cur.p60s], p11ds = [...cur.p11ds];
    let done = 0;
    for (const d of docs) {
      imp.label = `Saving ${fileNameFor(d)} (${done + 1} of ${docs.length})`; imp.pct = done / docs.length; api.render();
      let src = sources.get(d.file); if (!src) { src = await lib.PDFDocument.load(new Uint8Array(await d.file.blob.arrayBuffer()), { ignoreEncryption: true }); sources.set(d.file, src); }
      const out = await lib.PDFDocument.create();
      for (const p of await out.copyPages(src, d.pages)) out.addPage(p);
      const bytes = await out.save();
      const name = fileNameFor(d), path = `Attachments/pay/${d.kind === 'payslip' ? 'Payslips' : d.kind === 'p60' ? 'P60s' : 'P11Ds'}/${name}`;
      try { await api.store.storage.upload(path, new Blob([bytes], { type: 'application/pdf' })); } catch (e) { imp.busy = false; api.render(); alert(`Couldn't save ${name} to OneDrive: ${e.message || e}`); return; }
      const file = { name, path, type: 'application/pdf', size: bytes.length };
      if (d.kind === 'payslip') {
        const r = d.read, i = slips.findIndex((s) => s.date === d.date);
        const rec = { id: i >= 0 ? slips[i].id : uid('ps'), date: d.date, code: r.code, gross: r.gross, taxable: r.taxable, tax: r.tax, ni: r.ni, penEe: r.penEe, penEr: r.penEr, sl: r.sl, other: r.other, net: r.net, sacrifice: r.sacrifice, unknown: r.unknown.map((u) => u.label).slice(0, 8), balanced: r.balanced, file };
        if (i >= 0) slips[i] = rec; else slips.push(rec);
      } else if (d.kind === 'p60') {
        const r = d.read, i = p60s.findIndex((s) => s.ty === r.ty);
        const rec = { id: i >= 0 ? p60s[i].id : uid('p60'), ...r, file };
        if (i >= 0) p60s[i] = rec; else p60s.push(rec);
      } else {
        const r = d.read, i = p11ds.findIndex((s) => s.ty === r.ty);
        const rec = { id: i >= 0 ? p11ds[i].id : uid('p11d'), ...r, file };
        if (i >= 0) p11ds[i] = rec; else p11ds.push(rec);
      }
      done++;
    }
    slips.sort((a, b) => a.date.localeCompare(b.date));
    savePay({ slips, p60s, p11ds });
    const n = { payslip: 0, p60: 0, p11d: 0 }; for (const d of docs) n[d.kind]++;
    imp = null;
    api.toast(`Saved ${n.payslip} payslip${n.payslip === 1 ? '' : 's'}, ${n.p60} P60${n.p60 === 1 ? '' : 's'} and ${n.p11d} P11D${n.p11d === 1 ? '' : 's'}`);
    location.hash = '#/pay';
  }

  // ---------- 1. Pay records
  views.pay = (arg) => {
    if (arg === 'teach') return teachView();
    if (arg === 'years') return yearsView();
    if (arg === 'p60') return p60View();
    if (arg === 'allowance') return allowanceView();
    if (arg === 'benefits') return benefitsView();
    if (arg?.startsWith('slip-')) return slipView(arg.slice(5));
    if (arg?.startsWith('year-')) { sessionStorage.setItem('payYear', arg.slice(5)); return yearsView(); }
    const S = P(), Y = byYear(S);
    let importCard = '';
    if (imp?.busy) importCard = `<section class="card od-busy" aria-live="polite"><span class="od-spin" aria-hidden="true"></span><span>${esc(imp.label)}${imp.pct ? ` ${Math.round(imp.pct * 100)}%` : ''}</span></section>`;
    else if (imp) {
      const docs = allDocs(), n = { payslip: 0, p60: 0, p11d: 0 }; for (const d of docs) n[d.kind]++;
      const look = docs.filter(needsLook), errors = imp.files.filter((f) => f.error);
      const dupes = docs.filter((d) => d.kind === 'payslip' && S.slips.some((s) => s.date === d.date)).length;
      importCard = `<section class="card"><b>Ready to save: ${imp.files.length} file${imp.files.length === 1 ? '' : 's'}</b>
        <ul class="ip-kept"><li><span>Payslips</span><span>${n.payslip}</span></li><li><span>P60s</span><span>${n.p60}</span></li><li><span>P11Ds</span><span>${n.p11d}</span></li>
          ${look.length ? `<li><span class="rv-off">Payslips that need a look</span><span class="rv-off">${look.length}</span></li>` : ''}</ul>
        ${errors.map((f) => `<p class="bill-warn">Couldn't read ${esc(f.name)}: ${esc(f.error)}</p>`).join('')}
        ${dupes ? `<p class="small">${dupes} payslip${dupes === 1 ? ' is' : 's are'} already saved for the same pay date and will be replaced.</p>` : ''}
        ${look.length ? `<p class="small">${Object.keys(S.map).length ? 'Some payslips have lines it doesn\'t know yet, or don\'t add up.' : 'Show it once which line is which on your payslip; it then reads the rest.'}</p><a class="btn primary wide" href="#/pay/teach">Show it which line is which</a>` : ''}
        <div class="buttons"><button data-act="payCancel">Cancel</button><button class="primary" data-act="paySave" ${look.length && !Object.keys(S.map).length ? 'disabled' : ''}>Split and save each one</button></div>
        <p class="foot">Each payslip is saved as its own PDF, named by its pay date, in OneDrive › Apps › Finance › Attachments › pay.</p></section>`;
    }
    const yearRow = (r) => {
      const c = p60Check(r);
      const flag = r.missing.length && r.y < taxYearOfDate(todayISO()) ? `<small class="py-flag rv-off">${r.missing.length === 1 ? `${fmtDate(r.missing[0] + '-01').replace(/^\d+ /, '')} payslip missing` : `${r.missing.length} payslips missing`}</small>`
        : c ? `<small class="py-flag ${c.ok ? 'pos' : 'rv-off'}">${c.ok ? '✓ P60 matches' : 'P60 differs'}</small>` : r.y === taxYearOfDate(todayISO()) ? '<small class="py-flag">Year to date</small>' : '<small class="py-flag">No P60</small>';
      return `<li><a class="row acct" href="#/pay/year-${r.y}"><span class="p"><b>${r.label}</b><small>${r.slips.length} payslip${r.slips.length === 1 ? '' : 's'}${r.p60 ? ' · P60' : ''}${r.p11d ? ' · P11D' : ''}</small></span><span class="amt">${gbp(r.gross)}${flag}</span></a></li>`;
    };
    return `${head('Pay records', '#/more', 'More')}
      <p class="pad small ip-intro">Payslips, P60s and P11Ds, read on this device. Each PDF is kept in your OneDrive app folder.</p>
      <section class="card"><b>Add PDFs</b><p class="small">Choose as many as you like. One PDF with all your payslips is split into one for each pay date.</p>
        <label class="btn primary wide pi-pick">Choose PDFs<input type="file" accept="application/pdf" multiple data-on="change" data-act="payFiles" hidden></label></section>
      ${importCard}
      ${Y.length ? `<h2 class="pad ip-h">Tax years</h2><ul class="list accts">${Y.map(yearRow).join('')}</ul>
        <h2 class="pad ip-h">Reports</h2><nav class="ip-nav">
          <a class="card link-card" href="#/pay/years"><span><b>Pay and tax by year</b><small>Gross, tax, NI, pension and take-home, across your career</small></span><span class="chev">›</span></a>
          <a class="card link-card" href="#/pay/p60"><span><b>Check P60s</b><small>Each P60 against that year's payslips</small></span><span class="chev">›</span></a>
          <a class="card link-card" href="#/pay/allowance"><span><b>Pension allowance</b><small>What you've paid in, and unused allowance to carry forward</small></span><span class="chev">›</span></a>
          <a class="card link-card" href="#/pay/benefits"><span><b>Benefits (P11D)</b><small>Car, medical and others, for your tax</small></span><span class="chev">›</span></a></nav>`
        : !imp ? api.emptyState('No payslips yet. Choose your PDFs above: payslips, P60s and P11Ds can all go in together.') : ''}`;
  };
  actions.payFiles = (el) => { const fs = [...(el.files || [])]; el.value = ''; if (fs.length) readFiles(fs); };
  actions.payCancel = () => { imp = null; api.render(); };
  actions.paySave = () => saveAll();

  // ---------- 2. Show it once
  function teachView() {
    const d = allDocs().find(needsLook) || allDocs().find((x) => x.kind === 'payslip');
    if (!d) return `${head('Show it once')}<section class="card"><p class="small">Choose your payslip PDFs on Pay records first.</p></section>`;
    const map = P().map, guess = guessMap(d.read.items);
    const field = (k) => map[k] || guess[k] || 'ignore';
    const known = d.read.items.filter((it) => map[it.key]).length;
    return `${head('Show it once')}
      <p class="pad small ip-intro">The amounts on your payslip dated ${d.date ? fmtDate(d.date) : '(no date found)'}. Say what each one is; it's remembered for every payslip. Lines already set are kept.${known ? ` ${known} already known.` : ''}</p>
      <form class="card" data-teach><ul class="pt-list">${d.read.items.map((it) => `<li><span><span class="pt-l">${esc(it.label)}</span><b>${gbp2(it.amount)}</b></span>
        <select name="${esc(it.key)}" aria-label="What is ${esc(it.label)}" class="${field(it.key) !== 'ignore' ? 'set' : ''}">${Object.entries(FIELDS).map(([k, v]) => `<option value="${k}" ${field(it.key) === k ? 'selected' : ''}>${v}</option>`).join('')}</select></li>`).join('')}</ul>
        <div data-teachcheck>${checkLine(readPayslip(d.text, Object.fromEntries(d.read.items.map((it) => [it.key, field(it.key)]))))}</div>
        <ul class="ip-kept"><li><span>Pay date</span><span>${d.date ? fmtDate(d.date) : '<span class="rv-off">not found</span>'}</span></li><li><span>Tax code</span><span>${esc(d.read.code || '—')}</span></li>${d.read.sacrifice ? '<li><span>Pension</span><span>Salary sacrifice</span></li>' : ''}</ul>
        <p class="small">Pay parts (salary, allowances) can each be Gross pay; if there's a total gross line, use that instead and set the parts to Ignore.</p>
        <div class="buttons"><a class="btn" href="#/pay">Not now</a><button type="button" class="primary" data-act="payTeachSave">Save and read them all</button></div></form>`;
  }
  const checkLine = (r) => r.net == null ? '<p class="bill-warn">Choose which line is Net pay, so each payslip can be checked.</p>'
    : r.balanced ? `<p class="od-note ok"><b>Check:</b> gross ${gbp2(r.gross)} − tax ${gbp2(r.tax)} − NI ${gbp2(r.ni)}${r.penEe ? ` − pension ${gbp2(r.penEe)}` : ''}${r.sl ? ` − student loan ${gbp2(r.sl)}` : ''}${r.other ? ` − other ${gbp2(r.other)}` : ''} = net ${gbp2(r.net)} ✓</p>`
    : `<p class="od-note warn"><b>Doesn't add up yet:</b> gross ${gbp2(r.gross)} less deductions ${gbp2(r.tax + r.ni + r.penEe + r.sl + r.other)} is ${gbp2(r.gross - r.tax - r.ni - r.penEe - r.sl - r.other)}, but net pay is ${gbp2(r.net)}. Check for a line counted twice, or a deduction set to Ignore.</p>`;
  actions.payTeachSave = () => {
    const F = document.querySelector('[data-teach]'); if (!F) return;
    const map = { ...P().map };
    for (const s of F.querySelectorAll('select')) map[s.name] = s.value;
    savePay({ map });
    reread();
    location.hash = allDocs().some(needsLook) ? '#/pay/teach' : '#/pay';
    api.render();
  };
  // live check while choosing
  document.addEventListener('change', (e) => {
    const F = e.target.closest?.('[data-teach]'); if (!F) return;
    const d = allDocs().find(needsLook) || allDocs().find((x) => x.kind === 'payslip'); if (!d) return;
    const map = { ...P().map }; for (const s of F.querySelectorAll('select')) map[s.name] = s.value;
    e.target.classList.toggle('set', e.target.value !== 'ignore');
    F.querySelector('[data-teachcheck]').innerHTML = checkLine(readPayslip(d.text, map));
  });

  // ---------- 3. Pay and tax by year
  function yearsView() {
    const Y = byYear(P()); if (!Y.length) return views.pay();
    const sel = Y.find((r) => r.y === +sessionStorage.getItem('payYear')) || Y.find((r) => r.p60) || Y[0];
    const chron = [...Y].reverse(), max = Math.max(...chron.map((r) => r.gross), 1);
    const take = (r) => r.net || r.gross - r.tax - r.ni - r.penEe - r.sl;
    const bars = chron.map((r) => {
      const parts = [['net', Math.max(0, take(r))], ['tax', r.tax], ['ni', r.ni], ['pen', r.penEe]];
      const sum = parts.reduce((t, [, v]) => t + v, 0) || 1;
      return `<button class="py-bar ${r.y === sel.y ? 'sel' : ''}" data-act="payYearPick" data-y="${r.y}" aria-label="${r.label}: ${gbp(r.gross)} gross" style="height:${Math.max(4, r.gross / max * 100).toFixed(0)}%">${parts.reverse().map(([k, v]) => `<span class="${k}" style="height:${(v / sum * 100).toFixed(2)}%"></span>`).join('')}</button>`;
    }).join('');
    const tot = Y.reduce((t, r) => ({ gross: t.gross + r.gross, tax: t.tax + r.tax + r.ni, pen: t.pen + r.penEe + r.penEr }), { gross: 0, tax: 0, pen: 0 });
    const best = [...Y].sort((a, b) => b.gross - a.gross)[0];
    const used = L().settings?.income?.[sel.y];
    const forTax = (sel.p60?.pay ?? (sel.hasTaxable && sel.taxable ? sel.taxable : sel.gross)) + (sel.p11d?.total || 0);
    return `${head('Pay and tax by year')}
      <section class="card"><div class="py-bars" role="group" aria-label="Gross pay each year">${bars}</div>
        <div class="od-axis"><span>${chron[0].label}</span><span>${chron[chron.length - 1].label}</span></div>
        <div class="od-legend"><span><i class="ok"></i>Take-home</span><span><i class="early"></i>Income tax</span><span><i class="late"></i>NI</span><span><i class="up"></i>Pension</span></div></section>
      <h2 class="pad ip-h">${sel.label}</h2>
      <section class="card"><ul class="ip-kept">
        <li><span>Gross pay</span><span>${gbp(sel.gross)}</span></li>${sel.hasTaxable && sel.taxable ? `<li><span>Taxable pay</span><span>${gbp(sel.taxable)}</span></li>` : ''}
        <li><span>Income tax</span><span>${gbp(sel.tax)}</span></li><li><span>National Insurance</span><span>${gbp(sel.ni)}</span></li>
        <li><span>Your pension${sel.slips.some((s) => s.sacrifice) ? ' (salary sacrifice)' : ''}</span><span>${gbp(sel.penEe)}</span></li><li><span>Employer pension</span><span>${gbp(sel.penEr)}</span></li>
        ${sel.sl ? `<li><span>Student loan</span><span>${gbp(sel.sl)}</span></li>` : ''}
        <li class="ip-sum"><span><b>Take-home</b></span><span><b>${gbp(take(sel))}</b></span></li></ul>
        <p class="small">${sel.slips.length} payslip${sel.slips.length === 1 ? '' : 's'}${sel.missing.length ? `; missing ${sel.missing.map((m) => fmtDate(m + '-01').replace(/^\d+ /, '')).join(', ')}` : ''}.</p>
        <p class="small">Tax estimate: ${used != null ? `uses ${gbp(used)} for ${sel.label}.` : `has no earnings for ${sel.label}.`} ${Math.abs((used ?? 0) - forTax) > 100 ? `<button class="link" data-act="payUseTax" data-y="${sel.y}" data-v="${forTax}">Use ${gbp(forTax)}${sel.p11d?.total ? ' (pay plus benefits)' : ''}</button>` : '✓'}</p>
        <details class="tg-more"><summary>Payslips</summary><ul class="ip-kept">${sel.slips.map((s) => `<li><a href="#/pay/slip-${s.id}">${fmtDate(s.date)}</a><span>${gbp2(s.gross)}${s.balanced === false || s.unknown?.length ? ' <i class="chip warn">check</i>' : ''}</span></li>`).join('')}</ul></details></section>
      <h2 class="pad ip-h">All years, ${chron[0].label} to ${chron[chron.length - 1].label}</h2>
      <div class="od-stats"><div><small>Gross pay</small><b>${gbp(tot.gross)}</b></div><div><small>Tax and NI</small><b>${gbp(tot.tax)}</b></div><div><small>Into your pension</small><b>${gbp(tot.pen)}</b></div><div><small>Highest year</small><b>${best.label}</b></div></div>
      <div class="buttons pad"><button data-act="payCSV">Download as a spreadsheet</button></div>`;
  }
  actions.payYearPick = (el) => { sessionStorage.setItem('payYear', el.dataset.y); api.render(); };
  actions.payUseTax = (el) => { api.store.apply({ type: 'setSettings', settings: { income: { ...(L().settings?.income || {}), [el.dataset.y]: +el.dataset.v } } }); api.toast(`Tax estimate for ${tyLabel(+el.dataset.y)} updated`); };
  actions.payCSV = () => {
    const rows = [['Tax year', 'Payslips', 'Gross pay', 'Taxable pay', 'Income tax', 'National Insurance', 'Your pension', 'Employer pension', 'Student loan', 'Take-home', 'P60 pay', 'P60 tax', 'P11D benefits']];
    const d = (p) => (p == null ? '' : (p / 100).toFixed(2));
    for (const r of byYear(P()).reverse()) rows.push([r.label, r.slips.length, d(r.gross), r.hasTaxable ? d(r.taxable) : '', d(r.tax), d(r.ni), d(r.penEe), d(r.penEr), d(r.sl), d(r.net), d(r.p60?.pay), d(r.p60?.tax), d(r.p11d?.total)]);
    const blob = new Blob(['\ufeff' + rows.map((r) => r.join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'Pay by tax year.csv'; a.click();
  };

  // one payslip
  function slipView(id) {
    const s = P().slips.find((x) => x.id === id); if (!s) return views.pay();
    return `${head(`Payslip, ${fmtDate(s.date)}`, '#/pay/years', 'Pay and tax')}
      <section class="card"><ul class="ip-kept">${['gross', 'taxable', 'tax', 'ni', 'penEe', 'penEr', 'sl', 'other', 'net'].filter((k) => s[k]).map((k) => `<li><span>${FIELDS[k]}</span><span>${gbp2(s[k])}</span></li>`).join('')}
        <li><span>Tax code</span><span>${esc(s.code || '—')}</span></li></ul>
        ${s.balanced === false ? '<p class="bill-warn">Its lines don\'t add up to the net pay. It may have a line set wrongly.</p>' : ''}
        ${s.unknown?.length ? `<p class="small">Lines not counted: ${s.unknown.map(esc).join(', ')}.</p>` : ''}
        <div class="buttons">${s.file ? '<button data-act="payOpen" data-id="' + s.id + '">Open the PDF</button>' : ''}<button class="danger" data-act="payDelSlip" data-id="${s.id}">Delete</button></div></section>`;
  }
  actions.payOpen = (el) => { const s = [...P().slips, ...P().p60s, ...P().p11ds].find((x) => x.id === el.dataset.id); if (s?.file) api.viewAttachment(s.file); };
  actions.payDelSlip = async (el) => {
    const S = P(), s = S.slips.find((x) => x.id === el.dataset.id); if (!s) return;
    if (!confirm(`Delete the payslip for ${fmtDate(s.date)}? Its PDF is deleted from OneDrive too (it stays in the OneDrive recycle bin for a while).`)) return;
    if (s.file?.path) { try { await api.store.storage.remove(s.file.path); } catch { /* already gone */ } }
    savePay({ slips: S.slips.filter((x) => x.id !== s.id) }); location.hash = '#/pay/years';
  };

  // ---------- 4. Check P60s
  function p60View() {
    const Y = byYear(P()).filter((r) => r.p60);
    if (!Y.length) return `${head('Check P60s')}<section class="card"><p class="small">No P60s yet. Add them with your payslips on Pay records.</p></section>`;
    const checks = Y.map((r) => ({ r, c: p60Check(r) }));
    const sel = checks.find((x) => x.r.y === +sessionStorage.getItem('payP60')) || checks.find((x) => !x.c.ok) || checks[0];
    return `${head('Check P60s')}
      <p class="pad small ip-intro">Each P60 against the payslips for that year. <b>${checks.filter((x) => x.c.ok).length} of ${checks.length} match.</b></p>
      <section class="card od-worst">${checks.map(({ r, c }) => `<button data-act="payP60Pick" data-y="${r.y}" aria-pressed="${r.y === sel.r.y}"><span><b>${r.label}</b></span><span class="${c.ok ? 'pos' : 'bad'}">${c.ok ? '✓ Matches' : r.missing.length ? 'Payslip missing' : 'Differs'}</span></button>`).join('')}</section>
      <h2 class="pad ip-h">${sel.r.label}</h2>
      <section class="card"><div class="table-wrap"><table class="ip-table rv-table"><thead><tr><th></th><th>P60</th><th>Payslips</th></tr></thead><tbody>
        ${sel.c.rows.map((x) => `<tr><th>${x.what}</th><td>${gbp2(x.p60)}</td><td class="${x.ok ? '' : 'rv-off'}">${gbp2(x.slips)}</td></tr>`).join('')}
        <tr><th>Tax code</th><td>${esc(sel.c.code.p60 || '—')}</td><td class="${sel.c.code.ok ? '' : 'rv-off'}">${esc(sel.c.code.slip || '—')}</td></tr></tbody></table></div>
        <p class="od-note ${sel.c.ok ? 'ok' : 'warn'}">${sel.c.note}</p>
        ${sel.r.p60.file ? `<button data-act="payOpen" data-id="${sel.r.p60.id}">Open the P60</button>` : ''}</section>
      <p class="foot pad">Pay is compared with taxable pay on your payslips where it's shown (after salary sacrifice), otherwise gross pay. Differences under £1 are ignored.</p>`;
  }
  actions.payP60Pick = (el) => { sessionStorage.setItem('payP60', el.dataset.y); api.render(); };

  // ---------- 5. Pension allowance
  function allowanceView() {
    const A = allowance(P(), todayISO());
    return `${head('Pension allowance')}
      <section class="card od-safe"><small>You could still pay in this tax year, ${A.now.label}</small><b>${gbp(A.total)}</b>
        <small>${gbp(A.now.unused)} left of this year's ${gbp(A.now.allowance)}${A.carry ? `, plus ${gbp(A.carry)} unused from the last three years` : ''}. Tax relief on what you pay is limited to your earnings this year.</small></section>
      <h2 class="pad ip-h">Paid in, and what's unused</h2>
      <section class="card"><div class="table-wrap"><table class="ip-table rv-table"><thead><tr><th>Year</th><th>Allowance</th><th>Paid in</th><th>Unused</th></tr></thead><tbody>
        ${A.years.map((r) => `<tr><th>${r.label}</th><td>${gbp(r.allowance)}</td><td>${r.known ? gbp(r.used) + (r.none ? ' <small>no payslips yet</small>' : '') : '<small>no payslips</small>'}</td><td><b>${r.known ? gbp(r.unused) : '—'}</b></td></tr>`).join('')}</tbody></table></div>
        <p class="small">Paid in = your contributions (including salary sacrifice) and your employer's, from your payslips${Object.keys(P().dbInput).length ? ', plus your final salary pension\'s growth you entered' : ''}.${A.unknownYears.length ? ` No payslips for ${A.unknownYears.join(', ')}, so nothing is carried forward from ${A.unknownYears.length === 1 ? 'it' : 'them'}.` : ''}</p></section>
      <section class="card"><b>Your final salary pension counts too</b>
        <p class="small">Its growth each year uses allowance (about 16 times the rise in your yearly pension). Enter the "pension input amount" from each year's pension savings statement:</p>
        <div class="ip-fields">${A.years.map((r) => `<label class="ip-field"><span>${r.label} £</span><input inputmode="decimal" data-on="change" data-act="payDb" data-y="${r.y}" value="${r.db ? Math.round(r.db / 100) : ''}" placeholder="0"></label>`).join('')}</div></section>
      <p class="od-note warn pad-x"><b>Before you retire:</b> once you take taxable money from a pot, you can only pay £10,000 a year into money purchase pensions, with no carry forward. ${A.lapsing?.known && A.lapsing.unused ? `Unused allowance from ${A.lapsing.label} (${gbp(A.lapsing.unused)}) can't be carried forward after 5 April ${A.now.y + 1}.` : ''}</p>
      <p class="foot pad">Carry forward needs you to have been in a pension scheme in each of those years. A lower allowance applies on income over £260,000. A guide, not advice.</p>`;
  }
  actions.payDb = (el) => { const v = parseMoney(el.value); const db = { ...P().dbInput }; if (v == null) delete db[el.dataset.y]; else db[el.dataset.y] = Math.max(0, v); savePay({ dbInput: db }); };

  // ---------- 6. Benefits (P11D)
  function benefitsView() {
    const Y = byYear(P()).filter((r) => r.p11d).reverse();
    if (!Y.length) return `${head('Benefits (P11D)')}<section class="card"><p class="small">No P11Ds yet. Add them with your payslips on Pay records.</p></section>`;
    const keys = Object.keys(BENEFIT_NAMES).filter((k) => Y.some((r) => r.p11d.items[k] != null));
    const last = Y[Y.length - 1], pay = last.p60?.pay ?? last.gross;
    const t0 = estimateTax(last.y, { other: pay, scot: !!L().settings?.scottish }), t1 = estimateTax(last.y, { other: pay + last.p11d.total, scot: !!L().settings?.scottish });
    const code = last.slips[last.slips.length - 1]?.code, allow = codeAllowance(code);
    const inCode = allow != null && allow <= 1257000 - last.p11d.total + 1000;
    return `${head('Benefits (P11D)')}
      <p class="pad small ip-intro">Taxable benefits from each P11D. Most are taxed through your tax code; your tax estimate can include them.</p>
      <section class="card"><div class="table-wrap"><table class="ip-table rv-table"><thead><tr><th></th>${Y.map((r) => `<th>${r.label.slice(2)}</th>`).join('')}</tr></thead><tbody>
        ${keys.map((k) => `<tr><th>${BENEFIT_NAMES[k]}</th>${Y.map((r) => `<td>${r.p11d.items[k] != null ? gbp(r.p11d.items[k]) : '—'}</td>`).join('')}</tr>`).join('')}
        <tr><th><b>Total</b></th>${Y.map((r) => `<td><b>${gbp(r.p11d.total)}</b></td>`).join('')}</tr></tbody></table></div></section>
      <h2 class="pad ip-h">${last.label}</h2>
      <section class="card"><ul class="ip-kept"><li><span>Benefits on the P11D</span><span>${gbp(last.p11d.total)}</span></li>
        <li><span>Tax on them, about</span><span>${gbp(Math.round(t1.other.tax - t0.other.tax))}</span></li>
        ${code ? `<li><span>Your last tax code that year</span><span class="${inCode ? 'pos' : ''}">${esc(code)}${inCode ? ' ✓ takes them off' : ''}</span></li>` : ''}</ul>
        ${code && !inCode ? '<p class="small">Your tax code doesn\'t seem to take the benefits off, so tax on them may be due through Self Assessment or next year\'s code.</p>' : ''}
        ${last.p11d.file ? `<button data-act="payOpen" data-id="${last.p11d.id}">Open the P11D</button>` : ''}</section>
      <p class="od-note warn pad-x"><b>When you leave:</b> benefits stop with your job, but your tax code may still take them off for a while. Check the code on your first pension payslip, and tell HMRC if it still includes them.</p>`;
  }
}
