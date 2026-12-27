# A credit card PDF statement (made-up data, laid out like an Amex bill): only the transaction
# table is read, the lines are checked against the summary, and the payment from the current
# account is found and linked as a transfer.
import os, tempfile
HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', '..', 'docs')
FIX = os.path.join(HERE, '..', 'fixtures')
TMP = tempfile.gettempdir()
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8853', '-d', DOCS], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

async def run(b, errs, pay, pick=None, decoys=()):
    pg = await b.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
    await pg.goto('http://localhost:8853/?demo#/'); await asyncio.sleep(0.8)
    await pg.evaluate('(d) => { window.__decoys = d; }', list(decoys))
    await pg.evaluate("""(pay) => { const s = window.__mfsStore;
      s.apply({ type: 'upsertTxn', txn: { id: 'oldpay', date: '2026-11-22', account: 'cur', amount: -50000, payee: 'AMEX PAYMENT', category: s.ledger.categories[0].id } });
      const later = s.ledger.transactions.filter((t) => t.to === 'cc' && t.date > '2026-11-28').map((t) => t.id);
      if (later.length) s.apply({ type: 'bulkDelete', ids: later });
      for (const d of window.__decoys || []) s.apply({ type: 'upsertTxn', txn: d });
      if (pay) s.apply({ type: 'upsertTxn', txn: { id: 'billpay', date: '2026-12-23', account: 'cur', amount: -pay, payee: 'AMERICAN EXP 0051', category: s.ledger.categories[0].id } }); }""", pay)
    await pg.evaluate("location.hash='#/bank'"); await asyncio.sleep(0.4)
    await pg.select_option('#bankAcct', 'cc')
    await pg.set_input_files('input[data-act=bankFile]', os.path.join(FIX, 'card_statement.pdf'))
    await pg.wait_for_selector('.bill', timeout=20000); await asyncio.sleep(0.3)
    bill = await pg.inner_text('.bill')
    rows = await pg.evaluate("[...document.querySelectorAll('.bank-row.ocr')].map(r => [...r.querySelectorAll('input:not([type=checkbox])')].map(i => i.value).join(' | ') + (r.querySelector('.warn') ? ' CHECK' : '') + (r.querySelector('.match') ? ' PAIR' : ''))")
    if pick: await pg.check(f'input[name=billPick][value={pick}]')
    await pg.screenshot(path=os.path.join(TMP, f'card_{pay}.png'), full_page=True)
    await pg.click('[data-act=bankGo]'); await asyncio.sleep(0.6)
    after = await pg.evaluate("""() => { const t = window.__mfsStore.ledger.transactions; const f = (id) => t.find(x => x.id === id);
      return { bill: f('billpay') && [f('billpay').amount, f('billpay').to], old: !!f('oldpay'), added: t.filter(x => x.to === 'cc' && x.date === '2026-12-23').map(x => [x.account, x.amount]) }; }""")
    await pg.close()
    return bill, rows, after

async def main():
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        # decoys: the right amount but the wrong name, the right name but the wrong amount, and from a savings account
        decoys = [{'id': 'd1', 'date': '2026-12-22', 'account': 'cur', 'amount': -49000, 'payee': 'Tesco'},
                  {'id': 'd2', 'date': '2026-12-23', 'account': 'cur', 'amount': -45000, 'payee': 'AMERICAN EXP 0051'},
                  {'id': 'd3', 'date': '2026-12-23', 'account': 'sav', 'amount': -49000, 'payee': 'AMERICAN EXP 0051'}]
        bill, rows, after = await run(b, errs, 49000, decoys=decoys)
        print(bill.replace('\n', ' / ')); print('\n'.join(rows)); print(after)
        if len(rows) != 6: errs.append(f'{len(rows)} rows, expected 6')
        if any('CHECK' in r for r in rows): errs.append('directions still marked check')
        if 'add up to the statement' not in bill: errs.append('totals not confirmed')
        if not rows[0].endswith('PAIR'): errs.append('payment received not paired with the current account')
        if after['bill'] != [-49000, 'cc']: errs.append('bill payment not linked: ' + str(after['bill']))
        if after['old']: errs.append('old payment not replaced by the transfer')
        # a miskeyed payment (named after the card, wrong amount) is offered for correction
        bill, rows, after = await run(b, errs, 49900, 'linkFix', decoys[:1])
        print(bill.replace('\n', ' / ')); print(after)
        if 'but the bill is £490.00' not in bill: errs.append('mismatch not shown')
        if after['bill'] != [-49000, 'cc']: errs.append('miskeyed payment not fixed: ' + str(after['bill']))
        # only the decoys: nothing matches, so offer to add the payment
        bill, rows, after = await run(b, errs, 0, 'leave', decoys)
        print(bill.replace('\n', ' / ')); print(after)
        if 'but the bill is £490.00' not in bill or '450.00' not in bill: errs.append('the wrong-amount Amex payment should be offered as a mismatch')
        if after['added']: errs.append('nothing should change: ' + str(after['added']))
        # no Amex-named payment at all: offer to add one
        bill, rows, after = await run(b, errs, 0, 'add', [decoys[0], decoys[2]])
        print(bill.replace('\n', ' / ')); print(after)
        if 'No payment of £490.00' not in bill: errs.append('a decoy was matched')
        if after['added'] != [['cur', -49000]]: errs.append('payment not added: ' + str(after['added']))
        await b.close()
    print('errors', errs)
asyncio.run(main()); srv.kill()
