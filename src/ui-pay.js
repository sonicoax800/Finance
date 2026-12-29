// More › Pay records: payslips, P60s and P11Ds kept as PDFs. One big PDF of payslips is split into a
// PDF for each pay date, saved in your OneDrive app folder (Attachments/pay), and listed by tax year
// to open. Read on this device; nothing is analysed.
import { fmtDate, uid } from './ledger.js';
import { groupPages, fileNameFor, payDocs, byTaxYear, KINDS } from './payslip.js';

export function installPay(api) {
  const { esc, actions, views } = api;
  const L = () => api.L;
  let imp = null; // { files:[{name, blob, docs, error}], busy, label, pct }
  const head = (title) => `<header><a href="#/more" class="back">‹ More</a><a class="link" href="#/help/pay">Help</a></header><h1 class="pad">${title}</h1>`;
  const allDocs = () => (imp?.files || []).flatMap((f) => f.docs.map((d) => ({ ...d, file: f })));

  async function readFiles(files) {
    imp = { files: [], busy: true, label: 'Reading…', pct: 0 }; api.render();
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      imp.label = `Reading ${f.name}…`; imp.pct = i / files.length; api.render();
      try { imp.files.push({ name: f.name, blob: f, docs: groupPages(await api.pdfPages(f)) }); }
      catch (e) { imp.files.push({ name: f.name, blob: f, docs: [], error: e.message || String(e) }); }
    }
    imp.busy = false; api.render();
  }

  // split each document into its own PDF, save it to OneDrive, and list it
  async function saveAll() {
    const docs = allDocs();
    imp.busy = true; imp.label = 'Getting ready…'; imp.pct = 0; api.render();
    const lib = await import(/* @vite-ignore */ new URL('vendor/pdf-lib/pdf-lib.esm.min.js', location.href).href);
    const sources = new Map(), names = new Set();
    const saved = [...(L().settings?.pay?.docs || [])];
    let done = 0;
    for (const d of docs) {
      let name = fileNameFor(d);
      for (let n = 2; names.has(name); n++) name = fileNameFor(d).replace(/\.pdf$/, ` (${n}).pdf`); // two with the same date
      names.add(name);
      imp.label = `Saving ${name} (${done + 1} of ${docs.length})`; imp.pct = done / docs.length; api.render();
      let src = sources.get(d.file); if (!src) { src = await lib.PDFDocument.load(new Uint8Array(await d.file.blob.arrayBuffer()), { ignoreEncryption: true }); sources.set(d.file, src); }
      const out = await lib.PDFDocument.create();
      for (const p of await out.copyPages(src, d.pages)) out.addPage(p);
      const bytes = await out.save();
      const path = `Attachments/pay/${d.kind === 'payslip' ? 'Payslips' : d.kind === 'p60' ? 'P60s' : 'P11Ds'}/${name}`;
      try { await api.store.storage.upload(path, new Blob([bytes], { type: 'application/pdf' })); }
      catch (e) { alert(`Couldn't save ${name} to OneDrive: ${e.message || e}`); break; }
      const file = { name, path, type: 'application/pdf', size: bytes.length };
      const i = saved.findIndex((x) => x.file?.path === path);
      const rec = { id: i >= 0 ? saved[i].id : uid('pd'), kind: d.kind, date: d.date || null, ty: d.ty ?? null, file };
      if (i >= 0) saved[i] = rec; else saved.push(rec);
      done++;
    }
    if (done) api.store.apply({ type: 'setSettings', settings: { pay: { ...(L().settings?.pay || {}), docs: saved } } });
    imp = null;
    api.toast(`Saved ${done} PDF${done === 1 ? '' : 's'}`);
    api.render();
  }

  views.pay = () => {
    let importCard = '';
    if (imp?.busy) importCard = `<section class="card od-busy" aria-live="polite"><span class="od-spin" aria-hidden="true"></span><span>${esc(imp.label)}${imp.pct ? ` ${Math.round(imp.pct * 100)}%` : ''}</span></section>`;
    else if (imp) {
      const docs = allDocs(), n = { payslip: 0, p60: 0, p11d: 0 }; for (const d of docs) n[d.kind]++;
      const undated = docs.filter((d) => !d.date).length;
      importCard = `<section class="card"><b>Found in ${imp.files.length === 1 ? esc(imp.files[0].name) : `${imp.files.length} files`}</b>
        <ul class="ip-kept"><li><span>Payslips</span><span>${n.payslip}</span></li>${n.p60 ? `<li><span>P60s</span><span>${n.p60}</span></li>` : ''}${n.p11d ? `<li><span>P11Ds</span><span>${n.p11d}</span></li>` : ''}</ul>
        ${imp.files.filter((f) => f.error).map((f) => `<p class="bill-warn">Couldn't read ${esc(f.name)}: ${esc(f.error)}</p>`).join('')}
        ${undated ? `<p class="small">${undated} with no date found: ${undated === 1 ? 'it' : 'they'}'ll be saved as "undated".</p>` : ''}
        <div class="buttons"><button data-act="payCancel">Cancel</button><button class="primary" data-act="paySave" ${docs.length ? '' : 'disabled'}>Save ${docs.length} PDF${docs.length === 1 ? '' : 's'}</button></div>
        <p class="foot">Each is saved as its own PDF, named by its pay date or tax year, in OneDrive › Apps › Finance › Attachments › pay. One already saved with the same name is replaced.</p></section>`;
    }
    const Y = byTaxYear(payDocs(L()));
    const open = sessionStorage.getItem('payOpen');
    return `${head('Pay records')}
      <p class="pad small ip-intro">Your payslips, P60s and P11Ds as PDFs, kept in your OneDrive app folder.</p>
      <section class="card"><b>Add PDFs</b><p class="small">Choose one or more. A PDF with many payslips is split into one for each pay date.</p>
        <label class="btn primary wide pi-pick">Choose PDFs<input type="file" accept="application/pdf" multiple data-on="change" data-act="payFiles" hidden></label></section>
      ${importCard}
      ${Y.length ? Y.map((r, i) => `<details class="card py-year" data-fold="${r.label}" ${open === r.label || (!open && i === 0) ? 'open' : ''}><summary><b>${r.label}</b><small>${r.docs.length} PDF${r.docs.length === 1 ? '' : 's'}</small></summary>
          <ul class="py-docs">${r.docs.map((d) => `<li><button class="link" data-act="payOpen" data-id="${d.id}">${KINDS[d.kind]}${d.kind === 'payslip' ? (d.date ? `, ${fmtDate(d.date)}` : ', undated') : ''}</button><button class="sp-del" data-act="payDel" data-id="${d.id}" aria-label="Delete ${esc(d.file?.name || '')}">×</button></li>`).join('')}</ul></details>`).join('')
        : !imp ? api.emptyState('No PDFs yet. Choose your payslips, P60s and P11Ds above; they can all go in together.') : ''}`;
  };
  actions.payFiles = (el) => { const fs = [...(el.files || [])]; el.value = ''; if (fs.length) readFiles(fs); };
  actions.payCancel = () => { imp = null; api.render(); };
  actions.paySave = () => saveAll();
  actions.payOpen = (el) => { const d = payDocs(L()).find((x) => x.id === el.dataset.id); if (d?.file) api.viewAttachment(d.file); };
  actions.payDel = async (el) => {
    const d = payDocs(L()).find((x) => x.id === el.dataset.id); if (!d) return;
    if (!confirm(`Delete ${d.file?.name || 'this PDF'}? It's deleted from OneDrive too (it stays in the OneDrive recycle bin for a while).`)) return;
    if (d.file?.path) { try { await api.store.storage.remove(d.file.path); } catch { /* already gone */ } }
    const p = L().settings?.pay || {}, keep = (x) => x.id !== d.id;
    api.store.apply({ type: 'setSettings', settings: { pay: { ...p, docs: (p.docs || []).filter(keep), slips: (p.slips || []).filter(keep), p60s: (p.p60s || []).filter(keep), p11ds: (p.p11ds || []).filter(keep) } } });
  };
  document.addEventListener('toggle', (e) => { const el = e.target; if (el.classList?.contains('py-year') && el.open) sessionStorage.setItem('payOpen', el.dataset.fold); }, true);
}
