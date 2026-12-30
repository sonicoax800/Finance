// Planning as a couple: the Settings switch, whose each account is, and the household screen (#/couple).
// Nothing here shows unless the switch is on.
import { todayISO, fmtDate, parseMoney, toBase, currencyOf } from './ledger.js';
import { coupleOn, coupleSettings, partnerName, OWNERS, ownerOf, household, survivor, partnerAssets } from './couple.js';
import { pensionAccounts, kindOf } from './pension.js';
import { valueOf } from './invest.js';
import { iht } from './taxplan.js';

export function installCouple(api) {
  const { esc, views, actions } = api;
  const L = () => api.store.ledger;
  const gbp = (p) => '£' + Math.round((p || 0) / 100).toLocaleString('en-GB');
  const dob = () => L().settings?.dob || null;
  const save = (patch) => api.store.apply({ type: 'setSettings', settings: { couple: { ...coupleSettings(L()), ...patch } } });

  // ---------- whose an account is (in the account and pension forms)
  api.ownerField = (a) => !coupleOn(L()) ? '' : `<label><span>Whose is it?</span><select name="owner">${Object.entries(OWNERS).map(([k, v]) => `<option value="${k}" ${ownerOf(a) === k ? 'selected' : ''}>${k === 'partner' ? esc(partnerName(L())) : v}</option>`).join('')}</select></label>`;
  api.ownerValue = (form, a) => { if (!form.owner) return a.owner; const v = form.owner.value; return v === 'me' ? undefined : v; };
  api.ownerTag = (a) => (coupleOn(L()) && a.owner ? `<small class="cp-tag">${a.owner === 'joint' ? 'Joint' : esc(partnerName(L()))}</small>` : '');

  // ---------- Settings
  api.settingsSections.unshift(() => {
    const c = coupleSettings(L()), on = coupleOn(L());
    return `<section class="card cp-set"><div class="cp-row"><div><h2>Plan as a couple</h2><p class="foot">Adds a partner's pensions, State Pension, tax and what happens if one of you dies. Off hides all of it.</p></div>
      <button role="switch" aria-checked="${on}" class="od-switch ${on ? 'on' : ''}" data-act="cpOn" aria-label="Plan as a couple"><i></i></button></div>
      ${on ? `<div class="wf-grid">
        <label><span>Partner's name</span><input data-on="change" data-act="cpSet" data-f="name" value="${esc(c.name || '')}" placeholder="e.g. Sam" autocomplete="off"></label>
        <label><span>Their date of birth</span><input type="date" data-on="change" data-act="cpSet" data-f="dob" value="${esc(c.dob || '')}"></label>
        <label><span>Their income from their own plan, a month after tax</span><span class="wf-in">£<input inputmode="decimal" data-on="change" data-act="cpSet" data-f="monthly" data-money="1" value="${c.monthly ? (c.monthly / 100).toFixed(0) : ''}" placeholder="0"></span></label>
        <label><span>Age they retire</span><input inputmode="numeric" data-on="change" data-act="cpSet" data-f="retireAge" value="${esc(c.retireAge ?? '')}" placeholder="66"></label>
      </div>
      <label class="check"><input type="checkbox" data-on="change" data-act="cpMarried" ${c.married !== false ? 'checked' : ''}> Married or civil partners (for inheritance tax and pensions)</label>
      <p class="foot">Each account's Edit now asks whose it is: yours, ${esc(partnerName(L()))}'s or joint. Add ${esc(partnerName(L()))}'s pensions and State Pension on Retirement › Pensions and choose them as the owner. Joint accounts count half each for tax.</p>
      <p><a class="link" href="#/couple">See the household plan ›</a></p>` : ''}</section>`;
  });
  actions.cpOn = () => { const on = !coupleOn(L()); save({ on }); api.toast(on ? 'Planning as a couple: on' : 'Planning as a couple: off'); };
  actions.cpMarried = (el) => save({ married: el.checked });
  actions.cpSet = (el) => {
    const f = el.dataset.f;
    let v = el.value.trim();
    if (el.dataset.money) v = Math.max(0, Math.round(parseMoney(v) || 0));
    else if (f === 'retireAge') v = v ? Math.max(50, Math.min(80, parseInt(v, 10) || 0)) || null : null;
    save({ [f]: v || (f === 'monthly' ? 0 : null) });
  };

  // ---------- a line on Retirement › Plan, and the partner's pensions on the Pensions tab
  api.coupleLine = () => {
    if (!coupleOn(L()) || !dob()) return '';
    const H = household(L(), todayISO(), dob());
    const first = H.years?.find((x) => x.rMe.frac > 0.5) || H.years?.[0];
    return `<a class="card link-card cp-line" href="#/couple"><span><b>Household: ${first ? gbp(first.total) : '—'} a month</b><small>You ${first ? gbp(first.me) : '—'}, ${esc(H.name)} ${first ? gbp(first.them) : '—'}, in ${first?.label || ''}. If one of you dies, and tax between you</small></span><span class="chev">›</span></a>`;
  };
  api.partnerPensions = () => {
    if (!coupleOn(L())) return '';
    const l = L(), today = todayISO(), list = pensionAccounts(l, { partner: true });
    const name = partnerName(l);
    return `<section class="card cp-pens"><h2>${esc(name)}'s pensions</h2>
      ${list.length ? `<ul class="list">${list.map((a) => `<li><a class="row" href="#/pension/${a.id}"><span>${esc(a.name)}<small class="msub">${kindOf(a) === 'db' ? 'Final salary' : kindOf(a) === 'state' ? 'State Pension' : 'Pot'}</small></span><span>${kindOf(a) === 'dc' ? gbp(toBase(l, valueOf(l, a.id, today), currencyOf(l, a.id))) : ''} ›</span></a></li>`).join('')}</ul>`
        : `<p class="small">None yet. Add ${esc(name)}'s pots, final salary pensions and State Pension here.</p>`}
      <div class="buttons"><button data-act="penNewFor" data-owner="partner">Add ${esc(name)}'s pension</button>${list.some((a) => kindOf(a) === 'state') ? '' : `<button data-act="stateNew" data-owner="partner">Add ${esc(name)}'s State Pension</button>`}</div>
      ${coupleSettings(l).dob ? '' : `<p class="small bill-warn">Add ${esc(name)}'s date of birth in Settings to plan their income.</p>`}</section>`;
  };

  // ---------- the household screen
  views.couple = () => {
    const l = L(), today = todayISO(), d = dob();
    const head = `<header><a href="#/target" class="back">‹ Plan</a><a class="link" href="#/help/couple">Help</a></header><h1 class="pad">Your household</h1>`;
    if (!coupleOn(l)) return `${head}<section class="card al-first"><p class="small">Turn on “Plan as a couple” in Settings to plan with a partner.</p><p><a class="btn" href="#/settings">Settings</a></p></section>`;
    if (!d) return `${head}<section class="card al-first"><p class="small">Add your own date of birth on Retirement › Pensions first.</p></section>`;
    const H = household(l, today, d), name = H.name;
    if (H.needPartnerDob) return `${head}<section class="card al-first"><p class="small">Add ${esc(name)}'s date of birth in Settings › Plan as a couple.</p><p><a class="btn" href="#/settings">Settings</a></p></section>`;
    const first = H.years.find((x) => x.rMe.frac > 0.5) || H.years[0];
    const who = sessionStorage.getItem('cpWho') === 'them' ? 'them' : 'me';
    const myAge = first?.age ?? 67, theirAge = first?.theirAge ?? 67;
    const at = +sessionStorage.getItem('cpAge') || 85;
    const S = survivor(l, today, d, H, who, at);
    const O = api.partnerOdds ? api.partnerOdds() : null;
    const pa = partnerAssets(l, today);
    const est = l.settings?.estate?.couple || {};
    const I = coupleSettings(l).married !== false ? iht(l, today, { couple: true, partnerEstate: (est.partner || 0) + pa.total, partnerHome: (est.partnerHome || 0) + pa.home }) : null;
    const tab = (k, t) => `<button role="tab" aria-selected="${who === k}" class="${who === k ? 'on' : ''}" data-act="cpWho" data-v="${k}">${t}</button>`;
    const nm = esc(name);
    return `${head}
      <section class="card al-first cp-top">
        <small>Household income in ${esc(first.label)}, after both your taxes, in today's money</small>
        <div class="cp-big">${gbp(first.total)} <small>a month</small></div>
        <div class="cp-two"><div><small>You</small><b>${gbp(first.me)}</b><small>age ${myAge}</small></div><div><small>${nm}</small><b>${gbp(first.them)}</b><small>age ${theirAge ?? '—'}</small></div></div>
        ${H.tip ? `<p class="cp-tip">In ${esc(H.tip.label)}, ${H.tip.from === 'me' ? `taking ${gbp(H.tip.amount)} more from ${nm}'s pot and the same less from yours` : `taking ${gbp(H.tip.amount)} more from your pot and the same less from ${nm}'s`} keeps you both basic-rate: about ${gbp(H.tip.saving)} less tax that year.</p>` : ''}
      </section>
      <section class="card"><h2>Year by year</h2><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Year</th><th>You</th><th>${nm}</th><th>Together</th></tr></thead><tbody>
        ${H.years.filter((x, i) => i < 3 || x.y % 5 === 0).map((x) => `<tr><td>${x.label}<small>${x.age}${x.theirAge != null ? ` / ${x.theirAge}` : ''}</small></td><td>${gbp(x.me)}</td><td>${gbp(x.them)}</td><td><b>${gbp(x.total)}</b></td></tr>`).join('')}
      </tbody></table></div><p class="foot">A month, in today's money. Ages: you / ${nm}. ${nm}'s plan uses their own pensions and accounts, and the income set in Settings.</p></section>
      <h2 class="pad al-h">If one of you dies</h2>
      <div class="seg rt-tabs" role="tablist" aria-label="Who dies first">${tab('me', 'If you die first')}${tab('them', `If ${nm} dies first`)}</div>
      <section class="card">
        <label class="ip-field"><span>${who === 'me' ? 'At your age' : `At ${nm}'s age`}</span><input inputmode="numeric" data-on="change" data-act="cpAge" value="${at}"></label>
        ${S ? `<small>${who === 'me' ? nm + "'s" : 'Your'} income afterwards, in ${esc(S.label)}</small>
        <div class="cp-big">${gbp(S.after)} <small>a month, before tax</small></div>
        <ul class="cp-lines">
          <li><span>${who === 'me' ? nm + "'s" : 'Your'} own income</span><b>${gbp(S.own)}</b></li>
          ${S.spouseDb ? `<li><span>${S.spousePct}% of ${who === 'me' ? 'your' : nm + "'s"} final salary pension</span><b>${gbp(S.spouseDb)}</b></li>` : ''}
          ${S.passed ? `<li><span>${who === 'me' ? 'Your' : nm + "'s"} pots and savings (${gbp(S.left)}), spread over ${S.yearsLeft} years</span><b>${gbp(S.passed)}</b></li>` : ''}
        </ul>
        <p class="small">Down from ${gbp(S.before)} together. The State Pension of the one who dies usually stops. Pots inherited before 75 are tax-free to take; after 75 they're taxed as income.${S.married ? '' : ' Unmarried partners don\'t usually get a final salary spouse\'s pension unless the scheme says so; check yours.'}</p>` : '<p class="small">Your plan doesn\'t reach that age.</p>'}
      </section>
      <section class="card"><div class="cp-row"><b>Will it last? for ${nm}</b><b>${!O ? '…' : O.error || O.needDob ? '—' : `${O.pct}%`}</b></div>
        <p class="small">${!O ? 'Working it out…' : O.error ? esc(O.error) : O.needDob ? `Add ${nm}'s date of birth.` : `${nm}'s own plan lasts to ${O.age} in ${O.pct} of 100 futures. Yours is on <a href="#/odds">Will it last?</a>.`}</p></section>
      ${I ? `<section class="card"><div class="cp-row"><b>Inheritance tax, second death</b><b>${gbp(I.couple.tax)}</b></div>
        <p class="small">Both estates together, ${gbp(I.couple.both)}, with two nil-rate bands${I.couple.rnrb ? ' and two residence bands' : ''}: ${gbp(I.couple.bands)} before tax is due. Pension pots count from 6 April 2027. More on <a href="#/gifts">Inheritance tax and gifts</a>.</p></section>` : ''}
      <p class="foot pad">${nm}'s accounts and pensions are those marked as theirs; joint accounts count half each for tax. A guide, not advice.</p>`;
  };
  actions.cpWho = (el) => { sessionStorage.setItem('cpWho', el.dataset.v); api.render(); };
  actions.cpAge = (el) => { const v = parseInt(el.value, 10); if (v >= 55 && v <= 110) sessionStorage.setItem('cpAge', v); api.render(); };
  void fmtDate;
}
