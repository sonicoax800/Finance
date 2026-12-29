# Will it last? The four probability screens: chance or safe amount, plan-to age, start years, levers, guardrails.
# The sums run in a background worker; screenshots go to /tmp/odds-*.png for a look.
import os
HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', '..', 'docs')
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8871', '-d', DOCS], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
async def wait_for(pg, sel, t=30):
    for _ in range(int(t * 5)):
        if await pg.query_selector(sel): return True
        await asyncio.sleep(0.2)
    return False
async def main():
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': 390, 'height': 844})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8871/?demo#/target'); await asyncio.sleep(1)
        if not await pg.query_selector('a[href="#/odds"]'): errs.append('no link from the plan')
        # the demo's target is more than its pots can pay; bring it down so the odds are interesting
        await pg.evaluate("window.__mfsStore.apply({ type: 'setSettings', settings: { penTarget: { ...window.__mfsStore.ledger.settings.penTarget, monthly: 280000 } } })")
        await pg.evaluate("location.hash='#/odds'")
        if not await wait_for(pg, '.od-ring'): errs.append('no chance shown')
        t = await pg.inner_text('main')
        if 'Lasts to 90' not in t: errs.append('not planned to 90 by default')
        await pg.screenshot(path='/tmp/odds-main.png', full_page=True)
        # plan to a later age: saved, and worked out again
        await pg.click('[data-act=odAge][data-v="1"]'); await asyncio.sleep(0.3)
        if (await pg.evaluate("window.__mfsStore.ledger.settings.odds.age")) != 91: errs.append('age not saved')
        if not await wait_for(pg, '.od-ring'): errs.append('no chance after age change')
        if 'Lasts to 91' not in await pg.inner_text('main'): errs.append('age not used')
        # the safe amount
        await pg.click('[data-act=odShow][data-v=amt]')
        if not await wait_for(pg, '.od-safe', 60): errs.append('no safe amount')
        else:
            await pg.screenshot(path='/tmp/odds-safe.png', full_page=True)
            await pg.click('[data-act=odConf][data-v="95"]')
            await wait_for(pg, '.od-safe', 30)
            if '95% sure' not in await pg.inner_text('.od-safe'): errs.append('confidence not used')
        # every start year
        await pg.evaluate("location.hash='#/odds/years'")
        if not await wait_for(pg, '.od-grid button'): errs.append('no start years')
        else:
            n = len(await pg.query_selector_all('.od-grid button'))
            if n < 50: errs.append(f'only {n} start years')
            await pg.click('.od-grid button >> nth=73'); await asyncio.sleep(0.4)
            if 'Retiring in 1973' not in await pg.inner_text('.od-year'): errs.append('year not picked')
            await pg.screenshot(path='/tmp/odds-years.png', full_page=True)
        # what improves your odds
        await pg.evaluate("location.hash='#/odds/levers'")
        if not await wait_for(pg, '.od-lever', 90): errs.append('no levers')
        else:
            if len(await pg.query_selector_all('.od-lever')) < 4: errs.append('too few levers')
            await pg.screenshot(path='/tmp/odds-levers.png', full_page=True)
        # guardrails
        await pg.evaluate("location.hash='#/odds/guard'")
        await pg.click('[data-act=odGuardOn]'); await asyncio.sleep(0.3)
        if not (await pg.evaluate("window.__mfsStore.ledger.settings.odds.guard.on")): errs.append('guardrails not turned on')
        await pg.click('[data-act=odCut][data-v="5"]'); await asyncio.sleep(0.3)
        if (await pg.evaluate("window.__mfsStore.ledger.settings.odds.guard.cut")) != 15: errs.append('cut not saved')
        if not await wait_for(pg, '.od-stats', 60): errs.append('no guardrail results')
        if not await wait_for(pg, '.od-bars i', 10): errs.append('no income bars')
        await pg.screenshot(path='/tmp/odds-guard.png', full_page=True)
        for path in ['#/odds', '#/odds/years', '#/odds/levers', '#/odds/guard']:
            await pg.evaluate(f"location.hash='{path}'"); await asyncio.sleep(0.5)
            if (await pg.evaluate('document.documentElement.scrollWidth')) > 390: errs.append(f'{path} scrolls sideways')
        await b.close()
    print('errors', errs)
try: asyncio.run(main())
finally: srv.terminate()
