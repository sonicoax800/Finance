# Add shares you hold: a new account, the share, how many, what was paid; then its value and gain
import os
HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', '..', 'docs')
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8875', '-d', DOCS], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
async def main():
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': 390, 'height': 844})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        S = "window.__mfsStore.ledger"
        await pg.goto('http://localhost:8875/?demo#/more'); await asyncio.sleep(1)
        await pg.click('[data-act=addShares]'); await asyncio.sleep(0.4)
        f = '.sh-form'
        await pg.select_option(f + ' [name=account]', '__new')
        await pg.fill(f + ' [name=acctName]', 'Share certificates')
        await pg.fill(f + ' [name=name]', 'Example Plc')
        await pg.fill(f + ' [name=ticker]', 'exm.lon')
        await pg.fill(f + ' [name=units]', '1,000')
        await pg.fill(f + ' [name=price]', '2.50')
        await pg.fill(f + ' [name=date]', '2015-06-01')
        await pg.fill(f + ' [name=fees]', '10')
        await pg.fill(f + ' [name=now]', '3.10')
        if '£2,510.00' not in await pg.inner_text(f): errs.append('cost not shown')
        await pg.screenshot(path='/tmp/shares-form.png', full_page=True)
        await pg.click(f + ' button.primary'); await asyncio.sleep(0.8)
        a = await pg.evaluate(f"{S}.accounts.find(a => a.name === 'Share certificates')")
        if not a or a['type'] != 'investment': errs.append('account not made')
        t = await pg.evaluate(f"{S}.transactions.find(t => t.inv?.action === 'sharesIn' && t.payee === 'Example Plc')")
        if not t or t['amount'] != 0 or t['inv']['units'] != 1000 or t['inv']['cost'] != 251000: errs.append(f'transaction wrong: {t}')
        sec = await pg.evaluate(f"{S}.securities.find(s => s.name === 'Example Plc')")
        if not sec or sec['ticker'] != 'EXM.LON': errs.append('ticker not saved')
        txt = await pg.inner_text('main')
        if 'Example Plc' not in txt or '£3,100' not in txt or '£590' not in txt: errs.append('holding not shown: ' + txt[:500])
        await pg.screenshot(path='/tmp/shares-acct.png', full_page=True)
        # add another to an existing account, by total paid
        await pg.click('[data-act=addShares]'); await asyncio.sleep(0.4)
        await pg.fill(f + ' [name=name]', 'Another Plc'); await pg.fill(f + ' [name=units]', '200')
        await pg.click(f + ' [data-way=total]'); await pg.fill(f + ' [name=total]', '1000'); await pg.fill(f + ' [name=date]', '2018-03-01')
        await pg.click(f + ' button.primary'); await asyncio.sleep(0.6)
        t2 = await pg.evaluate(f"{S}.transactions.find(t => t.payee === 'Another Plc')")
        if not t2 or t2['account'] != a['id'] or t2['inv']['price'] != 5: errs.append(f'second holding wrong: {t2}')
        # New account offers it too
        await pg.evaluate("location.hash='#/accounts'"); await asyncio.sleep(0.4)
        await pg.evaluate("window.__mfsApi?.actions?.newAccount?.()")
        await b.close()
    print('errors', errs)
try: asyncio.run(main())
finally: srv.terminate()
