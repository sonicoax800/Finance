import { createAuth } from './auth.js';
import { GraphStorage, MemoryStorage, Store } from './storage.js';
import { startUI } from './ui.js';
import { demoLedger } from './demo.js';
import { BRAND, seal } from './brand.js';
import { lockGate } from './ui-safety.js';
import { createLocalCache, clearOwnerCache, cachedOwners } from './localcache.js';
import { setLockUser } from './lock.js';

// Keeps the app itself (not your data) available offline.
import { BUILD, VERSION } from './build.js';

// Updates: the service worker always asks the server first, and the app compares its build
// stamp with version.json so a phone that kept an old copy picks up the new one.
// Chrome and Edge offer to install the app; keep the offer for the Install button in More.
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); window.__installEvt = e; window.dispatchEvent(new Event('mfs-installable')); });
window.addEventListener('appinstalled', () => { window.__installEvt = null; });
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((r) => {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') r.update().catch(() => {}); });
  }).catch(() => {});
}
async function latestBuild() {
  try { const r = await fetch('version.json', { cache: 'no-store' }); return r.ok ? (await r.json()).build : null; } catch { return null; }
}
window.MFS_BUILD = BUILD;
window.MFS_VERSION = VERSION;
window.mfsCheckUpdate = async (quiet) => {
  const v = await latestBuild();
  if (v && v > BUILD) {
    if (sessionStorage.getItem('mfs-reloaded') === v) return v; // already tried; don't loop
    sessionStorage.setItem('mfs-reloaded', v);
    if (!quiet || !document.querySelector('.modal')) location.reload();
  }
  return v;
};
if (location.protocol === 'https:') {
  window.mfsCheckUpdate();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') window.mfsCheckUpdate(true); });
}

const cfg = window.FINANCE_CONFIG || {};
const app = document.getElementById('app');
const params = new URLSearchParams(location.search);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Full-screen branded panel used for sign-in, loading and errors.
function welcome(inner, { full = false } = {}) {
  document.body.classList.add('on-welcome');
  app.innerHTML = `<div class="welcome">
    <div class="welcome-inner">
      <div class="brand-lockup">${seal('lg')}<div class="wordmark"><span>Mark's</span>Finance System</div></div>
      ${full ? `<p class="lede">Every account in one place, with Quicken-style registers, transfers that post to both sides, scheduled payments, and reports down to the tax year.</p>
      <ul class="features">
        <li><b>Accounts and transfers</b><span>Current accounts, savings, ISAs, cards and investments, with running balances.</span></li>
        <li><b>Bills and standing orders</b><span>Regular payments entered for you when they're due.</span></li>
        <li><b>Reports and tax years</b><span>Net worth, spending, and interest and dividends against your allowances.</span></li>
        <li><b>Private by design</b><span>Your data lives only in your own OneDrive. Nothing is kept anywhere else.</span></li>
      </ul>` : ''}
      ${inner}
    </div>
  </div>`;
}
function retry(label = 'Try again') {
  return `<button class="primary big-btn" id="again">${label}</button>`;
}
function bindRetry() { document.getElementById('again')?.addEventListener('click', () => location.reload()); }
// People who have used the app on this device: their Microsoft account id and name, nothing else.
function knownUsers() { try { return JSON.parse(localStorage.getItem('mfs-users')) || []; } catch { return []; } }
function rememberUser(a) {
  const list = knownUsers().filter((u) => u.id !== a.homeAccountId);
  list.unshift({ id: a.homeAccountId, name: a.name || a.username || 'Me', at: Date.now() });
  try { localStorage.setItem('mfs-users', JSON.stringify(list.slice(0, 8))); } catch { /* */ }
}
function chooseUser(people) {
  return new Promise((res) => {
    welcome(`<p class="msg">You're offline. Whose accounts?</p>
      <div class="who">${people.map((u) => `<button class="big-btn" data-id="${esc(u.id)}">${esc(u.name)}</button>`).join('')}</div>
      <p class="fine">Each person's copy on this device is separate and locked with their own lock.</p>`, { full: true });
    document.querySelectorAll('.who button').forEach((b) => b.addEventListener('click', () => res(b.dataset.id)));
  });
}
function done() { document.body.classList.remove('on-welcome'); }

