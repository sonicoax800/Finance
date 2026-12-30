# Life expectancy on Will it last?, joint couple odds, and the State Pension tests
import os
HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', '..', 'docs')
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8902', '-d', DOCS], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
SHOTS = os.environ.get('SHOTS')
async def settle(pg, word='Working'):
    for _ in range(120):
        if not await pg.query_selector('.od-busy'): return True
        await asyncio.sleep(1)
    return False
async def main():
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': 390, 'height': 844})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8902/?demo#/odds'); await asyncio.sleep(1.5)
        await pg.click('[data-act=odMode][data-v=life]'); await asyncio.sleep(0.5)
        if not await settle(pg): errs.append('life odds never finished')
        t = await pg.inner_text('main')
        for w in ['as long as you live', 'How long you might live', 'Chance of reaching', 'Your money, against your lifetime', 'If the State Pension changes']:
            if w.lower() not in t.lower(): errs.append(f'odds missing {w}')
        if (await pg.evaluate("window.__mfsStore.ledger.settings.odds.mode")) != 'life': errs.append('mode not saved')
        await pg.select_option('[data-act=lfSet][data-k=health]', 'good'); await asyncio.sleep(0.5)
        if (await pg.evaluate("window.__mfsStore.ledger.settings.life.health")) != 'good': errs.append('health not saved')
        if SHOTS: await settle(pg); await pg.screenshot(path=f'{SHOTS}/life.png', full_page=True)
        # a couple: joint odds
        await pg.evaluate("""(() => { const S = window.__mfsStore; S.apply({ type: 'setSettings', settings: { couple: { on: true, name: 'Sam', dob: '1968-03-14', monthly: 120000 } } },
          { type: 'upsertAccount', account: { id: 'samp', name: 'Aviva pot', type: 'pension', opening: 0, taxFree: true, owner: 'partner', pension: { kind: 'dc', status: 'deferred' } } },
          { type: 'upsertValuation', valuation: { id: 'vsp', account: 'samp', date: '2026-12-01', value: 25000000, note: '' } }); })()""")
        await asyncio.sleep(0.5)
        if not await settle(pg): errs.append('joint odds never finished')
        t = await pg.inner_text('main')
        for w in ['Both of you, on the same futures', 'Lasts while both of you are alive', 'Lasts for Sam if you die first', 'Either of you', 'Spending after one of you dies']:
            if w not in t: errs.append(f'joint missing {w}')
        await pg.select_option('[data-act=cpAfter]', '75'); await asyncio.sleep(0.4)
        if (await pg.evaluate("window.__mfsStore.ledger.settings.couple.after")) != 75: errs.append('after not saved')
        if SHOTS: await settle(pg); await pg.screenshot(path=f'{SHOTS}/joint.png', full_page=True)
        # State Pension tests
        await pg.evaluate("location.hash='#/odds/state'"); await asyncio.sleep(0.5)
        await pg.click('[data-act=stTog][data-k=cut]'); await asyncio.sleep(0.3)
        await pg.click('[data-act=stTog][data-k=later]'); await asyncio.sleep(0.3)
        if not await settle(pg): errs.append('state tests never finished')
        t = await pg.inner_text('main')
        for w in ["Today's rules", 'With these changes', 'Keep these in my plan', 'Your State Pension']:
            if w not in t: errs.append(f'state missing {w}')
        if SHOTS: await pg.screenshot(path=f'{SHOTS}/state.png', full_page=True)
        await pg.click('[data-act=stKeep][data-v="1"]'); await asyncio.sleep(0.5)
        st = await pg.evaluate("window.__mfsStore.ledger.settings.penTarget.stateTest")
        if st != {'cut': True, 'later': True}: errs.append(f'kept {st}')
        if 'These changes are in your plan' not in await pg.inner_text('main'): errs.append('not shown as kept')
        await pg.evaluate("location.hash='#/odds'"); await asyncio.sleep(0.5)
        if 'In your plan: starts a year later, 20% less' not in await pg.inner_text('main'): errs.append('kept not on odds link')
        await pg.evaluate("location.hash='#/odds/state'"); await asyncio.sleep(0.5)
        await pg.click('[data-act=stKeep][data-v="0"]'); await asyncio.sleep(0.5)
        if (await pg.evaluate("window.__mfsStore.ledger.settings.penTarget.stateTest")) is not None: errs.append('not cleared')
        await b.close()
    srv.terminate()
    if errs: print('FAIL', errs); sys.exit(1)
    print('LIFE, JOINT, STATE OK')
asyncio.run(main())
