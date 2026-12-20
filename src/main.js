import { createAuth } from './auth.js';
import { GraphStorage, MemoryStorage, Store } from './storage.js';
import { startUI } from './ui.js';
import { demoLedger } from './demo.js';

const cfg = window.FINANCE_CONFIG || {};
const app = document.getElementById('app');
const params = new URLSearchParams(location.search);

function screen(html) { app.innerHTML = `<div class="splash">${html}</div>`; }

async function main() {
  if (params.has('demo')) {
    const store = new Store(new MemoryStorage(demoLedger()));
    await store.load();
    startUI(store, { demo: true, appFolderName: cfg.appName || 'Finance' });
    return;
  }
  if (!cfg.clientId) {
    screen(`<h1>Almost there</h1><p>Add your Microsoft app's client ID to <code>config.js</code> to connect to OneDrive. The setup guide explains how.</p>
      <p><a class="btn primary" href="?demo">Try the demo</a></p>`);
    return;
  }
  screen('<p>Loading…</p>');
  const auth = await createAuth(cfg);
  if (!auth.account()) {
    screen(`<h1>${cfg.appName || 'Finance'}</h1><p>Your accounts, stored in your own OneDrive.</p>
      <button class="primary" id="signin">Sign in with Microsoft</button>`);
    document.getElementById('signin').onclick = () => auth.signIn();
    return;
  }
  const store = new Store(new GraphStorage(() => auth.getToken()));
  try {
    await store.load();
  } catch (e) {
    screen(`<h1>Couldn't open your ledger</h1><p>${String(e.message).replace(/</g, '&lt;')}</p><button class="primary" onclick="location.reload()">Try again</button>`);
    return;
  }
  startUI(store, { auth, appFolderName: cfg.appName || 'Finance' });
}

main().catch((e) => screen(`<h1>Something went wrong</h1><p>${String(e.message || e).replace(/</g, '&lt;')}</p><button class="primary" onclick="location.reload()">Reload</button>`));
