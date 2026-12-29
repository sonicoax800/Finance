// Add shares you already hold: the share, how many, what you paid and when. Recorded as shares
// moved into an investment account (no cash leaves any account), so holdings, value and gains follow.
import { todayISO, uid, parseMoney, accountById } from './ledger.js';

export function installShares(api) {
  const { esc, $, actions } = api;
  const L = () => api.L;
  const holders = () => L().accounts.filter((a) => !a.closed && ['investment', 'isa'].includes(a.type));

  api.addShares = (acct = null, last = {}) => {
    const hs = holders();
    const pick = acct || last.account || hs[0]?.id || '__new';
    const wrap = api.modal('Add shares you hold', `<form class="form sh-form" autocomplete="off">
      <label><span>Held in</span><select name="account">${hs.map((a) => `<option value="${a.id}" ${a.id === pick ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}<option value="__new" ${pick === '__new' ? 'selected' : ''}>＋ A new account…</option></select></label>
      <label class="sh-new"><span>Account name</span><input name="acctName" placeholder="e.g. Hargreaves Lansdown, or Share certificates"></label>
      <label><span>Share or fund name</span><input name="name" required list="shList" placeholder="e.g. Lloyds Banking Group"><datalist id="shList">${L().securities.map((s) => `<option value="${esc(s.name)}">${esc(s.ticker || '')}</option>`).join('')}</datalist></label>
      <label><span>Ticker <small>(optional, for looking up prices)</small></span><input name="ticker" placeholder="e.g. LLOY.LON" autocapitalize="characters"></label>
      <label><span>Number of shares</span><input name="units" inputmode="decimal" required></label>
      <div class="seg small sh-way" role="radiogroup" aria-label="What you paid"><button type="button" role="radio" aria-checked="true" class="on" data-way="each">Price per share</button><button type="button" role="radio" aria-checked="false" data-way="total">Total paid</button></div>
      <label class="sh-each"><span>Price paid per share (£)</span><input name="price" inputmode="decimal" placeholder="e.g. 0.52 for 52p"></label>
      <label class="sh-total"><span>Total paid, including costs (£)</span><input name="total" inputmode="decimal"></label>
      <label><span>Date bought</span><input type="date" name="date" required value="${last.date || ''}" max="${todayISO()}"></label>
      <label class="sh-each"><span>Dealing costs (£) <small>(optional)</small></span><input name="fees" inputmode="decimal"></label>
      <label><span>Price today per share (£) <small>(optional)</small></span><input name="now" inputmode="decimal" placeholder="Leave blank to look it up later"></label>
      <p class="hint sh-total-line"></p>
      <div class="buttons"><button type="submit" name="again" value="1">Save and add another</button><button class="primary" type="submit">Save</button></div></form>`);
    const form = $('form', wrap);
    let way = 'each', again = false;
    const sync = () => {
      const show = (el, on) => { el.style.display = on ? '' : 'none'; };
      show($('.sh-new', form), form.account.value === '__new');
      form.querySelectorAll('.sh-each').forEach((x) => show(x, way === 'each'));
      show($('.sh-total', form), way === 'total');
      const u = parseFloat(String(form.units.value).replace(/,/g, '')) || 0, p = parseFloat(form.price.value) || 0, f = parseMoney(form.fees.value) || 0;
      $('.sh-total-line', form).textContent = way === 'each' && u && p ? `Cost: £${((Math.round(u * p * 100) + f) / 100).toLocaleString('en-GB', { minimumFractionDigits: 2 })}` : '';
    };
    form.account.addEventListener('change', sync);
    ['units', 'price', 'fees'].forEach((n) => form[n].addEventListener('input', sync));
    form.querySelectorAll('[data-way]').forEach((b) => b.addEventListener('click', () => {
      way = b.dataset.way; form.querySelectorAll('[data-way]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); }); sync();
    }));
    // a share you've added before fills in its ticker
    form.name.addEventListener('change', () => { const s = L().securities.find((x) => x.name.toLowerCase() === form.name.value.trim().toLowerCase()); if (s && !form.ticker.value) form.ticker.value = s.ticker || ''; });
    form.querySelector('[name=again]').addEventListener('click', () => { again = true; });
    sync();
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const units = parseFloat(String(form.units.value).replace(/,/g, ''));
      if (!(units > 0)) { alert('Enter the number of shares.'); again = false; return; }
      let cost, price;
      if (way === 'each') {
        price = parseFloat(form.price.value); if (!(price > 0)) { alert('Enter the price you paid per share.'); again = false; return; }
        cost = Math.round(units * price * 100) + (parseMoney(form.fees.value) || 0);
      } else {
        cost = parseMoney(form.total.value); if (!(cost > 0)) { alert('Enter the total you paid.'); again = false; return; }
        price = cost / 100 / units;
      }
      const ops = [];
      let account = form.account.value;
      if (account === '__new') {
        const name = form.acctName.value.trim() || 'Shares';
        account = uid('a');
        ops.push({ type: 'upsertAccount', account: { id: account, name, type: 'investment', opening: 0, closed: false, openDate: form.date.value } });
      }
      const name = form.name.value.trim(), ticker = form.ticker.value.trim().toUpperCase();
      let sec = L().securities.find((s) => (ticker && s.ticker === ticker) || s.name.toLowerCase() === name.toLowerCase());
      if (!sec) { sec = { id: uid('s'), name, ticker, isin: '', kind: 'share', pence: /\.(LON|L)$/.test(ticker) }; ops.push({ type: 'upsertSecurity', security: sec }); }
      else if (ticker && !sec.ticker) ops.push({ type: 'upsertSecurity', security: { ...sec, ticker } });
      ops.push({ type: 'upsertTxn', txn: { id: uid('t'), account, date: form.date.value, amount: 0, payee: sec.name, memo: 'Shares added', category: null, to: null, cleared: true, inv: { action: 'sharesIn', security: sec.id, units, price: Math.round(price * 10000) / 10000, cost } } });
      const now = parseFloat(form.now.value);
      if (now > 0) ops.push({ type: 'setPrices', prices: [{ security: sec.id, date: todayISO(), price: now }] });
      api.store.apply(...ops);
      api.closeModal();
      api.toast(`${units.toLocaleString('en-GB')} ${sec.name} added`);
      if (again) setTimeout(() => api.addShares(account, { account, date: form.date.value }), 250);
      else location.hash = '#/acct/' + account;
    });
    setTimeout(() => form.name.focus(), 60);
  };
  actions.addShares = (el) => api.addShares(el?.dataset?.id || null);
}
