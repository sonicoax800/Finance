// More › Pay records: payslips, P45s, P60s and P11Ds kept as PDFs. One big PDF of payslips is split into a
// PDF for each pay date, saved in your OneDrive app folder (Attachments/pay), and listed by tax year
// to open. Read on this device; nothing is analysed.
import { fmtDate, uid } from './ledger.js';
import { groupPages, fileNameFor, payDocs, byTaxYear, KINDS, FOLDERS, DATED, tyLabel, taxYearOfDate } from './payslip.js';
import { todayISO } from './ledger.js';

export function installPay(api) {
  const { esc, actions, views } = api;
  const L = () => api.L;
  let imp = null; // { files:[{name, blob, docs, error}], busy, label, pct }
  const head = (title) => `<header><a href="#/more" class="back">‹ More</a><a class="link" href="#/help/pay">Help</a></header><h1 class="pad">${title}</h1>`;
  const allDocs = () => (imp?.files || []).flatMap((f) => f.docs.map((d) => ({ ...d, file: f })));

  // a picture (a photo or a screenshot of a P45, say) is read with the text reader and saved as a one-page PDF
  const isImage = (f) => /^image\//.test(f.type || '') || /\.(png|jpe?g|heic|heif|webp|gif|bmp|tiff?)$/i.test(f.name || '');
  async function imageToPdf(lib, blob) {
    let bytes, kind;
    if (/png/i.test(blob.type) || /\.png$/i.test(blob.name || '')) { bytes = new Uint8Array(await blob.arrayBuffer()); kind = 'png'; }
    else if (/jpe?g/i.test(blob.type) || /\.jpe?g$/i.test(blob.name || '')) { bytes = new Uint8Array(await blob.arrayBuffer()); kind = 'jpg'; }
    else {
      // anything else the browser can show (HEIC on an iPhone, WebP), drawn and kept as a JPEG
      const bmp = await createImageBitmap(blob);
      const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
      c.getContext('2d').drawImage(bmp, 0, 0);
      bytes = new Uint8Array(await (await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92))).arrayBuffer()); kind = 'jpg';
    }
    const out = await lib.PDFDocument.create();
    const img = kind === 'png' ? await out.embedPng(bytes) : await out.embedJpg(bytes);
    // on an A4 page, turned to suit the picture, with a small margin
    const wide = img.width > img.height, W = wide ? 842 : 595, H = wide ? 595 : 842, m = 24;
    const k = Math.min((W - 2 * m) / img.width, (H - 2 * m) / img.height);
    const page = out.addPage([W, H]);
    page.drawImage(img, { x: (W - img.width * k) / 2, y: (H - img.height * k) / 2, width: img.width * k, height: img.height * k });
    return out;
  }
  async function readFiles(files) {
    imp = { files: [], busy: true, label: 'Reading…', pct: 0 }; api.render();
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      imp.label = `Reading ${f.name}…`; imp.pct = i / files.length; api.render();
      const image = isImage(f);
      if (image) imp.label = `Reading the text in ${f.name}… this can take a few seconds`;
      api.render();
      try { imp.files.push({ name: f.name, blob: f, image, docs: groupPages(image ? [await api.readText(f)] : await api.pdfPages(f)) }); }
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
      let src = sources.get(d.file);
      if (!src) {
        try { src = d.file.image ? await imageToPdf(lib, d.file.blob) : await lib.PDFDocument.load(new Uint8Array(await d.file.blob.arrayBuffer()), { ignoreEncryption: true }); }
        catch (e) { alert(`Couldn't turn ${d.file.name} into a PDF: ${e.message || e}`); break; }
        sources.set(d.file, src);
      }
      const out = await lib.PDFDocument.create();
      for (const p of await out.copyPages(src, d.pages)) out.addPage(p);
      const bytes = await out.save();
      const path = `Attachments/pay/${FOLDERS[d.kind]}/${name}`;
      try { await api.store.storage.upload(path, new Blob([bytes], { type: 'application/pdf' })); }
      catch (e) { alert(`Couldn't save ${name} to OneDrive: ${e.message || e}`); break; }
      const file = { name, path, type: 'application/pdf', size: bytes.length };
      const i = saved.findIndex((x) => x.file?.path === path);
      const rec = { id: i >= 0 ? saved[i].id : uid('pd'), kind: d.kind, date: d.date || null, ty: d.ty ?? null, file };
      if (i >= 0) saved[i] = rec; else saved.push(rec);
      done++;
    }
    if (done) api.store.apply({ type: 'setSettings', settings: { pay: { ...(L().settings?.pay || {}), docs: saved } } });
    // open the tax year of what was just saved
    const d0 = docs.find((d) => d.date || d.ty != null);
    if (d0) sessionStorage.setItem('payOpen', tyLabel(d0.date ? taxYearOfDate(d0.date) : d0.ty));
    imp = null;
    api.toast(`Saved ${done} PDF${done === 1 ? '' : 's'}`);
    api.render();
  }

  // type and date (payslips) or tax year (P60s, P11Ds), to set or correct
  const yearOpts = (sel) => { const cur = taxYearOfDate(todayISO()); return Array.from({ length: 30 }, (_, k) => cur - k).map((y) => `<option value="${y}" ${y === sel ? 'selected' : ''}>${tyLabel(y)}</option>`).join(''); };
  const kindOpts = (sel) => Object.entries(KINDS).map(([k, v]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${v === 'Document' ? 'Other document' : v}</option>`).join('');
  const whenField = (d, i) => (!DATED.has(d.kind)
    ? `<select data-on="change" data-act="payFixYear" data-i="${i}" aria-label="Tax year"><option value="">Tax year…</option>${yearOpts(d.ty)}</select>`
    : `<input type="date" data-on="change" data-act="payFixDate" data-i="${i}" value="${d.date || ''}" aria-label="Date">`);
  function checkList(docs) {
    const list = docs.map((d, i) => ({ d, i })).filter(({ d }) => !d.date || d.kind === 'other' || d.fixing);
    if (!list.length) return '';
    return `<p class="small"><b>Check ${list.length === 1 ? 'this one' : `these ${list.length}`}:</b> no date was found${list.some(({ d }) => d.kind === 'other') ? ', or it wasn\'t recognised' : ''}. Choose what ${list.length === 1 ? 'it is' : 'each is'} and its date or tax year.</p>
      <ul class="py-fix">${list.map(({ d, i }) => `<li><span class="small">${esc(d.file.name)}, page${d.pages.length > 1 ? 's' : ''} ${d.pages[0] + 1}${d.pages.length > 1 ? `–${d.pages[d.pages.length - 1] + 1}` : ''}</span>
        <span class="py-fixrow"><select data-on="change" data-act="payFixKind" data-i="${i}" aria-label="What it is">${kindOpts(d.kind)}</select>${whenField(d, i)}</span></li>`).join('')}</ul>`;
  }
  const docAt = (i) => { let k = 0; for (const f of imp?.files || []) for (const d of f.docs) { if (k === +i) return d; k++; } return null; };
  actions.payFixKind = (el) => { const d = docAt(el.dataset.i); if (!d) return; d.fixing = true; d.kind = el.value; if (!DATED.has(d.kind)) { if (d.ty == null && d.date) d.ty = taxYearOfDate(d.date); d.date = d.ty != null ? `${d.ty + 1}-04-05` : null; } api.render(); };
  actions.payFixYear = (el) => { const d = docAt(el.dataset.i); if (!d) return; d.fixing = true; d.ty = el.value ? +el.value : null; d.date = d.ty != null ? `${d.ty + 1}-04-05` : null; api.render(); };
  actions.payFixDate = (el) => { const d = docAt(el.dataset.i); if (!d) return; d.fixing = true; d.date = el.value || null; };

  views.pay = () => {
    let importCard = '';
    if (imp?.busy) importCard = `<section class="card od-busy" aria-live="polite"><span class="od-spin" aria-hidden="true"></span><span>${esc(imp.label)}${imp.pct ? ` ${Math.round(imp.pct * 100)}%` : ''}</span></section>`;
    else if (imp) {
      const docs = allDocs(), n = { payslip: 0, p45: 0, p60: 0, p11d: 0, other: 0 }; for (const d of docs) n[d.kind]++;
      importCard = `<section class="card"><b>Found in ${imp.files.length === 1 ? esc(imp.files[0].name) : `${imp.files.length} files`}</b>
        <ul class="ip-kept"><li><span>Payslips</span><span>${n.payslip}</span></li>${n.p45 ? `<li><span>P45s</span><span>${n.p45}</span></li>` : ''}${n.p60 ? `<li><span>P60s</span><span>${n.p60}</span></li>` : ''}${n.p11d ? `<li><span>P11Ds</span><span>${n.p11d}</span></li>` : ''}${n.other ? `<li><span>Not recognised</span><span>${n.other}</span></li>` : ''}</ul>
        ${imp.files.filter((f) => f.error).map((f) => `<p class="bill-warn">Couldn't read ${esc(f.name)}: ${esc(f.error)}</p>`).join('')}
        ${checkList(docs)}
        <div class="buttons"><button data-act="payCancel">Cancel</button><button class="primary" data-act="paySave" ${docs.length ? '' : 'disabled'}>Save ${docs.length} PDF${docs.length === 1 ? '' : 's'}</button></div>
        <p class="foot">Each is saved as its own PDF, named by its pay date, leaving date or tax year, in OneDrive › Apps › Finance › Attachments › pay. One already saved with the same name is replaced.</p></section>`;
    }
    const Y = byTaxYear(payDocs(L()));
    const open = sessionStorage.getItem('payOpen');
    return `${head('Pay records')}
      <p class="pad small ip-intro">Your payslips, P45s, P60s and P11Ds as PDFs, kept in your OneDrive app folder.</p>
      <section class="card"><b>Add PDFs or pictures</b><p class="small">Choose one or more. A PDF with many payslips is split into one for each pay date. A picture, such as a photo or screenshot of a P45, is read and saved as a PDF.</p>
        <label class="btn primary wide pi-pick">Choose PDFs or pictures<input type="file" accept="application/pdf,image/*,.pdf,.png,.jpg,.jpeg,.heic,.heif" multiple data-on="change" data-act="payFiles" hidden></label></section>
      ${importCard}
      ${Y.length ? Y.map((r, i) => `<details class="card py-year" data-fold="${r.label}" ${open === r.label || (!open && i === 0) ? 'open' : ''}><summary><b>${r.label}</b><small>${r.docs.length} PDF${r.docs.length === 1 ? '' : 's'}</small></summary>
          <ul class="py-docs">${r.docs.map((d) => `<li><button class="link" data-act="payOpen" data-id="${d.id}">${KINDS[d.kind]}${DATED.has(d.kind) ? (d.date ? `, ${d.kind === 'p45' ? 'left ' : ''}${fmtDate(d.date)}` : ', undated') : d.ty == null ? ', no tax year' : ''}</button><span><button class="link small" data-act="payEdit" data-id="${d.id}" aria-label="Change ${esc(d.file?.name || '')}">Change</button><button class="sp-del" data-act="payDel" data-id="${d.id}" aria-label="Delete ${esc(d.file?.name || '')}">×</button></span></li>`).join('')}</ul></details>`).join('')
        : !imp ? api.emptyState('No PDFs yet. Choose your payslips, P45s, P60s and P11Ds above, as PDFs or pictures; they can all go in together.') : ''}`;
  };
  actions.payFiles = (el) => { const fs = [...(el.files || [])]; el.value = ''; if (fs.length) readFiles(fs); };
  actions.payCancel = () => { imp = null; api.render(); };
  actions.paySave = () => saveAll();
  actions.payOpen = (el) => { const d = payDocs(L()).find((x) => x.id === el.dataset.id); if (d?.file) api.viewAttachment(d.file); };
  // change a saved one's type or date: the PDF is renamed and moved to the right folder in OneDrive
  actions.payEdit = (el) => {
    const d = payDocs(L()).find((x) => x.id === el.dataset.id); if (!d) return;
    const wrap = api.modal('Change this PDF', `<form class="form"><p class="small">${esc(d.file?.name || '')}</p>
      <label><span>What it is</span><select name="kind">${kindOpts(d.kind)}</select></label>
      <label class="py-date"><span class="py-dl">${d.kind === 'p45' ? 'Leaving date' : 'Pay date'}</span><input type="date" name="date" value="${DATED.has(d.kind) ? d.date || '' : ''}"></label>
      <label class="py-ty"><span>Tax year</span><select name="ty"><option value="">Choose…</option>${yearOpts(d.ty ?? (d.date ? taxYearOfDate(d.date) : null))}</select></label>
      <div class="buttons"><button class="primary">Save</button></div></form>`);
    const form = api.$('form', wrap);
    const sync = () => { const y = !DATED.has(form.kind.value); api.$('.py-date', form).style.display = y ? 'none' : ''; api.$('.py-ty', form).style.display = y ? '' : 'none'; api.$('.py-dl', form).textContent = form.kind.value === 'p45' ? 'Leaving date' : form.kind.value === 'payslip' ? 'Pay date' : 'Date'; };
    form.kind.addEventListener('change', sync); sync();
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const kind = form.kind.value, yr = !DATED.has(kind);
      const ty = yr ? (form.ty.value ? +form.ty.value : null) : null;
      const date = yr ? (ty != null ? `${ty + 1}-04-05` : null) : form.date.value || null;
      const name = fileNameFor({ kind, date, ty }), path = `Attachments/pay/${FOLDERS[kind]}/${name}`;
      try { if (d.file?.path && d.file.path !== path) await api.store.storage.move(d.file.path, `Attachments/pay/${FOLDERS[kind]}`, name); }
      catch (err) { alert(`Couldn't rename it in OneDrive: ${err.message || err}`); return; }
      const p = L().settings?.pay || {};
      const rec = { id: d.id, kind, date, ty, file: { ...d.file, name, path } };
      const others = (p.docs || []).filter((x) => x.id !== d.id && x.file?.path !== path);
      api.store.apply({ type: 'setSettings', settings: { pay: { ...p, docs: [...others, rec], slips: (p.slips || []).filter((x) => x.id !== d.id), p60s: (p.p60s || []).filter((x) => x.id !== d.id), p11ds: (p.p11ds || []).filter((x) => x.id !== d.id) } } });
      api.closeModal(); api.toast(`Saved as ${name}`);
    });
  };
  actions.payDel = async (el) => {
    const d = payDocs(L()).find((x) => x.id === el.dataset.id); if (!d) return;
    if (!confirm(`Delete ${d.file?.name || 'this PDF'}? It's deleted from OneDrive too (it stays in the OneDrive recycle bin for a while).`)) return;
    if (d.file?.path) { try { await api.store.storage.remove(d.file.path); } catch { /* already gone */ } }
    const p = L().settings?.pay || {}, keep = (x) => x.id !== d.id;
    api.store.apply({ type: 'setSettings', settings: { pay: { ...p, docs: (p.docs || []).filter(keep), slips: (p.slips || []).filter(keep), p60s: (p.p60s || []).filter(keep), p11ds: (p.p11ds || []).filter(keep) } } });
  };
  document.addEventListener('toggle', (e) => { const el = e.target; if (el.classList?.contains('py-year') && el.open) sessionStorage.setItem('payOpen', el.dataset.fold); }, true);
}
