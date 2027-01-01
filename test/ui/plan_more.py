# One-off costs, the cash flow picture, and inside your funds (look-through and index)
import os
HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', '..', 'docs')
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8901', '-d', DOCS], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
async def main():
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': 390, 'height': 844})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8901/?demo#/target'); await asyncio.sleep(1.5)
        for h in ['#/oneoffs', '#/flow']:
            if not await pg.query_selector(f'a[href="{h}"]'): errs.append(f'no link to {h} on plan')
        # one-off costs
        await pg.evaluate("location.hash='#/oneoffs'"); await asyncio.sleep(0.6)
        await pg.click('button[data-act=costEdit]'); await asyncio.sleep(0.3)
        await pg.fill('form [name=name]', 'Kitchen'); await pg.fill('form [name=amount]', '18000'); await pg.fill('form [name=date]', '2037-06')
        await pg.click('form .primary'); await asyncio.sleep(0.5)
        o = await pg.evaluate("window.__mfsStore.ledger.settings.penTarget.oneOffs")
        if not o or o[0]['amount'] != 1800000 or o[0]['date'] != '2037-06-01': errs.append(f'cost not saved {o}')
        for _ in range(90):
            if '…' not in await pg.inner_text('main'): break
            await asyncio.sleep(1)
        t = await pg.inner_text('main')
        for w in ['Kitchen', '£18,000', 'Odds now', 'Without them', "On your plan's years"]:
            if w not in t: errs.append(f'costs missing {w}')
        # flow picture
        await pg.evaluate("location.hash='#/flow'"); await asyncio.sleep(0.8)
        if not await pg.query_selector('svg.fl-svg path'): errs.append('no flow picture')
        if 'Last 12 months' not in await pg.inner_text('main'): errs.append('flow last 12')
        await pg.select_option('[data-act=flYear]', index=3); await asyncio.sleep(0.6)
        if 'your plan' not in await pg.inner_text('main'): errs.append('flow plan year')
        if (await pg.evaluate('document.documentElement.scrollWidth')) > 390: errs.append('flow scrolls sideways')
        # inside your funds
        await pg.evaluate("location.hash='#/shares'"); await asyncio.sleep(0.6)
        if not await pg.query_selector('a[href="#/funds"]'): errs.append('no link to funds')
        await pg.evaluate("location.hash='#/funds'"); await asyncio.sleep(0.6)
        t = await pg.inner_text('main')
        for w in ['Biggest companies you own', 'Where in the world', 'By industry', 'Funds to fill in']:
            if w not in t: errs.append(f'funds missing {w}')
        await pg.click('button[data-act=fundLook]'); await asyncio.sleep(0.3)
        await pg.fill('form [name=holdings]', 'Unilever 2%\nApple 4.5%')
        await pg.fill('form [name="r_UK"]', '60'); await pg.fill('form [name="r_North America"]', '40')
        await pg.fill('form [name=sectors]', 'Technology 30%\nConsumer goods 20%')
        await pg.click('form button.primary'); await asyncio.sleep(0.5)
        t = await pg.inner_text('main')
        if 'Apple' not in t or 'North America' not in t or 'Technology' not in t: errs.append('look-through not applied')
        await pg.click('a[href="#/funds/bench"]'); await asyncio.sleep(0.6)
        t = await pg.inner_text('main')
        if 'Each year' not in t or 'Compare with' not in t: errs.append('bench view')
        if (await pg.evaluate('document.documentElement.scrollWidth')) > 390: errs.append('funds scrolls sideways')
        await b.close()
    print('errors', errs)
try: asyncio.run(main())
finally: srv.terminate()
