# Annuity or drawdown?: four ways side by side, with your own quote remembered
import os
HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', '..', 'docs')
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8897', '-d', DOCS], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
async def main():
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': 390, 'height': 844})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8897/?demo#/odds'); await asyncio.sleep(1.5)
        if not await pg.query_selector('a[href="#/odds/annuity"]'): errs.append('no link on Will it last?')
        await pg.evaluate("location.hash='#/odds/annuity'")
        await pg.wait_for_selector('.od-lever', timeout=60000)
        t = await pg.inner_text('main')
        for w in ['Annuity or drawdown?', 'Your plan, all drawdown', 'All annuity, level', 'All annuity, rising with prices', 'Half annuity', 'Guaranteed £', 'Annuity rates used']:
            if w not in t: errs.append(f'missing {w}')
        if len(await pg.query_selector_all('.od-lever')) != 4: errs.append('not four ways')
        await pg.click('details[data-fold=odAnnRates] summary')
        await pg.fill('input[data-k=level]', '9.5'); await pg.dispatch_event('input[data-k=level]', 'change')
        await asyncio.sleep(0.5)
        q = await pg.evaluate("window.__mfsStore.ledger.settings.annuityQuote")
        if not q or q.get('level') != 9.5: errs.append(f'quote not saved {q}')
        await pg.wait_for_selector('.od-lever', timeout=60000)
        if 'Level 9.5%' not in await pg.inner_text('main'): errs.append('quote not used')
        if (await pg.evaluate('document.documentElement.scrollWidth')) > 390: errs.append('scrolls sideways')
        await b.close()
    print('errors', errs)
try: asyncio.run(main())
finally: srv.terminate()
