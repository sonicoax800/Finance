// A large made-up ledger for speed testing: about 15 years and 30,000 transactions.
import { emptyLedger, applyOp, normalize } from './ledger.js';

export function bigLedger(years = 15, seed = 7) {
  let x = seed; const rnd = () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648);
  const L = emptyLedger();
  const A = (a) => applyOp(L, { type: 'upsertAccount', account: { closed: false, opening: 0, currency: 'GBP', ...a } });
  A({ id: 'cur', name: 'Current account', type: 'current', opening: 250000, institution: 'Nationwide' });
  A({ id: 'joint', name: 'Joint account', type: 'current', opening: 100000, institution: 'Lloyds' });
  A({ id: 'cc', name: 'Credit card', type: 'credit', institution: 'Amex' });
  A({ id: 'cc2', name: 'Visa card', type: 'credit', institution: 'Barclaycard' });
  for (let i = 0; i < 6; i++) A({ id: 'sav' + i, name: `Saver ${i + 1}`, type: 'savings', opening: 500000, institution: ['Marcus', 'Chase', 'Zopa', 'Coventry', 'Skipton', 'NS&I'][i] });
  for (let i = 0; i < 3; i++) A({ id: 'isa' + i, name: `ISA ${i + 1}`, type: 'isa', opening: 1000000, taxFree: true });
  A({ id: 'eur', name: 'Euro account', type: 'current', currency: 'EUR', opening: 300000 });
  A({ id: 'sipp', name: 'SIPP', type: 'pension', ras: true, pension: { kind: 'dc', status: 'active', accessDate: '2032-06-01' } });
  const cats = ['Groceries', 'Eating out', 'Fuel', 'Bills: Electricity', 'Bills: Gas', 'Bills: Water', 'Bills: Council tax', 'Insurance', 'Shopping', 'Travel', 'Gifts', 'Home', 'Health', 'Entertainment', 'Salary', 'Interest', 'Dividends', 'Car', 'Clothes', 'Subscriptions'];
  const cid = {};
  cats.forEach((n, i) => { cid[n] = 'c' + i; applyOp(L, { type: 'upsertCategory', category: { id: 'c' + i, name: n, tax: n === 'Interest' ? 'interest' : n === 'Dividends' ? 'dividend' : undefined } }); });
  const shops = { Groceries: ['Tesco', 'Sainsbury’s', 'Waitrose', 'Aldi', 'Lidl', 'Co-op'], 'Eating out': ['Pizza Express', 'Nando’s', 'Pret A Manger', 'Costa', 'The Red Lion'], Fuel: ['Shell', 'BP', 'Esso'], Shopping: ['Amazon', 'John Lewis', 'Argos', 'eBay'], Travel: ['Trainline', 'British Airways', 'easyJet', 'Uber'], Entertainment: ['Netflix', 'Odeon', 'Spotify'], Home: ['B&Q', 'IKEA', 'Screwfix'], Health: ['Boots', 'Superdrug'], Clothes: ['M&S', 'Next', 'Uniqlo'], Car: ['Halfords', 'Kwik Fit'] };
  const txns = [];
  let n = 0;
  const T = (t) => txns.push({ id: 'b' + (++n), to: null, memo: '', cleared: true, ...t });
  const start = new Date(Date.UTC(2026 - years, 0, 1));
  const days = years * 365;
  for (let d = 0; d < days; d++) {
    const dt = new Date(start.getTime() + d * 86400000).toISOString().slice(0, 10);
    const day = +dt.slice(8, 10);
    if (day === 25) T({ date: dt, account: 'cur', amount: 320000 + Math.round(rnd() * 20000), payee: 'Employer Ltd', category: cid.Salary });
    if (day === 1) { T({ date: dt, account: 'cur', amount: -12000, payee: 'British Gas', category: cid['Bills: Gas'] }); T({ date: dt, account: 'cur', amount: -4500, payee: 'Wessex Water', category: cid['Bills: Water'] }); T({ date: dt, account: 'cur', amount: -18500, payee: 'Council tax', category: cid['Bills: Council tax'] }); T({ date: dt, account: 'cur', amount: -50000, to: 'sav' + (d % 6), payee: 'Monthly saving' }); T({ date: dt, account: 'cur', amount: -40000, to: 'sipp', payee: 'SIPP contribution' }); }
    if (day === 15) { T({ date: dt, account: 'cur', amount: -1099, payee: 'Netflix', category: cid.Entertainment }); T({ date: dt, account: 'cur', amount: -9500, payee: 'Octopus Energy', category: cid['Bills: Electricity'] }); }
    if (day === 28) { for (let i = 0; i < 6; i++) T({ date: dt, account: 'sav' + i, amount: Math.round(800 + rnd() * 2500), payee: 'Interest', category: cid.Interest }); T({ date: dt, account: 'cc', amount: -0, payee: 'Card payment', to: null, category: null }); }
    // daily spending on cards and current account
    const k = 3 + Math.floor(rnd() * 4);
    for (let i = 0; i < k; i++) {
      const cat = Object.keys(shops)[Math.floor(rnd() * Object.keys(shops).length)];
      const payee = shops[cat][Math.floor(rnd() * shops[cat].length)];
      const acct = ['cur', 'cc', 'cc2', 'joint'][Math.floor(rnd() * 4)];
      T({ date: dt, account: acct, amount: -Math.round(200 + rnd() * (cat === 'Travel' ? 30000 : 8000)), payee, category: cid[cat], cleared: rnd() > 0.1 });
    }
    if (rnd() < 0.03) T({ date: dt, account: 'eur', amount: -Math.round(1000 + rnd() * 8000), payee: 'Mercadona', category: cid.Groceries });
  }
  // remove empty card-payment placeholders
  L.transactions = txns.filter((t) => t.amount !== 0);
  L.seq = n;
  for (let y = 2026 - years; y <= 2026; y++) applyOp(L, { type: 'upsertValuation', valuation: { id: 'pv' + y, account: 'sipp', date: `${y}-06-30`, value: 2000000 + (y - 2026 + years) * 1800000 } });
  applyOp(L, { type: 'setSettings', settings: { dob: '1970-05-12' } });
  return normalize(L);
}
