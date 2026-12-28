# Pensions > Income > Income target: target, chart, sources in order, set amounts, charges
import os
HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', '..', 'docs')
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8859', '-d', DOCS], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
async def main():
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': 390, 'height': 844})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8859/?demo#/pensions/income'); await asyncio.sleep(1)
        await pg.click('.target-link'); await asyncio.sleep(0.6)
        if not await pg.query_selector('.tg-head .bill-warn, .tg-head .bill-ok'): errs.append('no summary')
        if not await pg.query_selector('svg.chart'): errs.append('no chart')
        # use the Stocks & Shares ISA for a set £6,000 a year
        isa = await pg.evaluate("window.__mfsStore.ledger.accounts.find(a => /stocks/i.test(a.name)).id")
        await pg.click(f'.tg-src[data-src="{isa}"] > summary'); await asyncio.sleep(0.2)
        await pg.select_option(f'.tg-src[data-src="{isa}"] select[data-act=tgUse]', 'fixed'); await asyncio.sleep(0.4)
        await pg.fill(f'.tg-src[data-src="{isa}"] input[data-act=tgAmount]', '6000'); await pg.press(f'.tg-src[data-src="{isa}"] input[data-act=tgAmount]', 'Tab'); await asyncio.sleep(0.4)
        saved = await pg.evaluate(f"window.__mfsStore.ledger.settings.penTarget.sources['{isa}']")
        if saved.get('use') != 'fixed' or saved.get('amount') != 600000: errs.append('set amount not saved: ' + str(saved))
        # lower the target: the summary changes to met
        await pg.fill('input[data-act=tgMonthly]', '2500'); await pg.press('input[data-act=tgMonthly]', 'Tab'); await asyncio.sleep(0.5)
        if not await pg.query_selector('.tg-head .bill-ok'): errs.append('a lower target should be met')
        # a pot's charges are saved on the pension; a later charge from a date
        sipp = await pg.evaluate("window.__mfsStore.ledger.accounts.find(a => a.name === 'SIPP').id")
        await pg.click(f'.tg-src[data-src="{sipp}"] .tg-more > summary'); await asyncio.sleep(0.2)
        await pg.fill(f'.tg-src[data-src="{sipp}"] input[data-act=tgCharge2]', '0.999'); await pg.press(f'.tg-src[data-src="{sipp}"] input[data-act=tgCharge2]', 'Tab'); await asyncio.sleep(0.4)
        await pg.fill(f'.tg-src[data-src="{sipp}"] input[data-act=tgChargeFrom]', '2030-04-06'); await asyncio.sleep(0.4)
        pen = await pg.evaluate(f"window.__mfsStore.ledger.accounts.find(a => a.id === '{sipp}').pension")
        if pen.get('charge2') != '0.999' or pen.get('chargeFrom') != '2030-04-06': errs.append('later charge not saved: ' + str({k: pen.get(k) for k in ('charge2', 'chargeFrom')}))
        # order
        wp = await pg.evaluate("window.__mfsStore.ledger.accounts.find(a => a.name === 'Workplace pension').id")
        await pg.click(f'.tg-src[data-src="{wp}"] [data-act=tgMove][data-v="-1"]'); await asyncio.sleep(0.4)
        first = await pg.evaluate("document.querySelector('.tg-src').dataset.src")
        if first != wp: errs.append('order not changed')
        w = await pg.evaluate('document.documentElement.scrollWidth')
        if w > 390: errs.append(f'sideways scroll {w}')
        await b.close()
    print('errors', errs)
asyncio.run(main()); srv.kill()
