// Activity log (who changed what, from which device), closing a tax year, and the file check.
import { fmtDate, todayISO, taxYearOf, taxYearLabel, taxYearRange, memo } from './ledger.js';
import { checkFile, repairOps } from './filecheck.js';

const guessDevice = () => {
  const ua = navigator.userAgent || '';
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad';
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/Android/.test(ua)) return 'Android';
  if (/Windows/.test(ua)) return 'Windows PC';
  if (/Macintosh/.test(ua)) return 'Mac';
  return 'Browser';
};

export function installRecords(api) {
  const { esc, actions, views } = api;
  const L = () => api.L;
  const deviceName = () => { try { return localStorage.getItem('mfs-device') || guessDevice(); } catch { return guessDevice(); } };
  api.store.device = deviceName();

  // ---------------- closing a tax year
  const lockedTo = () => L().settings?.lockedTo || null;
  const touched = (op) => {
    const l = L();
    let map = null; const byId = (id) => (map ||= new Map(l.transactions.map((t) => [t.id, t]))).get(id);
    switch (op.type) {
      case 'upsertTxn': return [[op.txn?.date, byId(op.txn?.id)?.date].filter(Boolean).sort()[0]];
      case 'deleteTxn': return [byId(op.id)?.date];
      case 'bulkDelete': return (op.ids || []).map((id) => byId(id)?.date);
      case 'bulkPatch': return (op.patches || []).map((p) => [byId(p.id)?.date, p.date].filter(Boolean).sort()[0]);
      case 'deleteAccount': return l.transactions.filter((t) => t.account === op.id || t.to === op.id).map((t) => t.date);
      case 'importBatch': return (op.transactions || op.txns || []).map((t) => t.date);
      default: return [];
    }
  };
  api.store.guard = (ops) => {
    const lock = lockedTo();
    if (!lock) return true;
    if (ops.some((o) => o.type === 'replaceAll' || o.type === 'wipe')) return true;
    const dates = ops.flatMap(touched).filter((d) => d && d <= lock);
    if (!dates.length) return true;
    const y = taxYearOf(dates.sort()[0]);
    return window.confirm(`This changes ${dates.length === 1 ? 'a transaction' : `${dates.length} transactions`} in ${taxYearLabel(y)}, a tax year you've closed (up to ${fmtDate(lock)}). Change it anyway?`);
  };
  api.settingsSections.push(() => {
    const l = L(), today = todayISO(), lock = lockedTo();
    const lastClosable = taxYearOf(today) - 1;
    const years = [];
    for (let y = lastClosable; y >= lastClosable - 5; y--) years.push(y);
    return `<section class="card"><h2>Closed tax years</h2>
      <p class="small">Close a tax year once your return is filed, so its figures can't change by accident. You'll be asked before anything dated in a closed year is added, changed or deleted.</p>
      ${lock ? `<p>Closed up to <b>${fmtDate(lock)}</b> (end of ${taxYearLabel(taxYearOf(lock))}).</p>` : '<p class="small">No tax years closed.</p>'}
      <div class="btn-row"><select data-on="change" data-act="closeYear"><option value="">${lock ? 'Change…' : 'Close up to…'}</option>${years.map((y) => `<option value="${y}">${taxYearLabel(y)}</option>`).join('')}</select>${lock ? '<button data-act="reopenYears">Reopen all</button>' : ''}</div></section>`;
  });
  actions.closeYear = (el) => {
    if (!el.value) return;
    const y = +el.value, end = taxYearRange(y)[1];
    if (!window.confirm(`Close every tax year up to ${taxYearLabel(y)} (ending ${fmtDate(end)})?`)) { api.render(); return; }
    api.store.apply({ type: 'setSettings', settings: { lockedTo: end } });
    api.toast(`Closed up to ${taxYearLabel(y)}`);
  };
  actions.reopenYears = () => api.store.apply({ type: 'setSettings', settings: { lockedTo: null } });

  // ---------------- device name
  api.settingsSections.push(() => `<section class="card"><h2>This device</h2>
    <p class="small">Shown in the activity log next to changes made here.</p>
    <label class="rate-in wide-in"><input data-on="change" data-act="setDevice" value="${esc(deviceName())}" maxlength="40"></label>
    <a class="btn wide-btn" href="#/activity">Activity log</a></section>`);
  actions.setDevice = (el) => { const v = el.value.trim().slice(0, 40); try { if (v) localStorage.setItem('mfs-device', v); else localStorage.removeItem('mfs-device'); } catch { /* */ } api.store.device = deviceName(); api.toast('Saved'); };

  // ---------------- activity log
  views.activity = (arg) => {
    const l = L(), list = [...(l.audit || [])].reverse();
    const devices = [...new Set(list.map((e) => e.device))];
    const dev = arg && devices.includes(decodeURIComponent(arg)) ? decodeURIComponent(arg) : null;
    const shown = (dev ? list.filter((e) => e.device === dev) : list).slice(0, 300);
    const day = (iso) => fmtDate(iso.slice(0, 10));
    let last = '';
    const rows = shown.map((e) => {
      const d = day(e.at); const head = d !== last ? `<li class="act-day">${d}</li>` : ''; last = d;
      return `${head}<li class="act"><span class="act-t">${new Date(e.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span><span class="act-w">${esc(e.what || 'changes')}<small>${esc(e.device)}</small></span></li>`;
    }).join('');
    return `<header><a href="#/more" class="back">‹ More</a><a class="link" href="#/help/records">Help</a></header>
      <h1 class="pad">Activity</h1>
      <p class="pad"><a class="btn wide-btn" href="#/deleted">Deleted transactions: put one back</a></p>
      ${devices.length > 1 ? `<div class="chips pad">${['', ...devices].map((d) => `<a class="chip ${(d || null) === dev ? 'on' : ''}" href="#/activity/${encodeURIComponent(d)}">${d ? esc(d) : 'All devices'}</a>`).join('')}</div>` : ''}
      ${rows ? `<ul class="list act-list">${rows}</ul>` : api.emptyState('Each change you make is listed here, with the time and the device it was made on.')}
      <p class="foot pad">The last 1,000 saves are kept, in your file in OneDrive. This device is called “${esc(deviceName())}”; rename it in Settings.</p>`;
  };

  // ---------------- file check
  const check = () => memo(L(), 'fileCheck', () => checkFile(L()));
  api.notices.push(() => {
    const c = check();
    if (c.ok && !c.warn.length) return '';
    return `<a class="notice ${c.ok ? '' : 'bad'}" href="#/filecheck"><b>${c.ok ? 'Tidy something the file check found' : 'Your file has a problem: see what to do'}</b><span>See</span></a>`;
  });
  api.fileStatusLine = () => {
    const c = check();
    return c.ok && !c.warn.length ? `<section class="card file-ok"><span class="dot-ok" aria-hidden="true"></span><span>Your file: <b>all sound</b><small>${c.counts.transactions.toLocaleString('en-GB')} transactions in ${c.counts.accounts} accounts, checked just now</small></span></section>`
      : `<a class="notice ${c.ok ? '' : 'bad'}" href="#/filecheck"><b>${c.ok ? `Your file: ${c.warn.length} thing${c.warn.length === 1 ? '' : 's'} to tidy` : 'Your file has a problem'}</b><span>See</span></a>`;
  };
  views.filecheck = () => {
    const c = check();
    return `<header><a href="#/health" class="back">‹ Check-up</a><a class="link" href="#/help/records">Help</a></header>
      <h1 class="pad">File check</h1>
      <section class="card">${c.ok && !c.warn.length ? `<p><b>All sound.</b> ${c.counts.transactions.toLocaleString('en-GB')} transactions in ${c.counts.accounts} accounts, checked just now.</p>`
        : `${c.fatal.length ? `<p class="neg"><b>Saving is paused</b> to protect your file:</p><ul>${c.fatal.map((f) => `<li>${esc(f)}</li>`).join('')}</ul><p class="small">Undo the last change, reload from OneDrive, or restore a backup.</p>` : ''}
          ${c.warn.length ? `<ul class="kv">${c.warn.map((w) => `<li><span>${esc(w.text)}</span></li>`).join('')}</ul><button class="primary" data-act="fileRepair">Tidy these up</button><p class="small">Removes records that point at deleted accounts, clears deleted categories and gives repeated ids new ones. You can undo it.</p>` : ''}`}</section>
      <p class="foot pad">The file is checked every time it's opened and before every save. A save that would damage it is stopped.</p>`;
  };
  actions.fileRepair = () => { const ops = repairOps(L()); if (ops.length) api.store.apply(...ops); api.toast('Tidied'); };
}
