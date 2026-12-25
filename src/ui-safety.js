// App lock, monthly backups and alerts.
import { fmt, fmtDate, todayISO, parseMoney, taxYearOf, taxYearReport, ISA_ALLOWANCE, accountById, normalize } from './ledger.js';
import { pensionAllowance } from './invest.js';
import { BRAND, seal } from './brand.js';
import { lockSettings, saveLock, clearLock, lockEnabled, biometricAvailable, enrolBiometric, verifyBiometric, setPin, checkPin } from './lock.js';

// ---------------- lock screen (used before the app shows anything, and when returning to it)
export function lockGate({ onForgot } = {}) {
  if (!lockEnabled()) return Promise.resolve();
  if (document.querySelector('.lock')) return Promise.resolve(); // already showing
  return new Promise((resolve) => {
    const s = lockSettings();
    const el = document.createElement('div');
    el.className = 'lock';
    el.innerHTML = `<div class="lock-inner">${seal('lg')}<h1>${BRAND.name}</h1><p class="lock-msg">Locked</p>
      ${s.credId ? '<button class="primary big-btn" data-bio>Unlock with Face ID, Touch ID or Windows Hello</button>' : ''}
      ${s.pinHash ? `<div class="pin"><div class="pin-dots" aria-live="polite"></div><div class="pin-pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '', 0, '⌫'].map((k) => `<button ${k === '' ? 'disabled class="blank"' : ''} data-k="${k}" aria-label="${k === '⌫' ? 'Delete' : k}">${k}</button>`).join('')}</div></div>` : ''}
      <button class="link forgot">Forgotten? Sign out and sign in again</button></div>`;
    document.body.appendChild(el);
    document.body.classList.add('locked');
    const done = () => { el.remove(); document.body.classList.remove('locked'); sessionStorage.setItem('mfs-unlocked', String(Date.now())); resolve(); };
    const msg = (t) => { el.querySelector('.lock-msg').textContent = t; };
    const bio = async () => { if (await verifyBiometric()) done(); else msg('Not recognised. Try again' + (s.pinHash ? ' or use your PIN.' : '.')); };
    el.querySelector('[data-bio]')?.addEventListener('click', bio);
    if (s.credId) setTimeout(bio, 300);
    let pin = '';
    const dots = el.querySelector('.pin-dots');
    const show = () => { if (dots) dots.textContent = '●'.repeat(pin.length) || ' '; };
    show();
    el.querySelectorAll('.pin-pad button[data-k]').forEach((b) => b.addEventListener('click', async () => {
      const k = b.dataset.k;
      if (k === '⌫') pin = pin.slice(0, -1); else if (k !== '' && pin.length < 8) pin += k;
      show();
      if (pin.length >= (lockSettings().pinLen || 4)) {
        if (await checkPin(pin)) done();
        else {
          pin = ''; show();
          const fails = lockSettings().fails || 0;
          if (fails >= 5) { clearLock(); msg('Too many attempts. Signing out…'); setTimeout(() => onForgot?.(), 800); }
          else msg(`Wrong PIN (${5 - fails} tries left)`);
        }
      }
    }));
    el.querySelector('.forgot').addEventListener('click', () => {
      if (confirm('Sign out? You can sign in again with your Microsoft account. The lock on this device will be removed.')) { clearLock(); onForgot?.(); }
    });
  });
}

export function installSafety(api) {
  const { esc, $, actions, views } = api;
  const L = () => api.L;

  // ---------------- re-lock after time away
  let hiddenAt = null;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') hiddenAt = Date.now();
    else if (hiddenAt && lockEnabled()) {
      const mins = +(lockSettings().after ?? 5);
      if (Date.now() - hiddenAt >= mins * 60000) lockGate({ onForgot: () => (api.ctx.signOut ? api.ctx.signOut() : api.ctx.auth?.signOut()) });
    }
  });

  // ---------------- security settings (this device)
  api.settingsSections.push(() => {
    const s = lockSettings();
    return `<section class="card"><h2>This device</h2>
      <p class="foot">The lock asks for Face ID, Touch ID or Windows Hello, or a PIN, when the app opens and after it's been in the background. These settings are separate on each device.</p>
      <div class="lock-opts">
        <div class="lo-row"><span><b>Face ID / Touch ID / Windows Hello</b><small>${s.credId ? 'On' : 'Off'}</small></span>${s.credId ? '<button data-act="bioOff">Turn off</button>' : '<button data-act="bioOn">Turn on</button>'}</div>
        <div class="lo-row"><span><b>PIN</b><small>${s.pinHash ? 'Set' : 'Not set'}</small></span><span>${s.pinHash ? '<button data-act="pinOff">Remove</button> ' : ''}<button data-act="pinSet">${s.pinHash ? 'Change' : 'Set a PIN'}</button></span></div>
        ${(() => { const off = localStorage.getItem('mfs-offline') === 'off' || (api.ctx.owner && localStorage.getItem('mfs-offline:' + api.ctx.owner) === 'off'); return `<div class="lo-row"><span><b>Copy for working offline</b><small>${off ? 'Off' : 'On: encrypted with your own key, readable only by this app on this device. Other people who sign in here have separate copies.'}</small></span>${off ? '<button data-act="offlineOn">Turn on</button>' : '<button data-act="offlineOff">Turn off</button>'}</div>`; })()}
        ${lockEnabled() ? `<label class="lo-row"><span><b>Lock after</b></span><select data-act="lockAfter">${[[0, 'Immediately'], [1, '1 minute'], [5, '5 minutes'], [15, '15 minutes'], [60, '1 hour']].map(([v, t]) => `<option value="${v}" ${+(s.after ?? 5) === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>` : ''}
      </div></section>`;
  });
  actions.bioOn = async () => {
    if (!(await biometricAvailable())) { alert('This device or browser doesn\'t offer Face ID, Touch ID or Windows Hello to web apps. Set a PIN instead.'); return; }
    try { await enrolBiometric(BRAND.name); api.toast('Lock turned on'); api.render(); } catch (e) { alert('That didn\'t work: ' + (e.message || e)); }
  };
  actions.offlineOff = async () => {
    if (!confirm('Turn off your offline copy? Your encrypted copy is deleted from this device, and the app will need a connection to open for you. Anyone else\'s copy on this device isn\'t affected.')) return;
    const owner = api.ctx.owner;
    const lc = await import('./localcache.js');
    if (owner) { localStorage.setItem('mfs-offline:' + owner, 'off'); await lc.clearOwnerCache(owner); } else { localStorage.setItem('mfs-offline', 'off'); await lc.clearLocalCache(); }
    api.store.cache = null; api.render();
  };
  actions.offlineOn = () => { localStorage.removeItem('mfs-offline'); if (api.ctx.owner) localStorage.removeItem('mfs-offline:' + api.ctx.owner); api.toast('Turned on. It takes effect the next time the app opens.'); api.render(); };
  actions.bioOff = () => { const s = lockSettings(); delete s.credId; saveLock(s); api.render(); };
  actions.pinOff = () => { const s = lockSettings(); delete s.pinHash; delete s.pinSalt; delete s.pinLen; saveLock(s); api.render(); };
  actions.pinSet = async () => {
    const a = prompt('Choose a PIN of 4 to 8 digits');
    if (a === null) return;
    if (!/^\d{4,8}$/.test(a)) { alert('Use 4 to 8 digits.'); return; }
    const b = prompt('Enter the PIN again');
    if (a !== b) { alert('Those didn\'t match.'); return; }
    await setPin(a);
    const s = lockSettings(); s.pinLen = a.length; saveLock(s);
    api.toast('PIN set'); api.render();
  };
  actions.lockAfter = (el) => { const s = lockSettings(); s.after = +el.value; saveLock(s); };

  // ---------------- backups
  // Automatic backups: once a week (the first time the app opens 7 days or more after the last
  // backup), or only when asked. Older copies are thinned out: everything from the last 3 months,
  // then the first backup of each month.
  const freq = () => L().settings?.backupFreq || 'weekly';
  const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
  async function prune() {
    try {
      const files = await api.store.storage.list('Backups');
      const dated = files.map((f) => ({ f, d: (f.name.match(/ledger-(\d{4}-\d\d-\d\d)/) || [])[1] })).filter((x) => x.d).sort((a, b) => a.f.name.localeCompare(b.f.name));
      const keepMonth = new Set();
      for (const x of dated) {
        if (days(x.d, todayISO()) <= 92) continue;
        const m = x.d.slice(0, 7);
        if (!keepMonth.has(m)) { keepMonth.add(m); continue; }
        await api.store.storage.remove(`Backups/${x.f.name}`);
      }
    } catch { /* tidying is best effort */ }
  }
  async function backup(auto) {
    const stamp = auto ? todayISO() : `${todayISO()}-${new Date().toTimeString().slice(0, 5).replace(':', '')}`;
    await api.store.storage.upload(`Backups/ledger-${stamp}.json`, new Blob([JSON.stringify(L())], { type: 'application/json' }));
    api.store.apply({ type: 'setSettings', settings: { lastBackup: todayISO().slice(0, 7), lastBackupAt: todayISO() }, noUndo: true });
    prune();
  }
  api.bootHooks.push(async () => {
    if (api.ctx.demo || freq() !== 'weekly') return;
    const l = L();
    if (!l.accounts.length) return;
    const last = l.settings?.lastBackupAt;
    if (last && days(last, todayISO()) < 7) return;
    await backup(true);
  });
  let backupList = null;
  const backupLabel = (n) => { const m = n.match(/ledger-(\d{4}-\d\d-\d\d)(?:-(\d\d)(\d\d))?/); if (m) return fmtDate(m[1]) + (m[2] ? `, ${m[2]}:${m[3]}` : ', weekly'); const mm = n.match(/ledger-(\d{4}-\d\d)\.json/); return mm ? fmtDate(mm[1] + '-01').replace(/^\d+ /, '') + ', monthly' : n; };
  views.backups = () => {
    if (!backupList) {
      backupList = 'loading';
      api.store.storage.list('Backups').then((x) => {
        backupList = x.sort((a, b) => (b.modified || '').localeCompare(a.modified || '') || b.name.localeCompare(a.name));
        const newest = backupList[0]?.modified?.slice(0, 10);
        if (newest && newest !== L().settings?.lastBackupAt && newest > (L().settings?.lastBackupAt || '')) api.store.apply({ type: 'setSettings', settings: { lastBackupAt: newest }, noUndo: true });
        api.render();
      }).catch((e) => { backupList = { error: e.message }; api.render(); });
    }
    const body = backupList === 'loading' ? '<p class="pad small">Loading…</p>'
      : backupList.error ? `<p class="pad warn">${esc(backupList.error)}</p>`
        : `<ul class="list">${backupList.map((b) => `<li><div class="row"><span class="p"><b>${esc(backupLabel(b.name))}</b><small>${fmtDate(b.modified.slice(0, 10))} · ${Math.round(b.size / 1024)} KB</small></span><button data-act="restore" data-n="${esc(b.name)}">Restore</button></div></li>`).join('') || `<li class="empty-li">${api.emptyState('Copies of your file appear here once the first backup is made.', 'Back up now', 'data-act="backupNow"')}</li>`}</ul>`;
    return `<header><a href="#/more" class="back">‹ More</a><a class="link" href="#/help/backups">Help</a></header>
      <h1 class="pad">Backups</h1>
      <section class="card">
        <div class="stat-row"><div><span>Last backup</span><b>${L().settings?.lastBackupAt ? fmtDate(L().settings.lastBackupAt) : 'None yet'}</b></div>
        <div><span>Next automatic one</span><b>${freq() === 'weekly' ? (L().settings?.lastBackupAt ? fmtDate(new Date(Date.parse(L().settings.lastBackupAt) + 7 * 86400000).toISOString().slice(0, 10)) : '<span class="wrap">When you next open the app</span>') : 'Off'}</b></div></div>
        <div class="seg small center-seg"><button class="${freq() === 'weekly' ? 'on' : ''}" data-act="backupFreq" data-v="weekly">Every week</button><button class="${freq() === 'manual' ? 'on' : ''}" data-act="backupFreq" data-v="manual">Only when I ask</button></div>
        <p class="small">Copies of your ledger are saved in OneDrive, in Apps › ${esc(api.ctx.appFolderName)} › Backups. Every copy from the last 3 months is kept, then one a month. OneDrive's own version history is there too.</p>
        <button class="primary wide" data-act="backupNow">Back up now</button></section>${body}`;
  };
  actions.backupNow = async () => {
    try { await backup(false); backupList = null; api.toast('Backed up'); api.render(); }
    catch (e) { alert('Backup failed: ' + e.message); }
  };
  actions.backupFreq = (el) => api.store.apply({ type: 'setSettings', settings: { backupFreq: el.dataset.v }, noUndo: true });
  actions.restore = async (el) => {
    const name = el.dataset.n;
    const typed = prompt(`Restore ${name}? Everything in the app will be replaced with that copy, on every device. Your current data stays in OneDrive's version history.\n\nType RESTORE to confirm.`);
    if ((typed || '').trim().toUpperCase() !== 'RESTORE') return;
    try {
      const data = JSON.parse(await api.store.storage.download(`Backups/${name}`));
      if (!Array.isArray(data.accounts) || !Array.isArray(data.transactions)) throw new Error('That file isn\'t a ledger backup.');
      await api.store.apply({ type: 'replaceAll', ledger: normalize(data) });
      api.toast('Restored'); location.hash = '#/';
    } catch (e) { alert('Restore failed: ' + e.message); }
  };

  // ---------------- alerts
  const on = (k) => (L().settings?.alerts?.[k] ?? true);
  api.settingsSections.push(() => {
    const a = L().settings?.alerts || {};
    const opt = (k, t) => `<label class="check"><input type="checkbox" data-act="alertOpt" data-k="${k}" ${(a[k] ?? true) ? 'checked' : ''}> ${t}</label>`;
    return `<section class="card"><h2>Alerts</h2><p class="foot">Shown at the top of the Accounts screen.</p>
      ${opt('large', 'Large payments in the last 7 days')}
      <label class="taxband"><span>Count a payment as large from £</span><input class="inc-in" inputmode="decimal" data-on="change" data-act="largeAmt" value="${((L().settings?.largeAmt ?? 100000) / 100).toFixed(0)}"></label>
      ${opt('isa', 'Unused ISA allowance from February until 5 April')}
      ${opt('pension', 'Pension carry-forward about to expire (January to 5 April)')}
      ${opt('reconcile', 'Accounts not reconciled for 6 weeks (once you\'ve reconciled them)')}
      <p class="foot">Payments due, accounts maturing or going overdrawn, budgets and out-of-date prices are always shown.</p></section>`;
  });
  actions.alertOpt = (el) => api.store.apply({ type: 'setSettings', settings: { alerts: { ...(L().settings?.alerts || {}), [el.dataset.k]: el.checked } } });
  actions.largeAmt = (el) => { const v = parseMoney(el.value); if (v) api.store.apply({ type: 'setSettings', settings: { largeAmt: Math.abs(v) } }); };
  api.notices.push(() => {
    const l = L(), today = todayISO(), out = [];
    const md = today.slice(5);
    const y = taxYearOf(today);
    if (on('isa') && md >= '02-01' && md <= '04-05' && l.accounts.some((a) => a.type === 'isa' && !a.closed)) {
      const left = ISA_ALLOWANCE - taxYearReport(l, y).isaSubs;
      if (left > 0) out.push(`<a class="notice" href="#/reports/tax"><b>${fmt(left)} of this year's ISA allowance is unused</b><span>Until 5 April</span></a>`);
    }
    if (on('pension') && (md >= '01-01' && md <= '04-05') && l.accounts.some((a) => a.type === 'pension' && !a.closed)) {
      const pa = pensionAllowance(l, y, { mpaa: !!l.settings?.mpaa });
      const hadAny = pa.previous.some((r) => r.contributions > 0) || pa.current.contributions > 0;
      if (hadAny && pa.expiring > 0 && !l.settings?.mpaa) out.push(`<a class="notice" href="#/reports/invest"><b>${fmt(pa.expiring)} of unused pension allowance expires on 5 April</b><span>Pensions</span></a>`);
    }
    if (on('large')) {
      const limit = l.settings?.largeAmt ?? 100000;
      const week = new Date(Date.parse(today) - 7 * 86400000).toISOString().slice(0, 10);
      const big = l.transactions.filter((t) => !t.to && !t.inv && t.amount <= -limit && t.date >= week && t.date <= today);
      if (big.length) {
        sessionStorage.setItem('largeLink', JSON.stringify({ preset: 'custom', from: week, to: today, kind: 'out', min: String(limit / 100) }));
        out.push(`<a class="notice" href="#/search" data-act="largeSearch"><b>${big.length} payment${big.length > 1 ? 's' : ''} over ${fmt(limit)} this week</b><span>${esc(big[0].payee || '')}${big.length > 1 ? '…' : ''}</span></a>`);
      }
    }
    if (on('reconcile')) {
      const cutoff = new Date(Date.parse(today) - 42 * 86400000).toISOString().slice(0, 10);
      for (const a of l.accounts) if (!a.closed && a.reconciled && a.reconciled.date < cutoff) out.push(`<a class="notice" href="#/reconcile/${a.id}"><b>${esc(a.name)} last reconciled ${fmtDate(a.reconciled.date)}</b><span>Reconcile</span></a>`);
    }
    return out.join('');
  });
  actions.largeSearch = () => { sessionStorage.setItem('search', sessionStorage.getItem('largeLink')); location.hash = '#/search'; };
}
