# Import a pension statement PDF into a pot's value; the first-run guide; the tax check; the adviser spreadsheet
import os
HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', '..', 'docs')
PDF = os.path.join(HERE, '..', 'fixtures', 'pension_statement.pdf')
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8873', '-d', DOCS], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
async def main():
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': 390, 'height': 844}, accept_downloads=True)
        pg.on('pageerror', lambda e: errs.append(str(e)))
        S = "window.__mfsStore.ledger"
        await pg.goto('http://localhost:8873/?demo#/pension/wp'); await asyncio.sleep(1)
        inp = await pg.query_selector('[data-act=piFile]')
        if not inp: errs.append('no import button on the pension')
        else:
            await inp.set_input_files(PDF)
            for _ in range(60):
                if await pg.query_selector('[data-pi] [name=value]'): break
                await asyncio.sleep(0.3)
            v = await pg.input_value('[data-pi] [name=value]') if await pg.query_selector('[data-pi] [name=value]') else None
            if v != '331580.47': errs.append(f'value read as {v}')
            if (await pg.input_value('[data-pi] [name=date]')) != '2026-03-31': errs.append('date not read')
            await pg.screenshot(path='/tmp/r3-import.png', full_page=True)
            await pg.click('[data-act=piSave]'); await asyncio.sleep(0.6)
            got = await pg.evaluate(f"{S}.valuations.find(v => v.account === 'wp' && v.date === '2026-03-31')?.value")
            if got != 33158047: errs.append(f'valuation saved as {got}')
            if (await pg.evaluate(f"{S}.accounts.find(a => a.id === 'wp').pension.charge")) != 0.319: errs.append('charge not updated')
        # the first-run guide shows when there's no plan yet
        await pg.evaluate(f"delete {S}.settings.penTarget; location.hash='#/target'"); await pg.evaluate("window.__mfsStore.apply({ type: 'setSettings', settings: { x: 1 }, noUndo: true, noAudit: true })"); await asyncio.sleep(0.6)
        if not await pg.query_selector('[data-guide]'): errs.append('no guide')
        else:
            await pg.fill('[data-guide] [name=monthly]', '3000')
            await pg.click('[data-act=gdSave]'); await asyncio.sleep(0.6)
            if (await pg.evaluate(f"{S}.settings.penTarget.monthly")) != 300000: errs.append('guide target not saved')
            if await pg.query_selector('[data-guide]'): errs.append('guide still showing')
        # the tax check
        await pg.evaluate("location.hash='#/target/check'"); await asyncio.sleep(0.6)
        await pg.fill('[data-act=tcOther]', '30000'); await pg.press('[data-act=tcOther]', 'Tab'); await asyncio.sleep(0.4)
        if '£3,486' not in await pg.inner_text('main'): errs.append('tax working wrong')
        await pg.fill('[data-act=tcHmrc]', '3486'); await pg.press('[data-act=tcHmrc]', 'Tab'); await asyncio.sleep(0.4)
        if 'The same' not in await pg.inner_text('main'): errs.append('no match shown')
        await pg.screenshot(path='/tmp/r3-check.png', full_page=True)
        # the spreadsheet for an adviser
        await pg.evaluate("location.hash='#/target/report'"); await asyncio.sleep(0.8)
        async with pg.expect_download() as d: await pg.click('[data-act=tgCSV]')
        dl = await d.value
        path = await dl.path(); txt = open(path, encoding='utf-8-sig').read()
        if 'Tax year,' not in txt: errs.append('spreadsheet missing the years')
        for path in ['#/target/check', '#/penimport']:
            await pg.evaluate(f"location.hash='{path}'"); await asyncio.sleep(0.5)
            if (await pg.evaluate('document.documentElement.scrollWidth')) > 390: errs.append(f'{path} scrolls sideways')
        await b.close()
    print('errors', errs)
try: asyncio.run(main())
finally: srv.terminate()
