# Investments with three tabs, More in groups, Settings with More settings
import os
HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', '..', 'docs')
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8895', '-d', DOCS], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
async def main():
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': 390, 'height': 844})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8895/?demo#/shares'); await asyncio.sleep(1.2)
        tabs = await pg.eval_on_selector_all('.rt-tabs a', 'els => els.map(e => e.textContent)')
        if tabs != ['Holdings', 'Over time', 'Prices']: errs.append(f'tabs {tabs}')
        t = await pg.inner_text('main')
        for w in ['Investments', 'By share or fund', 'Value', 'Gain']:
            if w not in t: errs.append(f'holdings missing {w}')
        if not await pg.query_selector('table.hold tr[data-act=goSec]'): errs.append('no holdings rows')
        await pg.click('.rt-tabs a[href="#/shares/time"]'); await asyncio.sleep(1)
        if not await pg.query_selector('svg, canvas, .chart'): errs.append('no chart on Over time')
        if 'Performance, allocation and dividends' not in await pg.inner_text('main'): errs.append('no performance link')
        await pg.click('.rt-tabs a[href="#/securities"]'); await asyncio.sleep(1)
        if "Enter today's prices" not in await pg.inner_text('main'): errs.append('prices tab')
        if (await pg.evaluate('document.documentElement.scrollWidth')) > 390: errs.append('scrolls sideways')
        await pg.evaluate("location.hash='#/more'"); await asyncio.sleep(0.6)
        heads = await pg.eval_on_selector_all('h2.more-h', 'els => els.map(e => e.textContent)')
        for h in ['Everyday', 'Investments', 'Retirement', 'Tax', 'Records', 'Set-up']:
            if h not in heads: errs.append(f'More missing {h}')
        if await pg.query_selector('a[href="#/securities"]'): errs.append('old Investments and prices row')
        await pg.evaluate("location.hash='#/settings'"); await asyncio.sleep(0.6)
        h2 = await pg.eval_on_selector_all('main h2', 'els => els.map(e => e.textContent)')
        if 'Share and fund prices' in h2 or 'Start again' in h2 or not await pg.query_selector('a[href="#/settings/more"]'): errs.append(f'settings split {h2}')
        await pg.click('a[href="#/settings/more"]'); await asyncio.sleep(0.6)
        t = await pg.inner_text('main')
        for w in ['Share and fund prices', 'Exchange rates', 'UK tax figures', 'Start again', 'Closed tax years']:
            if w not in t: errs.append(f'More settings missing {w}')
        await b.close()
    print('errors', errs)
try: asyncio.run(main())
finally: srv.terminate()