async function main() {
  document.title = BRAND.name;
  if (params.has('demo')) {
    const big = params.get('demo') === 'big' ? (await import('./demo-big.js')).bigLedger() : null;
    const store = new Store(new MemoryStorage(big || demoLedger()));
    window.__mfsStore = store;
    await store.load();
    done();
    await lockGate({ onForgot: () => location.reload() });
    startUI(store, { demo: true, appFolderName: cfg.appName || 'Finance' });
    return;
  }
  if (!cfg.clientId) {
    welcome(`<p class="msg">Add your Microsoft app's client ID to <code>config.js</code> to connect to OneDrive. The setup guide explains how.</p>
      <a class="btn primary big-btn" href="?demo">Try the demo</a>`, { full: true });
    return;
  }
  welcome('<p class="msg loading">Opening your accounts…</p>');
  let auth;
  try { auth = await createAuth(cfg); } catch (e) { auth = null; }
  const account = auth?.account();
  const users = knownUsers();
  if (account) rememberUser(account);
  let owner = account?.homeAccountId || localStorage.getItem('mfs-owner');
  if (account) localStorage.setItem('mfs-owner', account.homeAccountId);
  const offlineOn = (id) => localStorage.getItem('mfs-offline') !== 'off' && localStorage.getItem('mfs-offline:' + id) !== 'off';
  // Signing out removes only this person's copy and lock; others on this device keep theirs.
  const signOutFor = (id) => async () => {
    await clearOwnerCache(id);
    try { localStorage.removeItem('mfs-lock:' + id); localStorage.setItem('mfs-users', JSON.stringify(knownUsers().filter((u) => u.id !== id))); if (localStorage.getItem('mfs-owner') === id) localStorage.removeItem('mfs-owner'); } catch { /* */ }
    if (auth && auth.account()?.homeAccountId === id) auth.signOut(); else location.reload();
  };
  const switchUser = () => auth?.signIn();
  if (!account && !navigator.onLine) {
    // Offline and the sign-in can't be checked: open a copy on this device, asking whose if there's more than one
    const have = await cachedOwners();
    const people = users.filter((u) => have.includes(u.id) && offlineOn(u.id));
    if (people.length > 1) owner = await chooseUser(people);
    else if (people.length === 1) owner = people[0].id;
    if (owner && have.includes(owner)) {
      setLockUser(owner);
      const store = new Store(new GraphStorage(() => auth.getToken()), createLocalCache(owner));
      if (await store.loadOffline()) { done(); await lockGate({ onForgot: signOutFor(owner) }); startUI(store, { auth, appFolderName: cfg.appName || 'Finance', signOut: signOutFor(owner), switchUser, owner, userName: users.find((u) => u.id === owner)?.name }); return; }
    }
  }
  const cache = owner && offlineOn(owner) ? createLocalCache(owner) : null;
  if (owner) setLockUser(owner);
  const signOut = signOutFor(owner);
  if (!auth) { welcome(`<p class="msg">Couldn't reach Microsoft to sign in. Check your connection.</p>${retry()}`); bindRetry(); return; }
  if (!account) {
    welcome(`<button class="primary big-btn" id="signin">Sign in with Microsoft</button>
      <p class="fine">You'll sign in on Microsoft's own page. The app can only reach its own folder in your OneDrive.</p>
      <a class="demo-link" href="?demo">Look around with sample data</a>`, { full: true });
    document.getElementById('signin').addEventListener('click', () => auth.signIn());
    return;
  }
  const store = new Store(new GraphStorage(() => auth.getToken()), cache);
  try {
    await store.load();
  } catch (e) {
    // No connection (or OneDrive unreachable): use the encrypted copy on this device if there is one
    if (!(await store.loadOffline())) {
      welcome(`<p class="msg">Couldn't open your ledger: ${esc(e.message)}</p>${retry()}`);
      bindRetry();
      return;
    }
  }
  done();
  await lockGate({ onForgot: signOut });
  startUI(store, { auth, appFolderName: cfg.appName || 'Finance', signOut, switchUser, owner, userName: account.name || account.username });
}

main().catch((e) => { welcome(`<p class="msg">Something went wrong: ${esc(e.message || e)}</p>${retry('Reload')}`); bindRetry(); });
