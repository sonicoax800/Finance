// If you sold (#/sell/<security>): the capital gains tax on selling some of a holding, before you do it.
import { todayISO, fmt, fmtDate, accountById, isTaxFree, taxYearOf } from './ledger.js';
import { holdings, priceOn } from './invest.js';
import { sellPreview, nextTaxYearStart } from './sellwhatif.js';

export function installSell(api) {
  const { esc, actions, views } = api;
  const L = () => api.L;
  const gbp = (p) => (p < 0 ? '−£' : '£') + Math.round(Math.abs(p) / 100).toLocaleString('en-GB');
  const units = (u) => (+u).toLocaleString('en-GB', { maximumFractionDigits: 4 });
  const ss = (k, v) => { try { if (v === undefined) return sessionStorage.getItem('sell.' + k); sessionStorage.setItem('sell.' + k, v); } catch { /* */ } return null; };
  const holders = (sec) => L().accounts.filter((a) => !a.closed && holdings(L(), a.id).some((h) => h.security === sec && h.units > 1e-9));

  views.sell = (sec) => {
    const l = L(), s = l.securities.find((x) => x.id === sec);
    if (!s) return '<p class="pad">Not found.</p>';
    const H = holders(sec);
    const head = `<header><a href="#/security/${sec}" class="back">‹ ${esc(s.ticker || s.name)}</a><a class="link" href="#/help/investments">Help</a></header><h1 class="pad">If you sold</h1><p class="pad al-sub">${esc(s.name)}</p>`;
    if (!H.length) return `${head}<section class="card al-first"><p class="small">You don't hold any of this at the moment.</p></section>`;
    const acc = H.find((a) => a.id === ss('acc' + sec)) || H.find((a) => !isTaxFree(a)) || H[0];
    const today = todayISO(), later = ss('when') === 'later', date = later ? nextTaxYearStart(today) : today;
    const held = holdings(l, acc.id).find((h) => h.security === sec).units;
    const p = priceOn(l, sec, today);
    const price = +(ss('price' + sec) || 0) || p?.price || 0;
    let u = ss('u' + sec) === 'all' ? held : +(ss('u' + sec) || 0);
    if (!(u > 0)) u = held;
    u = Math.min(u, held);
    const r = sellPreview(l, { account: acc.id, security: sec, units: u, price, date });
    const y = taxYearOf(date), yl = `${y}/${String(y + 1).slice(2)}`;
    const quick = [];
    if (r.ok && !r.taxFree && r.freeUnits > 0 && r.freeUnits < held) quick.push([r.freeUnits, `${units(r.freeUnits)} (no tax)`]);
    if (held >= 2) quick.push([Math.round(held / 2 * 10000) / 10000, 'Half']);
    quick.push(['all', 'All']);
    const inputs = `<section class="card al-first form">
      ${H.length > 1 ? `<label><span>From</span><select data-on="change" data-act="sellAcc" data-s="${sec}">${H.map((a) => `<option value="${a.id}" ${a.id === acc.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>` : `<p class="small">${esc(acc.name)}</p>`}
      <p class="small">You hold ${units(held)} at ${p ? `£${p.price.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 4 })} (${fmtDate(p.date)})` : 'no price yet'}.</p>
      <div class="two"><label><span>Units to sell</span><input name="units" inputmode="decimal" value="${units(u).replace(/,/g, '')}" data-on="change" data-act="sellUnits" data-s="${sec}"></label>
      <label><span>Price (£)</span><input name="price" inputmode="decimal" value="${price || ''}" data-on="change" data-act="sellPrice" data-s="${sec}"></label></div>
      <div class="sw-quick">${quick.map(([v, lab]) => `<button class="${(v === 'all' ? u === held : Math.abs(v - u) < 1e-9) ? 'on' : ''}" data-act="sellQuick" data-s="${sec}" data-v="${v}">${lab}</button>`).join('')}</div>
      <div class="seg small" role="radiogroup" aria-label="When"><button role="radio" aria-checked="${!later}" class="${later ? '' : 'on'}" data-act="sellWhen" data-v="now">This tax year</button><button role="radio" aria-checked="${later}" class="${later ? 'on' : ''}" data-act="sellWhen" data-v="later">From ${fmtDate(nextTaxYearStart(today))}</button></div>
    </section>`;
    if (!r.ok) return `${head}${inputs}<section class="card"><p class="small">Add a price for this share to see the figures.</p></section>`;
    if (r.taxFree) return `${head}${inputs}<section class="card"><div class="sw-row"><span>You'd get</span><b>${gbp(r.proceeds)}</b></div><p class="small">${esc(acc.name)} is tax-free, so there's no capital gains tax to pay and nothing to report.</p></section>`;
    const row = (a, b, cls = '') => `<div class="sw-row ${cls}"><span>${a}</span><b>${b}</b></div>`;
    const rateTxt = r.tax <= 0 ? '—' : r.how === 'income' ? `${r.rates.map((x) => Math.round(x * 100) + '%').join(' / ')} (from your income)` : `${Math.round(r.rate * 100)}% (${r.band} rate)`;
    let tipHead = '', tip = '';
    if (r.gain < 0) { tipHead = 'A loss'; tip = `Selling at a loss of ${gbp(-r.gain)} reduces your other gains this tax year. If it's more than them, report it within four years and it carries forward to future years.`; }
    else if (r.tax <= 0) { tipHead = 'No tax on this one'; tip = `The gain fits in the ${gbp(r.aeaLeft)} of ${later ? `${yl}'s` : 'this tax year\u2019s'} allowance you have left${r.gain ? `, leaving ${gbp(Math.max(0, r.aeaLeft - r.gain))}` : ''}.`; }
    else if (r.split && r.split.saving > 0) { const nowTxt = later ? `in ${yl}` : 'now'; tipHead = r.split.now > 0 ? `Sell ${units(r.split.now)} ${nowTxt}, the rest from ${fmtDate(r.split.laterDate)}` : `Wait until ${fmtDate(r.split.laterDate)}`; tip = `${r.split.now > 0 ? `${units(r.split.now)} units use up ${later ? `${yl}'s` : 'this tax year\u2019s'} allowance with no tax. ` : ''}Selling the other ${units(r.split.later)} in the new tax year uses next year's ${gbp(r.aea)} allowance too: about ${gbp(r.split.tax)} tax in all, saving about ${gbp(r.split.saving)}. Prices may move in between.`; }
    else { tipHead = 'Spread it over tax years'; tip = `Each tax year's first ${gbp(r.aea)} of gains is tax-free. Moving shares into your ISA each April (bed and ISA) stops future gains being taxed at all.`; }
    const incY = l.settings?.income?.[y];
    return `${head}${inputs}
      <section class="card">
        ${row('You\u2019d get', gbp(r.proceeds))}
        ${row('What those units cost you', gbp(r.cost))}
        ${row(r.gain < 0 ? 'Loss' : 'Gain', gbp(r.gain), 'strong')}
        ${row(`Allowance left in ${yl}`, `${gbp(r.aeaLeft)} of ${gbp(r.aea)}`)}
        ${row('Taxed at', rateTxt)}
        <div class="sw-row sw-tot"><span>Capital gains tax</span><b class="${r.tax > 0 ? 'neg' : 'pos'}">${gbp(Math.max(0, r.tax))}</b></div>
        <p class="small">${r.tax > 0 ? `Paid through Self Assessment by ${fmtDate(r.due)}.` : r.mustReport ? `No tax, but report it on your Self Assessment: ${r.proceeds > 5000000 ? 'what you sell in the year is over £50,000' : 'gains are over the allowance'}.` : 'Nothing to report unless what you sell in the tax year comes to more than £50,000.'}</p>
      </section>
      <section class="card sw-tip"><b>${tipHead}</b><p class="small">${tip}</p></section>
      <section class="card form"><b>How it's worked out</b>
        <p class="small">HMRC's order: shares bought the same day, then in the next 30 days, then the average cost of the rest (the pool). ${r.aeaUsed ? `Sales already recorded this tax year have used ${gbp(r.aeaUsed)} of the allowance. ` : ''}${r.joint ? 'This account is joint: each of you is taxed on half, with your own allowance, so the tax for the two of you could be lower than shown. ' : ''}If you buy the same share back within 30 days, that purchase is matched to this sale instead, which changes the gain.</p>
        <label><span>Your taxable income in ${yl}, before allowances (for the rate)</span><input inputmode="decimal" value="${incY != null ? (incY / 100).toFixed(0) : ''}" placeholder="${l.settings?.taxBand ? `Using your ${l.settings.taxBand}-rate band` : 'e.g. 48000'}" data-on="change" data-act="taxIncome" data-y="${y}"></label></section>
      <div class="pad buttons sw-btns"><a class="btn" href="#/allowances">Bed and ISA instead?</a><button class="primary" data-act="invNew" data-id="${acc.id}" data-a="sell">Record a sale</button></div>
      <p class="foot pad">Nothing is sold: this is a preview. Rates for England, Wales and Northern Ireland; gains rates are the same in Scotland.</p>`;
  };
  actions.sellAcc = (el) => { ss('acc' + el.dataset.s, el.value); ss('u' + el.dataset.s, 'all'); api.render(); };
  actions.sellUnits = (el) => { const v = parseFloat(String(el.value).replace(/,/g, '')); ss('u' + el.dataset.s, v > 0 ? String(v) : 'all'); api.render(); };
  actions.sellPrice = (el) => { const v = parseFloat(String(el.value).replace(/[£,]/g, '')); ss('price' + el.dataset.s, v > 0 ? String(v) : ''); api.render(); };
  actions.sellQuick = (el) => { ss('u' + el.dataset.s, el.dataset.v); api.render(); };
  actions.sellWhen = (el) => { ss('when', el.dataset.v); api.render(); };
}
