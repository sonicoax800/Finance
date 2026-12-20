import ExcelJS from 'exceljs';
import assert from 'node:assert/strict';
import * as L from '../src/ledger.js';
import { readWorkbook, guessMapping, buildAccountImport, buildExport } from '../src/excel.js';
import { MemoryStorage, Store } from '../src/storage.js';

// money/date
assert.equal(L.parseMoney('£1,234.56'), 123456);
assert.equal(L.parseMoney('(12.50)'), -1250);
assert.equal(L.parseMoney('-3'), -300);
assert.equal(L.parseMoney('12.30 DR'), -1230);
assert.equal(L.parseMoney('abc'), null);
assert.equal(L.parseDate('03/02/2024'), '2024-02-03');
assert.equal(L.parseDate('3 Feb 24'), '2024-02-03');
assert.equal(L.parseDate(new Date(Date.UTC(2024,1,3))), '2024-02-03');
assert.equal(L.parseDate(45325), '2024-02-03');
assert.equal(L.addFrequency('2024-01-31','monthly',31), '2024-02-29');
assert.equal(L.addFrequency('2024-02-29','monthly',31), '2024-03-31');
assert.equal(L.addFrequency('2024-12-15','quarterly'), '2025-03-15');

// sample workbook like Mark's
const wb = new ExcelJS.Workbook();
const cur = wb.addWorksheet('Current Account');
cur.addRow(['My current account']);
cur.addRow(['Date','Description','Paid out','Paid in','Balance']);
cur.addRow([new Date(Date.UTC(2024,0,1)),'Salary',null,2500,3500]);
cur.addRow([new Date(Date.UTC(2024,0,2)),'Transfer to ISA',1000,null,2500]);
cur.addRow([new Date(Date.UTC(2024,0,5)),'Tesco',{formula:'40+12.5',result:52.5},null,2447.5]);
cur.addRow([]);
cur.addRow(['note row']);
const isa = wb.addWorksheet('ISA');
isa.addRow(['Date','Details','Amount','Category']);
isa.addRow(['02/01/2024','From current',1000,'']);
isa.addRow(['31/03/2024','Interest',12.34,'Interest']);
const buf = await wb.xlsx.writeBuffer();

const sheets = await readWorkbook(ExcelJS, buf);
assert.equal(sheets.length, 2);
const m1 = guessMapping(sheets[0].rows);
console.log('map1', m1);
assert.equal(m1.headerRow, 1); assert.equal(m1.date,0); assert.equal(m1.payee,1); assert.equal(m1.out,2); assert.equal(m1.in,3); assert.equal(m1.balance,4);
const m2 = guessMapping(sheets[1].rows);
console.log('map2', m2);
assert.equal(m2.amount, 2); assert.equal(m2.category, 3);

const led = L.emptyLedger();
const cats = [];
const look = (n) => { let c = cats.find(x=>x.name===n); if(!c){c={id:L.uid('c'),name:n};cats.push(c);} return c.id; };
const a1 = buildAccountImport(sheets[0].rows, m1, { name:'Current Account', type:'current', openingFromBalance:true }, look);
const a2 = buildAccountImport(sheets[1].rows, m2, { name:'ISA', type:'isa' }, look);
console.log(a1.account, a1.skipped, a1.finalBalanceCheck);
assert.equal(a1.account.opening, 100000);
assert.equal(a1.transactions.length, 3);
assert.equal(a1.skipped.length, 1);
assert.deepEqual(a1.finalBalanceCheck, {sheet:244750, calculated:244750});
let txns = [...a1.transactions, ...a2.transactions];
const pairs = L.findTransferPairs(txns);
assert.equal(pairs.length, 1); assert.ok(pairs[0].likely);
txns = L.mergePair(txns, pairs[0]);
assert.equal(txns.length, 4);
L.applyOp(led, { type:'importBatch', accounts:[a1.account,a2.account], categories:cats, transactions:txns });
assert.equal(L.balanceOf(led, a1.account.id), 244750);
assert.equal(L.balanceOf(led, a2.account.id), 101234);
const reg = L.registerFor(led, a2.account.id);
assert.equal(reg[0].amount, 100000); assert.equal(reg[0].other, a1.account.id);

