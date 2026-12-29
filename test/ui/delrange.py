# Delete an account's transactions before a date, from its Edit form
import os
HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', '..', 'docs')
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8882', '-d', DOCS], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
async def main():
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': 390, 'height': 844})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        S = "window.__mfsStore.ledger"
        await pg.goto('http://localhost:8882/?demo#/'); await asyncio.sleep(1.2)
        card = await pg.evaluate(f"{S}.accounts.find(a => a.type === 'credit').id")
        n0 = await pg.evaluate(f"{S}.transactions.length")
        await pg.evaluate(f"location.hash='#/acct/{card}'"); await asyncio.sleep(0.6)
        bal0 = await pg.inner_text('.hero, .acct-hero, header + section')
        await pg.click(f'[data-act=editAccount][data-id="{card}"]'); await asyncio.sleep(0.4)
        await pg.click('[data-delrange]'); await asyncio.sleep(0.5)
        await pg.fill('.dr-form [name=to]', '2026-10-24'); await pg.dispatch_event('.dr-form [name=to]', 'change'); await asyncio.sleep(0.3)
        t = await pg.inner_text('.dr-sum')
        if 'transaction' not in t: errs.append('no summary: ' + t)
        await pg.screenshot(path='/tmp/delrange.png')
        await pg.click('.dr-form button.danger'); await asyncio.sleep(0.8)
        left = await pg.evaluate(f"{S}.transactions.filter(t => (t.account === '{card}' || t.to === '{card}') && t.date <= '2026-10-24').length")
        if left: errs.append(f'{left} left')
        if (await pg.evaluate(f"{S}.transactions.length")) >= n0: errs.append('nothing deleted')
        await b.close()
    print('errors', errs)
try: asyncio.run(main())
finally: srv.terminate()
