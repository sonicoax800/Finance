# A credit card whose spending was saved as money in: spotted, and turned round in one go
import os
HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', '..', 'docs')
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8881', '-d', DOCS], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
async def main():
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': 390, 'height': 844})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        S = "window.__mfsStore.ledger"
        await pg.goto('http://localhost:8881/?demo#/'); await asyncio.sleep(1.2)
        card = await pg.evaluate(f"{S}.accounts.find(a => a.type === 'credit').id")
        own = f"{S}.transactions.filter(t => t.account === '{card}' && !t.to && !t.inv)"
        before = await pg.evaluate(f"{own}.map(t => t.amount)")
        if sum(1 for x in before if x < 0) < len(before) / 2: errs.append('demo card not the right way to start')
        if 'spending shows as money in' in await pg.inner_text('main'): errs.append('flagged when right')
        # make it backwards, as an export printing spending as positive would
        await pg.evaluate(f"window.__mfsStore.apply({{ type: 'bulkPatch', patches: {own}.map(t => ({{ id: t.id, amount: -t.amount }})) }})"); await asyncio.sleep(0.5)
        if 'spending shows as money in' not in await pg.inner_text('main'): errs.append('not spotted')
        await pg.evaluate(f"location.hash='#/acct/{card}'"); await asyncio.sleep(0.6)
        await pg.click('[data-act=cardTurn]'); await asyncio.sleep(0.4)
        await pg.click('form button.primary'); await asyncio.sleep(0.6)
        after = await pg.evaluate(f"{own}.map(t => t.amount)")
        if after != before: errs.append('not turned back')
        if 'spending shows as money in' in await pg.inner_text('main'): errs.append('still flagged')
        await b.close()
    print('errors', errs)
try: asyncio.run(main())
finally: srv.terminate()
