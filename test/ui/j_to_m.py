# If you sold, fund holdings file, history of a transaction, renewals
import os
HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', '..', 'docs')
import asyncio, subprocess, sys, tempfile
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8908', '-d', DOCS], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
SHOTS = os.environ.get('SHOTS')
HOLD = """Made Up UK ETF
Fund Holdings as of,"Oct 01, 2026"

Ticker,Name,Sector,Asset Class,Market Value,Weight (%),Location
"AAA","EXAMPLE BANK","Financials","Equity","1","60.00","United Kingdom"
"BBB","SAMPLE TECH","Information Technology","Equity","1","39.00","United States"
"""
async def text(pg): return await pg.inner_text('main')
async def main():
    errs = []
    d = tempfile.mkdtemp(); hf = os.path.join(d, 'holdings.csv'); open(hf, 'w').write(HOLD)
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': 390, 'height': 844})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8908/?demo#/shares'); await asyncio.sleep(1.5)
        await pg.evaluate("""(() => { const S = window.__mfsStore; const t = new Date().toISOString().slice(0, 10);
          S.apply({ type: 'upsertAccount', account: { id: 'gia', name: 'Dealing', type: 'investment', opening: 0 } },
            { type: 'upsertSecurity', security: { id: 'sx', name: 'Made Up World', ticker: 'MUW', kind: 'etf' } },
            { type: 'upsertTxn', txn: { id: 'b1', account: 'gia', date: '2024-05-01', amount: -9600000, payee: 'Made Up World', cleared: true, inv: { action: 'buy', security: 'sx', units: 1200, price: 80 } } },
            { type: 'setPrices', prices: [{ security: 'sx', date: t, price: 100 }] }, { type: 'setSettings', settings: { taxBand: 'higher' } }); })()""")
        # ---- J
        await pg.evaluate("location.hash='#/security/sx'"); await asyncio.sleep(0.5)
        await pg.click('.sw-open'); await asyncio.sleep(0.5)
        t = await text(pg)
        for w in ['If you sold', 'You hold 1,200', 'Capital gains tax', 'Allowance left', 'How it\'s worked out']:
            if w not in t: errs.append(f'sell missing {w}')
        await pg.fill('[data-act=sellUnits]', '250'); await pg.dispatch_event('[data-act=sellUnits]', 'change'); await asyncio.sleep(0.4)
        t = await text(pg)
        if '£25,000' not in t or '£5,000' not in t: errs.append('sell figures')
        await pg.click('[data-act=sellWhen][data-v=later]'); await asyncio.sleep(0.4)
        if '£3,000 of £3,000' not in await text(pg): errs.append('next year allowance')
        if SHOTS: await pg.screenshot(path=f'{SHOTS}/sell.png', full_page=True)
        # ---- K
        await pg.evaluate("location.hash='#/funds'"); await asyncio.sleep(0.6)
        await pg.evaluate("window.__mfsStore.apply({ type: 'upsertSecurity', security: { ...window.__mfsStore.ledger.securities.find(s => s.id === 'sx'), look: { holdings: [{ name: 'Old', pct: 5 }], date: '2026-01-01', source: 'typed' } } })")
        await asyncio.sleep(0.4)
        if 'Due an update' not in await text(pg): errs.append('no stale section')
        await pg.evaluate("location.hash='#/'"); await asyncio.sleep(0.5)
        if 'over 3 months old' not in await text(pg): errs.append('no stale notice')
        await pg.evaluate("location.hash='#/funds'"); await asyncio.sleep(0.5)
        await pg.click('[data-act=fundLook][data-id=sx]'); await asyncio.sleep(0.4)
        await pg.set_input_files('[data-file]', hf); await asyncio.sleep(1)
        lk = await pg.evaluate("window.__mfsStore.ledger.securities.find(s => s.id === 'sx').look")
        if not lk or lk.get('source') != 'file' or lk.get('date') != '2026-10-01' or len(lk.get('holdings', [])) != 2: errs.append(f'file look {lk}')
        t = await text(pg)
        if 'EXAMPLE BANK' not in t and 'Example Bank' not in t: errs.append('look-through not showing file holdings')
        if SHOTS: await pg.screenshot(path=f'{SHOTS}/funds.png', full_page=True)
        # ---- L
        tid = await pg.evaluate("(() => { const L = window.__mfsStore.ledger; const t = L.transactions.find(x => !x.inv && x.amount < 0 && !x.to && !x.splits); window.__mfsStore.apply({ type: 'upsertTxn', txn: { ...t, amount: t.amount - 1234, memo: 'Edited in test' } }); return t.id; })()")
        await pg.evaluate(f"location.hash='#/history/t~{tid}'"); await asyncio.sleep(0.5)
        t = await text(pg)
        if 'Amount:' not in t or 'Memo:' not in t: errs.append('history detail')
        if SHOTS: await pg.screenshot(path=f'{SHOTS}/history.png', full_page=True)
        pg.once('dialog', lambda dl: asyncio.ensure_future(dl.accept()))
        await pg.click('[data-act=hiUndo]'); await asyncio.sleep(0.6)
        memo = await pg.evaluate(f"window.__mfsStore.ledger.transactions.find(t => t.id === '{tid}').memo || ''")
        if memo == 'Edited in test': errs.append('change back failed')
        await pg.evaluate(f"window.__mfsStore.apply({{ type: 'deleteTxn', id: '{tid}' }})")
        await pg.evaluate("location.hash='#/deleted'"); await asyncio.sleep(0.5)
        await pg.click(f'[data-act=hiRestore][data-id="{tid}"]'); await asyncio.sleep(0.5)
        if not await pg.evaluate(f"window.__mfsStore.ledger.transactions.some(t => t.id === '{tid}')"): errs.append('put back failed')
        # ---- M
        await pg.evaluate("""(() => { const S = window.__mfsStore, L = S.ledger; const acc = L.accounts.find(a => a.type === 'current').id;
          const d = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
          S.apply({ type: 'upsertTxn', txn: { id: 'ci1', account: acc, date: d(-350), amount: -61200, payee: 'Made Up Insure', cleared: true } },
            { type: 'upsertTxn', txn: { id: 'ci0', account: acc, date: d(-715), amount: -54000, payee: 'Made Up Insure', cleared: true } },
            { type: 'setSettings', settings: { renewals: [{ id: 'r1', name: 'Car insurance', provider: 'Made Up Insure', renew: d(14), every: 12 }] } }); })()""")
        await pg.evaluate("location.hash='#/'"); await asyncio.sleep(0.5)
        if 'Car insurance renews in 14 days' not in await text(pg): errs.append('no renewal notice')
        await pg.evaluate("location.hash='#/renewals'"); await asyncio.sleep(0.5)
        t = await text(pg)
        for w in ['Car insurance', '£612', 'Up 13%', 'in 14 days']:
            if w not in t: errs.append(f'renewals missing {w}')
        if SHOTS: await pg.screenshot(path=f'{SHOTS}/renewals.png', full_page=True)
        await pg.click('[data-act=rnOpen][data-k="r:r1"]'); await asyncio.sleep(0.4)
        await pg.click('[data-re]'); await asyncio.sleep(0.4)
        await pg.fill('form [name=cost]', '580'); await pg.click('form button.primary'); await asyncio.sleep(0.5)
        r = await pg.evaluate("window.__mfsStore.ledger.settings.renewals[0]")
        if r['cost'] != 58000: errs.append(f'renewed {r}')
        await pg.click('[data-act=rnTab][data-v=done]'); await asyncio.sleep(0.3)
        if 'Renewed' not in await text(pg) or 'Down £32' not in await text(pg): errs.append('done tab')
        await pg.click('[data-act=rnTab][data-v=soon]'); await asyncio.sleep(0.2)
        await pg.click('[data-act=rnAdd]'); await asyncio.sleep(0.3)
        await pg.fill('form [name=name]', 'Broadband'); await pg.fill('form [name=provider]', 'Example Net'); await pg.click('form button.primary'); await asyncio.sleep(0.4)
        if 'Broadband' not in await text(pg): errs.append('add renewal')
        sw = await pg.evaluate("document.documentElement.scrollWidth")
        if sw > 390: errs.append(f'sideways {sw}')
        await b.close()
    srv.terminate()
    if errs: print('FAIL', errs); sys.exit(1)
    print('J TO M OK')
asyncio.run(main())
