# The estate file: values on a date, account numbers, access notes, totals and a saved copy
import os
HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', '..', 'docs')
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8906', '-d', DOCS], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
async def main():
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': 390, 'height': 844})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8906/?demo#/estate'); await asyncio.sleep(1.5)
        t = await pg.inner_text('main')
        for w in ['Estate file', 'Assets', 'Net', 'Bank and savings', 'Pensions', 'First steps for an executor', '••••6819', 'Total']:
            if w not in t: errs.append(f'missing {w}')
        acc = await pg.evaluate("window.__mfsStore.ledger.accounts.find(a => a.accountNumber).accountNumber")
        if acc in t: errs.append('full number shown by default')
        await pg.select_option('[data-act=estNums]', 'full'); await asyncio.sleep(0.4)
        if acc not in await pg.inner_text('main'): errs.append('full number not shown')
        await pg.select_option('[data-act=estNums]', 'none'); await asyncio.sleep(0.4)
        if '••••' in await pg.inner_text('main'): errs.append('numbers not left out')
        aid = await pg.evaluate("window.__mfsStore.ledger.accounts.find(a => a.type === 'current').id")
        await pg.fill(f'[data-act=accSet][data-id="{aid}"]', 'Phone 0345 000 0000; login in the password manager')
        await pg.dispatch_event(f'[data-act=accSet][data-id="{aid}"]', 'change'); await asyncio.sleep(0.4)
        if 'password manager' not in (await pg.evaluate(f"window.__mfsStore.ledger.accounts.find(a => a.id === '{aid}').access") or ''): errs.append('access not saved')
        net_now = await pg.inner_text('.est-totals')
        await pg.fill('[data-act=estAt]', '2025-01-01'); await pg.dispatch_event('[data-act=estAt]', 'change'); await asyncio.sleep(0.5)
        if 'values on 1 Jan 2025' not in await pg.inner_text('main'): errs.append('date not used')
        if await pg.inner_text('.est-totals') == net_now: errs.append('totals did not change with the date')
        await pg.click('[data-act=estSave]'); await asyncio.sleep(1)
        d = await pg.evaluate("(window.__mfsStore.ledger.settings.docs || []).find(x => x.name.startsWith('Estate file'))")
        if not d or not d['file']['path'].startswith('Documents/Property and legal/Estate file 2025-01-01'): errs.append(f'copy {d}')
        await b.close()
    srv.terminate()
    if errs: print('FAIL', errs); sys.exit(1)
    print('ESTATE FILE OK')
asyncio.run(main())
