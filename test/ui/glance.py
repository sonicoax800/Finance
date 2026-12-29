# Accounts: the At a glance / All accounts switch, remembered on this device
import os
HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', '..', 'docs')
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8879', '-d', DOCS], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
async def main():
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': 390, 'height': 844})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8879/?demo#/'); await asyncio.sleep(1.2)
        if not await pg.query_selector('.group-head'): errs.append('All accounts not the first view')
        await pg.click('[data-act=homeMode][data-v=glance]'); await asyncio.sleep(0.8)
        t = await pg.inner_text('main')
        for w in ['so far', 'Coming up', 'Income plan', 'Net worth today']:
            if w not in t: errs.append(f'missing {w}')
        if await pg.query_selector('[data-group=current]'): errs.append('account list still shown')
        await pg.reload(); await asyncio.sleep(1.2)
        if not await pg.query_selector('.gl-card'): errs.append('choice not remembered')
        await pg.click('.home-mode [data-v=all]'); await asyncio.sleep(0.5)
        if not await pg.query_selector('.group-head'): errs.append('All accounts not back')
        if (await pg.evaluate('document.documentElement.scrollWidth')) > 390: errs.append('scrolls sideways')
        await b.close()
    print('errors', errs)
try: asyncio.run(main())
finally: srv.terminate()
