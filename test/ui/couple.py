# Planning as a couple: hidden until switched on; household, survivor and partner's pensions
import os
HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', '..', 'docs')
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8898', '-d', DOCS], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
async def main():
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': 390, 'height': 844})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8898/?demo#/target'); await asyncio.sleep(1.5)
        if await pg.query_selector('.cp-line'): errs.append('household shows while off')
        await pg.evaluate("location.hash='#/settings'"); await asyncio.sleep(0.6)
        if await pg.query_selector('[data-f=name]'): errs.append('partner fields show while off')
        await pg.click('[data-act=cpOn]'); await asyncio.sleep(0.5)
        await pg.fill('[data-f=name]', 'Sam'); await pg.dispatch_event('[data-f=name]', 'change'); await asyncio.sleep(0.3)
        await pg.fill('[data-f=dob]', '1968-03-14'); await pg.dispatch_event('[data-f=dob]', 'change'); await asyncio.sleep(0.3)
        await pg.fill('[data-f=monthly]', '1200'); await pg.dispatch_event('[data-f=monthly]', 'change'); await asyncio.sleep(0.3)
        c = await pg.evaluate("window.__mfsStore.ledger.settings.couple")
        if not c or c.get('name') != 'Sam' or c.get('monthly') != 120000 or not c.get('on'): errs.append(f'settings {c}')
        # give Sam a pension pot of their own
        await pg.evaluate("""(() => { const S = window.__mfsStore; const id = 'samsipp';
          S.apply({ type: 'upsertAccount', account: { id, name: 'Aviva pot', type: 'pension', opening: 0, taxFree: true, owner: 'partner', pension: { kind: 'dc', status: 'deferred' } } },
                  { type: 'upsertValuation', valuation: { id: 'vsam', account: id, date: '2026-12-01', value: 12000000, note: '' } }); })()""")
        await pg.evaluate("location.hash='#/pensions'"); await asyncio.sleep(0.8)
        t = await pg.inner_text('main')
        if "Sam's pensions" not in t or 'Aviva pot' not in t: errs.append('partner pensions card')
        await pg.evaluate("location.hash='#/target'"); await asyncio.sleep(1)
        if not await pg.query_selector('.cp-line'): errs.append('no household line on plan')
        await pg.evaluate("location.hash='#/couple'"); await asyncio.sleep(1.5)
        t = await pg.inner_text('main')
        for w in ['Your household', 'Household income', 'Year by year', 'If one of you dies', 'If you die first', 'If Sam dies first', 'Will it last? for Sam', 'Inheritance tax, second death']:
            if w not in t: errs.append(f'couple missing {w}')
        await pg.click('[data-act=cpWho][data-v=them]'); await asyncio.sleep(0.6)
        if "Sam's pots and savings" not in await pg.inner_text('main') and 'Your own income' not in await pg.inner_text('main'): errs.append('survivor switch')
        for _ in range(90):
            if 'Working it out' not in await pg.inner_text('main'): break
            await asyncio.sleep(1)
        if (await pg.evaluate('document.documentElement.scrollWidth')) > 390: errs.append('scrolls sideways')
        # account form asks whose it is
        await pg.evaluate("location.hash='#/acct/' + window.__mfsStore.ledger.accounts.find(a => a.type === 'current').id"); await asyncio.sleep(0.6)
        await pg.evaluate("window.__mfsApi?.actions?.editAccount?.({ dataset: {} })")
        # switch off: all gone
        await pg.evaluate("window.__mfsStore.apply({ type: 'setSettings', settings: { couple: { ...window.__mfsStore.ledger.settings.couple, on: false } } })"); await asyncio.sleep(0.3)
        await pg.evaluate("location.hash='#/pensions'"); await asyncio.sleep(0.6)
        if "Sam's pensions" in await pg.inner_text('main'): errs.append('partner card shows while off')
        await b.close()
    print('errors', errs)
try: asyncio.run(main())
finally: srv.terminate()
