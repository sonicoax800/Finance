# Pensions > Income > Your income plan: the five screens
import os, re
HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', '..', 'docs')
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8859', '-d', DOCS], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
async def main():
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': 390, 'height': 844})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8859/?demo#/pensions/income'); await asyncio.sleep(1)
        await pg.click('.ip-summary a[href="#/target"]'); await asyncio.sleep(0.8)
        ids = await pg.evaluate("(() => { const a = window.__mfsStore.ledger.accounts; return { sipp: a.find(x => x.name === 'SIPP').id, wp: a.find(x => x.name === 'Workplace pension').id, isa: a.find(x => /stocks/i.test(x.name)).id }; })()")
        # 1. the steps add up to what you get
        steps = await pg.eval_on_selector_all('.ip-step .ip-amt b', 'b => b.map(x => +x.textContent.replace(/[£,]/g, ""))')
        total = int(re.sub(r'[£,]', '', await pg.inner_text('.ip-total b')))
        if abs(sum(steps) - total) > len(steps): errs.append(f'steps {steps} do not add up to {total}')
        # a gap: ways to fill it; using one changes the plan
        if await pg.query_selector('.ip-opt [data-act=tgSugg]'):
            before = await pg.evaluate("JSON.stringify(window.__mfsStore.ledger.settings.penTarget || {})")
            await pg.click('.ip-opt [data-act=tgSugg]'); await asyncio.sleep(0.8)
            after = await pg.evaluate("JSON.stringify(window.__mfsStore.ledger.settings.penTarget || {})")
            if before == after: errs.append('using a suggestion changed nothing')
        else: errs.append('expected ways to fill the demo gap')
        # 2. periods
        await pg.evaluate("location.hash='#/target/periods'"); await asyncio.sleep(0.6)
        if len(await pg.query_selector_all('.ip-period')) < 2: errs.append('expected periods')
        if 'State Pension starts' not in await pg.inner_text('main'): errs.append('no State Pension period')
        # 3. order: move the workplace pension first and use it
        await pg.evaluate("location.hash='#/target/order'"); await asyncio.sleep(0.6)
        await pg.click(f'[data-src="{ids["wp"]}"] [data-act=tgRole][data-v=use]'); await asyncio.sleep(0.4)
        for _ in range(3):
            btn = await pg.query_selector(f'[data-src="{ids["wp"]}"] [data-act=tgMove][data-v="-1"]:not([disabled])')
            if not btn: break
            await btn.click(); await asyncio.sleep(0.4)
        first = await pg.evaluate("document.querySelector('.ip-src').dataset.src")
        if first != ids['wp']: errs.append('order not changed')
        # 4. what can I take: a number, then use it
        await pg.evaluate("location.hash='#/target/take'"); await asyncio.sleep(1)
        big = await pg.inner_text('.ip-big')
        if not big.startswith('£'): errs.append('no take figure: ' + big)
        await pg.click('[data-act=tkShape][data-v=step]'); await asyncio.sleep(0.8)
        await pg.click('[data-act=tkAge][data-v="-1"]'); await asyncio.sleep(0.8)
        if not await pg.query_selector('.ip-stepper'): errs.append('no steppers')
        if await pg.query_selector('[data-act=tkUse]'):
            await pg.click('[data-act=tkUse]'); await asyncio.sleep(0.8)
            t = await pg.evaluate("window.__mfsStore.ledger.settings.penTarget")
            if t['shape']['kind'] != 'step': errs.append('take not used as target')
        # 5. what's left: income growth choice is saved and the table shows
        await pg.evaluate("location.hash='#/target/left'"); await asyncio.sleep(0.6)
        if await pg.query_selector('[data-act=tgGrowth2][data-v=fixed]'):
            await pg.click('[data-act=tgGrowth2][data-v=fixed]'); await asyncio.sleep(0.6)
            if (await pg.evaluate("window.__mfsStore.ledger.settings.penTarget.growth.mode")) != 'fixed': errs.append('growth not saved')
            if not await pg.query_selector('.ip-table'): errs.append('no table')
        w = await pg.evaluate('document.documentElement.scrollWidth')
        if w > 390: errs.append(f'sideways scroll {w}')
        await b.close()
    print('errors', errs)
asyncio.run(main()); srv.kill()
