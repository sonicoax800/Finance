# Scottish taxpayer choice, tax-free cash as a lump sum, money in drawdown, investment cost, the family's tax, the 6 April review
import os
HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', '..', 'docs')
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8872', '-d', DOCS], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
async def main():
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': 390, 'height': 844})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8872/?demo#/pensions'); await asyncio.sleep(1)
        S = "window.__mfsStore.ledger"
        await pg.check('[data-act=penScot]'); await asyncio.sleep(0.3)
        if not await pg.evaluate(f"{S}.settings.scottish"): errs.append('Scottish not saved')
        # order screen: lump sum into the ISA, money in drawdown, investment cost
        await pg.evaluate("location.hash='#/target/order'"); await asyncio.sleep(0.6)
        await pg.select_option('[data-act=tgTfc][data-id=sipp]', 'lump'); await asyncio.sleep(0.4)
        if (await pg.evaluate(f"{S}.accounts.find(a => a.id === 'sipp').pension.tfcWay")) != 'lump': errs.append('lump not saved')
        await pg.select_option('[data-act=tgLumpTo][data-id=sipp]', 'ss'); await asyncio.sleep(0.4)
        if (await pg.evaluate(f"{S}.accounts.find(a => a.id === 'sipp').pension.lumpTo")) != 'ss': errs.append('lump destination not saved')
        await pg.fill('[data-act=tgCrys][data-id=wp]', '10000'); await pg.press('[data-act=tgCrys][data-id=wp]', 'Tab'); await asyncio.sleep(0.4)
        if (await pg.evaluate(f"{S}.accounts.find(a => a.id === 'wp').pension.crys")) != 1000000: errs.append('drawdown amount not saved')
        if not await pg.query_selector('[data-act=tgCost][data-id=gia]'): errs.append('no investment cost field')
        await pg.screenshot(path='/tmp/r2-order.png', full_page=True)
        # the main screen tells you to take the lump sum
        await pg.evaluate("location.hash='#/target/take'"); await asyncio.sleep(1.5)
        sel = await pg.query_selector('[data-act=tgHeirRate]')
        if not sel: errs.append('no heir tax rate')
        else:
            await pg.select_option('[data-act=tgHeirRate]', '20'); await asyncio.sleep(0.8)
            if (await pg.evaluate(f"{S}.settings.estate.heirRate")) != 20: errs.append('heir rate not saved')
        # the review
        await pg.evaluate("location.hash='#/retire'"); await asyncio.sleep(0.6)
        if not await pg.query_selector('a[href="#/target/review"]'): errs.append('no review link')
        await pg.evaluate("location.hash='#/target/review'"); await asyncio.sleep(0.8)
        t = await pg.inner_text('main')
        if '6 April review' not in t or 'After tax' not in t: errs.append('review screen missing')
        await pg.click('[data-act=tgReview]'); await asyncio.sleep(0.5)
        if len(await pg.evaluate(f"{S}.settings.planReviews || []")) != 1: errs.append('review not saved')
        if 'Saved on' not in await pg.inner_text('main'): errs.append('saved state not shown')
        await pg.screenshot(path='/tmp/r2-review.png', full_page=True)
        for path in ['#/target/order', '#/target/review', '#/target/take']:
            await pg.evaluate(f"location.hash='{path}'"); await asyncio.sleep(0.8)
            if (await pg.evaluate('document.documentElement.scrollWidth')) > 390: errs.append(f'{path} scrolls sideways')
        await b.close()
    print('errors', errs)
try: asyncio.run(main())
finally: srv.terminate()