// schedules
const sched = { id:'s1', template:{account:a1.account.id, amount:-5000, payee:'Gym', category:null, to:null}, freq:'monthly', next:'2024-01-15', anchor:15, auto:true };
L.applyOp(led, { type:'upsertSchedule', schedule: sched });
const ops = L.autoEnterOps(led, '2024-03-20');
assert.equal(ops.length, 3);
for (const o of ops) L.applyOp(led, o);
for (const o of ops) L.applyOp(led, o); // replay is idempotent
assert.equal(led.schedules[0].next, '2024-04-15');
assert.equal(led.transactions.filter(t=>t.scheduleId==='s1').length, 3);
assert.equal(L.findPayee(led,'gym').amount, 5000);

// export
const out = buildExport(ExcelJS, led, '2024-12-31');
await out.xlsx.writeFile('/tmp/export-test.xlsx');
const back = await readWorkbook(ExcelJS, await out.xlsx.writeBuffer());
console.log(back.map(s=>s.name));
console.log(back[1].rows.slice(0,4));

// store conflict merge
const mem = new MemoryStorage(led);
const s1 = new Store(mem), s2 = new Store(mem);
await s1.load(); await s2.load();
await s1.apply({ type:'upsertTxn', txn:{ id:'x1', date:'2024-05-01', account:a1.account.id, amount:-100, payee:'Coffee' } });
await s2.apply({ type:'upsertTxn', txn:{ id:'x2', date:'2024-05-02', account:a1.account.id, amount:-200, payee:'Tea' } });
const final = (await mem.load()).ledger;
assert.ok(final.transactions.some(t=>t.id==='x1') && final.transactions.some(t=>t.id==='x2'));
assert.equal(s2.status, 'saved');
// concurrent applies on one store
await Promise.all([s1.apply({type:'deleteTxn',id:'x1'}), s1.apply({type:'deleteTxn',id:'x2'})]);
assert.equal((await mem.load()).ledger.transactions.some(t=>t.id==='x2'||t.id==='x1'), false);
console.log('ALL OK');
{
const { detectDetails } = await import('../src/excel.js');
const rows = [['Nationwide Building Society'],['Account number:', 12345678, null, 'Sort code', '07-01-16'],['Maturity date', new Date(Date.UTC(2027,2,3))],['Date','Description','Amount']];
console.log(detectDetails(rows, 3).details);
const rows2 = [['Coventry BS 2yr Fix ISA', null, 'Acc no: 99887766', 'Matures: 03/03/2027', 'Rate', 0.0445],['Date','Amount']];
console.log(detectDetails(rows2, 1).details);
// tax report
const T = await import('../src/ledger.js');
const l = T.emptyLedger();
T.applyOp(l,{type:'upsertAccount',account:{id:'s',name:'Saver',type:'savings',opening:0}});
T.applyOp(l,{type:'upsertAccount',account:{id:'i',name:'ISA',type:'isa',opening:0}});
T.applyOp(l,{type:'upsertAccount',account:{id:'c',name:'Cur',type:'current',opening:0}});
T.applyOp(l,{type:'upsertCategory',category:{id:'int',name:'Interest'}});
T.applyOp(l,{type:'upsertCategory',category:{id:'div',name:'Dividends'}});
T.applyOp(l,{type:'upsertTxn',txn:{id:1,date:'2026-05-01',account:'s',amount:1234,category:'int'}});
T.applyOp(l,{type:'upsertTxn',txn:{id:2,date:'2026-05-01',account:'i',amount:999,category:'int'}});
T.applyOp(l,{type:'upsertTxn',txn:{id:3,date:'2026-04-05',account:'s',amount:5000,category:'int'}});
T.applyOp(l,{type:'upsertTxn',txn:{id:4,date:'2026-06-01',account:'c',amount:-500000,to:'i'}});
T.applyOp(l,{type:'upsertTxn',txn:{id:5,date:'2026-06-02',account:'s',amount:700,category:'div'}});
const r = T.taxYearReport(l, 2026);
assert.equal(r.interest, 1234); assert.equal(r.dividend, 700); assert.equal(r.isaSubs, 500000); assert.equal(r.taxFreeIncome, 999);
console.log('nw', T.netWorthSeries(l,'2026-07-10'));
const wb2 = buildExport(ExcelJS, l, '2026-12-20'); await wb2.xlsx.writeBuffer();
console.log('TAX OK');
}
