# What your charges cost, how spread out you are, ways of taking your money, and refunds to come
import os
HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', '..', 'docs')
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8904', '-d', DOCS], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
SHOTS = os.environ.get('SHOTS')
async def settle(pg):
    for _ in range(120):
        if not await pg.query_selector('.od-busy'): return True
        await asyncio.sleep(1)
    return False
async def main():
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': 390, 'height': 844})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8904/?demo#/charges'); await asyncio.sleep(1.5)
        t = await pg.inner_text('main')
        for w in ['What your charges cost', 'Your charges this year', 'Account by account', 'SIPP']:
            if w not in t: errs.append(f'charges missing {w}')
        # set the ISA's charge, and a pot's, and see them saved
        isa = await pg.evaluate("window.__mfsStore.ledger.accounts.find(a => a.type === 'isa' && a.name.includes('Shares')).id")
        await pg.fill(f'[data-act=chSet][data-id="{isa}"]', '0.45'); await pg.dispatch_event(f'[data-act=chSet][data-id="{isa}"]', 'change'); await asyncio.sleep(0.5)
        c = await pg.evaluate(f"window.__mfsStore.ledger.settings.penTarget.sources['{isa}'].charge")
        if c != 0.45: errs.append(f'isa charge {c}')
        sipp = await pg.evaluate("window.__mfsStore.ledger.accounts.find(a => a.name === 'SIPP').id")
        await pg.fill(f'[data-act=chSet][data-id="{sipp}"]', '1.1'); await pg.dispatch_event(f'[data-act=chSet][data-id="{sipp}"]', 'change'); await asyncio.sleep(0.5)
        if (await pg.evaluate(f"window.__mfsStore.ledger.accounts.find(a => a.id === '{sipp}').pension.charge")) != 1.1: errs.append('pot charge')
        if 'Where a cheaper fund would help most' not in await pg.inner_text('main'): errs.append('no cheaper tip')
        for _ in range(120):
            if 'Will it last? goes from' in await pg.inner_text('main'): break
            await asyncio.sleep(1)
        else: errs.append('tip odds')
        await pg.click('[data-act=chMode][data-v=plan]'); await asyncio.sleep(0.4)
        if 'over your plan' not in (await pg.inner_text('main')).lower(): errs.append('plan mode')
        if SHOTS: await pg.screenshot(path=f'{SHOTS}/charges.png', full_page=True)
        # spread
        await pg.evaluate("location.hash='#/spread'"); await asyncio.sleep(0.6)
        t = await pg.inner_text('main')
        if 'How spread out you are' not in t or 'Biggest company you own' not in t: errs.append('spread')
        await pg.evaluate("""(() => { const S = window.__mfsStore; S.apply({ type: 'upsertAccount', account: { id: 'hx', name: 'Halifax saver', type: 'savings', institution: 'Halifax', opening: 9000000 } }, { type: 'upsertAccount', account: { id: 'ld', name: 'Lloyds bonus saver', type: 'savings', institution: 'Lloyds Bank', opening: 6000000 } }); })()""")
        await asyncio.sleep(0.6)
        t = await pg.inner_text('main')
        if 'Cash above the protection limit' not in t or 'Lloyds Banking Group' not in t: errs.append('fscs group')
        if SHOTS: await pg.screenshot(path=f'{SHOTS}/spread.png', full_page=True)
        await pg.evaluate("location.hash='#/'"); await asyncio.sleep(0.6)
        if 'Cash above the protection limit' not in await pg.inner_text('main'): errs.append('no spread notice')
        # ways of taking your money
        await pg.evaluate("location.hash='#/odds/ways'"); await asyncio.sleep(0.5)
        if not await settle(pg): errs.append('ways never finished')
        t = await pg.inner_text('main')
        for w in ['How you take your money', 'Your target met every year', 'Typical month', 'Lowest month']:
            if w not in t: errs.append(f'ways missing {w}')
        await pg.click('[data-act=odWay][data-v=pct]'); await asyncio.sleep(0.4)
        await pg.click('[data-act=odWayUse]'); await asyncio.sleep(0.5)
        d = await pg.evaluate("window.__mfsStore.ledger.settings.penTarget.draw")
        if d != {'kind': 'pct', 'pct': 4}: errs.append(f'draw {d}')
        if SHOTS: await settle(pg); await pg.screenshot(path=f'{SHOTS}/ways.png', full_page=True)
        await pg.evaluate("location.hash='#/target'"); await asyncio.sleep(0.8)
        if 'Taking 4% of your pots' not in await pg.inner_text('main'): errs.append('draw note on plan')
        await pg.evaluate("location.hash='#/odds/ways'"); await asyncio.sleep(0.4)
        await pg.click('[data-act=odWay][data-v=target]'); await asyncio.sleep(0.3); await pg.click('[data-act=odWayUse]'); await asyncio.sleep(0.4)
        if (await pg.evaluate("window.__mfsStore.ledger.settings.penTarget.draw")) is not None: errs.append('draw not cleared')
        # refunds
        tid = await pg.evaluate("window.__mfsStore.ledger.transactions.filter(t => t.amount < 0 && !t.to && !t.inv).at(-1).id")
        await pg.evaluate(f"window.__mfsApi ? 0 : 0"); await pg.evaluate("location.hash='#/search'"); await asyncio.sleep(0.4)
        await pg.evaluate(f"document.dispatchEvent(new CustomEvent('x'))")
        await pg.evaluate(f"(window.__mfsOpenTxn || (() => {{}}))('{tid}')"); await asyncio.sleep(0.4)
        if not await pg.query_selector('.rf-btn'):
            # open it through the To look at route instead, which calls openTxn
            await pg.evaluate(f"(() => {{ const S = window.__mfsStore; const t = S.ledger.transactions.find(x => x.id === '{tid}'); S.apply({{ type: 'upsertTxn', txn: {{ ...t, look: true }} }}); location.hash = '#/look'; }})()"); await asyncio.sleep(0.5)
            await pg.click(f'[data-act=lookOpen][data-id="{tid}"]'); await asyncio.sleep(0.5)
        await pg.click('.rf-btn'); await asyncio.sleep(0.4)
        await pg.fill('[name=note]', 'coat'); await pg.click('form button.primary'); await asyncio.sleep(0.5)
        r = await pg.evaluate(f"window.__mfsStore.ledger.transactions.find(x => x.id === '{tid}').refund")
        if not r or not r.get('amount') or r.get('note') != 'coat': errs.append(f'refund {r}')
        await pg.evaluate("location.hash='#/refunds'"); await asyncio.sleep(0.4)
        t = await pg.inner_text('main')
        if 'Waiting' not in t or 'coat' not in t: errs.append('refund list')
        await pg.evaluate(f"""(() => {{ const S = window.__mfsStore; const t = S.ledger.transactions.find(x => x.id === '{tid}'); S.apply({{ type: 'upsertTxn', txn: {{ id: 'rfin', date: new Date().toISOString().slice(0, 10), account: t.account, amount: t.refund.amount, payee: t.payee, memo: '', category: null, to: null }} }}); }})()""")
        await asyncio.sleep(0.5)
        t = await pg.inner_text('main')
        if 'Arrived' not in t or 'Nothing waiting' not in t: errs.append('refund not matched')
        if SHOTS: await pg.screenshot(path=f'{SHOTS}/refunds.png', full_page=True)
        await b.close()
    srv.terminate()
    if errs: print('FAIL', errs); sys.exit(1)
    print('CHARGES, SPREAD, WAYS, REFUNDS OK')
asyncio.run(main())
