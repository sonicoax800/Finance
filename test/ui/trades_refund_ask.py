# Import from your platform (made-up CSV) and "Is this a refund?"
import os
HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', '..', 'docs')
import asyncio, subprocess, sys, tempfile
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8907', '-d', DOCS], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
SHOTS = os.environ.get('SHOTS')
CSV = """Date,Type,Description,Ticker,ISIN,Quantity,Price,Charges,Value
02/12/2026,Buy,Made Up Global Fund Acc,,GB00MADEUP001,120,2.5000,1.50,-301.50
10/12/2026,Dividend,Made Up Global Fund dividend,,GB00MADEUP001,,,,12.40
16/12/2026,Payment in,Subscription,,,,,,500.00
18/12/2026,Buy,Mystery line,,,,,,-40.00
"""
ODD = """When,What,Thing,How many,Each,Total
01/09/2026,Buy,Made Up Fund,10,2.00,-20.00
"""
async def main():
    errs = []
    d = tempfile.mkdtemp()
    f1 = os.path.join(d, 'ajbell-history.csv'); open(f1, 'w').write(CSV)
    f2 = os.path.join(d, 'odd.csv'); open(f2, 'w').write(ODD)
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': 390, 'height': 844})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8907/?demo#/shares'); await asyncio.sleep(1.5)
        await pg.evaluate("window.__mfsStore.apply({ type: 'upsertAccount', account: { id: 'isa9', name: 'Test ISA', type: 'isa', opening: 0 } })")
        await asyncio.sleep(0.3)
        if 'Import from your platform' not in await pg.inner_text('main'): errs.append('no link on Investments')
        await pg.evaluate("location.hash='#/trades'"); await asyncio.sleep(0.5)
        await pg.select_option('[data-act=trAcct]', 'isa9'); await asyncio.sleep(0.3)
        await pg.set_input_files('[data-act=trFile]', f1); await asyncio.sleep(0.8)
        t = await pg.inner_text('main')
        for w in ['AJ Bell', '4 lines read', 'Trades 2', 'Income 1', 'Cash 1', 'new share', 'Check', 'Add 3 lines and 1 new share']:
            if w not in t: errs.append(f'preview missing {w}')
        if SHOTS: await pg.screenshot(path=f'{SHOTS}/trades.png', full_page=True)
        await pg.click('[data-act=trTab][data-v=income]'); await asyncio.sleep(0.3)
        if 'Dividend' not in await pg.inner_text('.tr-list'): errs.append('income tab')
        await pg.click('[data-act=trAdd]'); await asyncio.sleep(0.8)
        n = await pg.evaluate("window.__mfsStore.ledger.transactions.filter(t => t.account === 'isa9').length")
        if n != 3: errs.append(f'added {n}')
        s = await pg.evaluate("window.__mfsStore.ledger.securities.filter(s => s.isin === 'GB00MADEUP001').length")
        if s != 1: errs.append('security not made')
        # again: already in
        await pg.evaluate("location.hash='#/trades'"); await asyncio.sleep(0.5)
        await pg.set_input_files('[data-act=trFile]', f1); await asyncio.sleep(0.8)
        t = await pg.inner_text('main')
        if '3 already in' not in t or 'Add 0 lines' not in t: errs.append('not seen as already in')
        # headings it can't read: pick columns
        await pg.set_input_files('[data-act=trFile]', f2); await asyncio.sleep(0.8)
        if 'Which column is which?' not in await pg.inner_text('main'): errs.append('no column choice')
        for k, v in [('date', '0'), ('type', '1'), ('name', '2'), ('qty', '3'), ('price', '4'), ('amount', '5')]:
            await pg.select_option(f'.tr-map [name={k}]', v)
        await pg.click('[data-act=trMapSave]'); await asyncio.sleep(0.5)
        if '1 line read' not in await pg.inner_text('main'): errs.append('mapping did not read')
        # ---- Is this a refund?
        await pg.evaluate("""(() => { const S = window.__mfsStore, L = S.ledger; const acc = L.accounts.find(a => a.type === 'current').id;
          const d = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
          S.apply({ type: 'upsertTxn', txn: { id: 'pz1', account: acc, date: d(20), amount: -4999, payee: 'Made Up Shoes Ltd', category: null, cleared: true } },
            { type: 'upsertTxn', txn: { id: 'rz1', account: acc, date: d(2), amount: 4999, payee: 'Made Up Shoes refund', category: null, cleared: true } },
            { type: 'upsertTxn', txn: { id: 'pz2', account: acc, date: d(25), amount: -1500, payee: 'Made Up Books', category: null, cleared: true } },
            { type: 'upsertTxn', txn: { id: 'rz2', account: acc, date: d(3), amount: 1500, payee: 'Made Up Books', category: null, cleared: true } },
            { type: 'upsertTxn', txn: { id: 'pz3', account: acc, date: d(30), amount: -800, payee: 'Example Chemist', category: null, cleared: true } },
            { type: 'upsertTxn', txn: { id: 'rz3', account: acc, date: d(1), amount: 800, payee: 'Made Up Online', category: null, cleared: true } },
            { type: 'upsertTxn', txn: { id: 'pz4', account: acc, date: d(30), amount: -800, payee: 'Made Up Online', category: null, cleared: true } }); })()""")
        await pg.evaluate("location.hash='#/'"); await asyncio.sleep(0.6)
        if 'a refund?' not in await pg.inner_text('main'): errs.append('no notice on Accounts')
        await pg.evaluate("location.hash='#/refunds'"); await asyncio.sleep(0.5)
        t = await pg.inner_text('main')
        if 'Is this a refund?' not in t or 'Made Up Shoes' not in t: errs.append('no ask on Refunds')
        if SHOTS: await pg.screenshot(path=f'{SHOTS}/refund_ask.png', full_page=True)
        await pg.click('[data-act=rfYes][data-x=rz1]'); await asyncio.sleep(0.5)
        got = await pg.evaluate("window.__mfsStore.ledger.transactions.find(t => t.id === 'pz1').refund?.got")
        if got != 'rz1': errs.append(f'not linked {got}')
        if 'Arrived' not in await pg.inner_text('main'): errs.append('not arrived')
        await pg.click('[data-act=rfNo][data-x=rz2]'); await asyncio.sleep(0.5)
        if await pg.query_selector('[data-act=rfNo][data-x=rz2]'): errs.append('still asked after No')
        # something else: link rz3 to the chemist payment
        await pg.click('[data-act=rfPick][data-x=rz3]'); await asyncio.sleep(0.4)
        await pg.click('.rf-pick[data-id=pz3]'); await asyncio.sleep(0.5)
        got = await pg.evaluate("window.__mfsStore.ledger.transactions.find(t => t.id === 'pz3').refund?.got")
        if got != 'rz3': errs.append(f'pick not linked {got}')
        sw = await pg.evaluate("document.documentElement.scrollWidth")
        if sw > 390: errs.append(f'sideways scroll {sw}')
        await b.close()
    srv.terminate()
    if errs: print('FAIL', errs); sys.exit(1)
    print('TRADES AND REFUND ASK OK')
asyncio.run(main())
