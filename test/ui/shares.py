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
        await pg.goto('http://localhost:8875/?demo#/shares'); await asyncio.sleep(1)
        await pg.click('[data-act=addShares] >> nth=0'); await asyncio.sleep(0.4)
        f = '.sh-form'
        await pg.select_option(f + ' [name=account]', '__new')
        await pg.fill(f + ' [name=acctName]', 'Share certificates')
        await pg.fill(f + ' [name=name]', 'Example Plc')
        await pg.fill(f + ' [name=ticker]', 'smwh')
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
        if not sec or sec['ticker'] != 'SMWH': errs.append('ticker not saved')
        txt = await pg.inner_text('main')
        if 'Example Plc' not in txt or '£3,100' not in txt or '£590' not in txt: errs.append('holding not shown: ' + txt[:500])
        await pg.screenshot(path='/tmp/shares-acct.png', full_page=True)
        # add another to an existing account, by total paid
        await pg.evaluate("location.hash='#/shares'"); await asyncio.sleep(0.4)
        await pg.click('[data-act=addShares] >> nth=-1'); await asyncio.sleep(0.4)
        await pg.fill(f + ' [name=name]', 'Another Plc'); await pg.fill(f + ' [name=units]', '200')
        await pg.click(f + ' [data-way=total]'); await pg.fill(f + ' [name=total]', '1000'); await pg.fill(f + ' [name=date]', '2018-03-01')
        await pg.click(f + ' button.primary'); await asyncio.sleep(0.6)
        t2 = await pg.evaluate(f"{S}.transactions.find(t => t.payee === 'Another Plc')")
        if not t2 or t2['account'] != a['id'] or t2['inv']['price'] != 5: errs.append(f'second holding wrong: {t2}')
        # prices from Alpha Vantage, in pence, for the London code: 100 days, converted to pounds
        import json, datetime
        days = {}
        for i in range(100):
            d = (datetime.date.today() - datetime.timedelta(days=i)).isoformat()
            days[d] = {'4. close': f'{300 + (i % 7):.2f}'}
        asked = []
        async def av(route):
            asked.append(route.request.url)
            await route.fulfill(status=200, content_type='application/json', body=json.dumps({'Time Series (Daily)': days}))
        await pg.route('https://www.alphavantage.co/**', av)
        await pg.evaluate("window.__mfsStore.apply({ type: 'setSettings', settings: { avKey: 'demo' } })")
        await pg.evaluate("location.hash='#/shares'"); await asyncio.sleep(0.5)
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await pg.click('[data-act=pricesFetch]'); await asyncio.sleep(1.5)
        if not any('symbol=SMWH.LON' in u for u in asked): errs.append(f'London code not used: {asked[:2]}')
        if any('units' in u or 'cost' in u for u in asked): errs.append('holdings sent')
        n = await pg.evaluate(f"{S}.prices.filter(p => p.security === '{sec['id']}').length")
        if n < 100: errs.append(f'{n} prices stored')
        last = await pg.evaluate(f"{S}.prices.filter(p => p.security === '{sec['id']}').sort((a,b) => b.date.localeCompare(a.date))[0].price")
        if abs(last - 3.0) > 0.01: errs.append(f'pence not converted: {last}')
        t = await pg.inner_text('main')
        if 'SMWH' not in t or '£3,000.00' not in t: errs.append('shares screen wrong: ' + t[:400])
        await pg.evaluate("location.hash='#/shares/time'"); await asyncio.sleep(0.6)
        if not await pg.query_selector('.chart svg, svg.chart, .chart'): errs.append('no chart')
        await pg.click('[data-act=shMode][data-v=each]'); await asyncio.sleep(0.4)
        await pg.screenshot(path='/tmp/shares-list.png', full_page=True)
        # older prices: weekly closes before the first daily price, added once, never over the daily ones
        weeks = {}
        first = min(days)
        for i in range(1, 300):
            d = (datetime.date.fromisoformat(first) - datetime.timedelta(days=7 * i)).isoformat()
            weeks[d] = {'4. close': f'{250 + (i % 11):.2f}'}
        weeks[first] = {'4. close': '999.00'}
        async def avw(route):
            asked.append(route.request.url)
            body = {'Weekly Time Series': weeks} if 'TIME_SERIES_WEEKLY' in route.request.url else {'Time Series (Daily)': days}
            await route.fulfill(status=200, content_type='application/json', body=json.dumps(body))
        await pg.unroute('https://www.alphavantage.co/**'); await pg.route('https://www.alphavantage.co/**', avw)
        before = await pg.evaluate(f"{S}.prices.filter(p => p.security === '{sec['id']}').length")
        await pg.click('[data-act=histFetch]'); await asyncio.sleep(1.5)
        after = await pg.evaluate(f"{S}.prices.filter(p => p.security === '{sec['id']}').length")
        if after - before < 290: errs.append(f'history not added: {before} then {after}')
        kept = await pg.evaluate(f"{S}.prices.find(p => p.security === '{sec['id']}' && p.date === '{first}').price")
        if abs(kept - 3.0) > 0.1: errs.append(f'a daily price was replaced: {kept}')
        old = await pg.evaluate(f"{S}.prices.filter(p => p.security === '{sec['id']}' && p.weekly).sort((a,b) => a.date.localeCompare(b.date))[0].price")
        if not (2.4 < old < 2.7): errs.append(f'weekly pence not converted: {old}')
        if not await pg.evaluate(f"!!{S}.settings.priceHistory['{sec['id']}']"): errs.append('history not remembered')
        # the period switch
        for v, word in [('7', 'Week'), ('31', 'Month'), ('365', 'Year'), ('1827', '5 years'), ('0', 'All')]:
            await pg.click(f'[data-act=shDays][data-v="{v}"]'); await asyncio.sleep(0.3)
            if not await pg.query_selector('.chart svg, svg.chart, .chart'): errs.append(f'no chart for {word}')
        await pg.evaluate(f"location.hash='#/security/{sec['id']}'"); await asyncio.sleep(0.6)
        if 'Value of your 1,000 shares' not in await pg.inner_text('main'): errs.append('no value chart on the share')
        if 'weekly until' not in await pg.inner_text('main'): errs.append('no saved-from line')
        await pg.screenshot(path='/tmp/shares-sec.png', full_page=True)
        # New account offers it too
        await pg.evaluate("location.hash='#/accounts'"); await asyncio.sleep(0.4)
        await pg.evaluate("window.__mfsApi?.actions?.newAccount?.()")
        await b.close()
    print('errors', errs)
try: asyncio.run(main())
finally: srv.terminate()
