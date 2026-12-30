# Allowances this tax year, and the Retirement area with its four tabs
import os
HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', '..', 'docs')
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8893', '-d', DOCS], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
async def main():
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': 390, 'height': 844})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8893/?demo#/allowances'); await asyncio.sleep(1.2)
        t = await pg.inner_text('main')
        for w in ['Allowances, 2026/27', 'Worth doing before 5 April', 'Each allowance', 'ISA', 'Capital gains exemption', 'Dividend allowance', 'Gifts', 'bed and ISA']:
            if w not in t: errs.append(f'allowances missing {w}')
        if len(await pg.query_selector_all('.al-row')) != 6: errs.append('not six allowances')
        if (await pg.evaluate('document.documentElement.scrollWidth')) > 390: errs.append('allowances scrolls sideways')
        # reached from More
        await pg.evaluate("location.hash='#/more'"); await asyncio.sleep(0.5)
        if not await pg.query_selector('a[href="#/allowances"]'): errs.append('no Allowances on More')
        # Retirement tab and its four tabs
        await pg.evaluate("location.hash='#/pensions'"); await asyncio.sleep(0.6)
        nav = await pg.inner_text('nav.tabs')
        if 'Retirement' not in nav: errs.append('bottom tab not Retirement')
        tabs = await pg.eval_on_selector_all('.rt-tabs a', 'els => els.map(e => e.textContent)')
        if tabs != ['Pensions', 'Plan', 'Will it last?', 'Each year']: errs.append(f'tabs {tabs}')
        for href, want in [('#/target', 'You want, each month after tax'), ('#/odds', 'Plan to age'), ('#/retire', 'Your 6 April review')]:
            await pg.click(f'.rt-tabs a[href="{href}"]'); await asyncio.sleep(1.2)
            if want not in await pg.inner_text('main'): errs.append(f'{href} missing {want}')
            on = await pg.eval_on_selector('.rt-tabs a.on', 'e => e.getAttribute("href")')
            if on != href: errs.append(f'{href} tab not marked')
            if 'tabs-on' and not await pg.query_selector('nav.tabs a.on[href="#/pensions"]'): errs.append(f'{href}: Retirement not lit')
            if (await pg.evaluate('document.documentElement.scrollWidth')) > 390: errs.append(f'{href} scrolls sideways')
        t = await pg.inner_text('main')
        for w in ['Allowances this tax year', 'Check the tax', 'Plan report', 'Annuities and other ways']:
            if w not in t: errs.append(f'Each year missing {w}')
        # old routes still work
        await pg.evaluate("location.hash='#/pensions/income'"); await asyncio.sleep(1)
        if 'You want, each month after tax' not in await pg.inner_text('main'): errs.append('old Income route')
        await pg.evaluate("location.hash='#/pensions/tax'"); await asyncio.sleep(1)
        if 'Check the tax' not in await pg.inner_text('main'): errs.append('old Tax route')
        await b.close()
    print('errors', errs)
try: asyncio.run(main())
finally: srv.terminate()
