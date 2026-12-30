# Money coming in, selling a property, delaying the State Pension, and the living standards
import os
HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', '..', 'docs')
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8905', '-d', DOCS], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
SHOTS = os.environ.get('SHOTS')
async def until(pg, text, secs=150):
    for _ in range(secs):
        if text in await pg.inner_text('main'): return True
        await asyncio.sleep(1)
    return False
async def main():
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': 390, 'height': 844})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8905/?demo#/oneoffs'); await asyncio.sleep(1.5)
        await pg.evaluate("""(() => { const S = window.__mfsStore;
          S.apply({ type: 'upsertAccount', account: { id: 'flatm', name: 'Flat mortgage', type: 'loan', opening: -4800000 } },
            { type: 'upsertAccount', account: { id: 'flat', name: 'Flat, Leeds', type: 'property', opening: 0, owner: 'joint', property: { mortgage: 'flatm' } } },
            { type: 'upsertValuation', valuation: { id: 'vf', account: 'flat', date: '2026-12-01', value: 28500000, note: '' } },
            { type: 'setSettings', settings: { couple: { on: true, name: 'Sam', dob: '1968-03-14', monthly: 120000, income: 1800000 } } }); })()""")
        await asyncio.sleep(0.6)
        t = await pg.inner_text('main')
        if 'Money coming in' not in t: errs.append('no money in section')
        await pg.click('[data-act=miEdit][data-kind=sale]'); await asyncio.sleep(0.5)
        await pg.select_option('[name=property]', 'flat'); await pg.dispatch_event('[name=property]', 'change')
        if 'jointly' not in await pg.inner_text('.mi-own'): errs.append('owner line')
        await pg.fill('[name=date]', '2027-03-20'); await pg.fill('[name=costs]', '6500'); await pg.fill('[name=bought]', '160000'); await pg.fill('[name=improve]', '12000'); await pg.fill('[name=run]', '2400')
        await pg.click('form button.primary'); await asyncio.sleep(0.8)
        if not (await pg.evaluate("location.hash")).startswith('#/sale/'): errs.append('not on sale screen')
        t = await pg.inner_text('main')
        for w in ['Sale price', 'Mortgage to pay off', 'Capital gains tax: you', 'Capital gains tax: Sam', 'You keep', '60 days']:
            if w not in t: errs.append(f'sale missing {w}')
        if '6 April' not in t: errs.append('no tax year tip')
        m = await pg.evaluate("window.__mfsStore.ledger.settings.penTarget.moneyIn[0]")
        if m['kind'] != 'sale' or m['bought'] != 16000000 or m['run'] != 240000: errs.append(f'saved {m}')
        if not await until(pg, '% →'): errs.append('sale odds')
        if SHOTS: await pg.screenshot(path=f'{SHOTS}/sale.png', full_page=True)
        # plain money in
        await pg.evaluate("location.hash='#/oneoffs'"); await asyncio.sleep(0.5)
        await pg.click('button[data-act=miEdit]:not([data-kind])'); await asyncio.sleep(0.4)
        await pg.fill('[name=name]', 'Inheritance'); await pg.fill('[name=amount]', '50000'); await pg.fill('[name=date]', '2028-06-01')
        await pg.click('form button.primary'); await asyncio.sleep(0.6)
        if 'Inheritance' not in await pg.inner_text('main'): errs.append('money in not listed')
        if SHOTS: await pg.screenshot(path=f'{SHOTS}/oneoffs.png', full_page=True)
        # delaying the State Pension
        await pg.evaluate("location.hash='#/odds/defer'"); await asyncio.sleep(0.5)
        await pg.click('[data-act=dfPick][data-v="2"]'); await asyncio.sleep(0.3)
        t = await pg.inner_text('main')
        for w in ['Delay your State Pension?', 'You give up', 'Pays back by', 'chance you reach it']:
            if w not in t: errs.append(f'defer missing {w}')
        if not await until(pg, 'as long as you live', 5): errs.append('defer odds label')
        for _ in range(200):
            if not await pg.query_selector('.od-busy'): break
            await asyncio.sleep(1)
        await pg.click('[data-act=dfKeep]'); await asyncio.sleep(0.5)
        if (await pg.evaluate("window.__mfsStore.ledger.settings.penTarget.defer")) != 2: errs.append('defer not kept')
        if SHOTS: await pg.screenshot(path=f'{SHOTS}/defer.png', full_page=True)
        # living standards
        await pg.evaluate("location.hash='#/target/standards'"); await asyncio.sleep(0.5)
        t = await pg.inner_text('main')
        for w in ['How your target compares', 'Comfortable', 'Moderate', 'If one of you is on your own', '£45,400']:
            if w not in t: errs.append(f'standards missing {w}')
        if SHOTS: await pg.screenshot(path=f'{SHOTS}/standards.png', full_page=True)
        await b.close()
    srv.terminate()
    if errs: print('FAIL', errs); sys.exit(1)
    print('MONEY IN, SALE, DEFER, STANDARDS OK')
asyncio.run(main())
