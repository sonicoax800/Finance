# Pensions > Income > Income target: % a year from each pot or account, charts, charges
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
        sipp = await pg.evaluate("window.__mfsStore.ledger.accounts.find(a => a.name === 'SIPP').id")
        isa = await pg.evaluate("window.__mfsStore.ledger.accounts.find(a => /stocks/i.test(a.name)).id")
        for id, v in ((sipp, '6'), (isa, '3')):
            sel = f'.tg-src[data-src="{id}"] input[data-act=tgPct]'
            await pg.fill(sel, v); await pg.press(sel, 'Tab'); await asyncio.sleep(0.4)
        src = await pg.evaluate("window.__mfsStore.ledger.settings.penTarget.sources")
        if src[sipp].get('pct') != 6 or src[isa].get('pct') != 3: errs.append('% not saved: ' + str(src))
        if len(await pg.query_selector_all('svg.chart')) < 2: errs.append('expected the income and pot charts')
        res = await pg.inner_text(f'.tg-src[data-src="{sipp}"] .tg-res')
        if 'a year' not in res or 'tax-free' not in res: errs.append('pot result: ' + res)
        # the tax-free quarter shows in the chart key and the table, and can be turned off
        key = await pg.inner_text('.pot-key')
        if 'tax-free quarter' not in key: errs.append('tax-free part missing from the chart key')
        await pg.select_option(f'.tg-src[data-src="{sipp}"] select[data-act=tgTfc]', '0'); await asyncio.sleep(0.4)
        if await pg.evaluate(f"window.__mfsStore.ledger.accounts.find(a => a.id === '{sipp}').pension.tfc") is not False: errs.append('tax-free off not saved')
        if 'tax-free quarter' in await pg.inner_text('.pot-key'): errs.append('tax-free part should go when turned off')
        await pg.select_option(f'.tg-src[data-src="{sipp}"] select[data-act=tgTfc]', '1'); await asyncio.sleep(0.4)
        # the suggested % meets the target
        warn = await pg.inner_text('.tg-head .bill-warn') if await pg.query_selector('.tg-head .bill-warn') else ''
        import re
        mm = re.search(r'about ([\d.]+)%', warn)
        if not mm: errs.append('no suggestion: ' + warn)
        else:
            sel = f'.tg-src[data-src="{sipp}"] input[data-act=tgPct]'
            await pg.fill(sel, mm.group(1)); await pg.press(sel, 'Tab'); await asyncio.sleep(0.5)
            first = await pg.inner_text('.tg-table tbody tr td:last-child')
            if first.startswith('−'): errs.append('suggested % still short in the first year: ' + first)
        # today's money: the target is the same each year
        await pg.click('[data-act=tgMoney][data-v=today]'); await asyncio.sleep(0.4)
        tg = await pg.eval_on_selector_all('.tg-table tbody tr td:nth-last-child(2)', 'r => r.map(x => x.textContent)')
        if len(set(tg)) != 1: errs.append('in today\'s money the target should be level: ' + str(set(tg)))
        # charges change from a date, saved on the pension
        await pg.click(f'.tg-src[data-src="{sipp}"] .tg-more > summary'); await asyncio.sleep(0.2)
        sel = f'.tg-src[data-src="{sipp}"] input[data-act=tgCharge2]'
        await pg.fill(sel, '0.999'); await pg.press(sel, 'Tab'); await asyncio.sleep(0.4)
        await pg.fill(f'.tg-src[data-src="{sipp}"] input[data-act=tgChargeFrom]', '2030-04-06'); await asyncio.sleep(0.4)
        pen = await pg.evaluate(f"window.__mfsStore.ledger.accounts.find(a => a.id === '{sipp}').pension")
        if pen.get('charge2') != '0.999' or pen.get('chargeFrom') != '2030-04-06': errs.append('later charge not saved')
        w = await pg.evaluate('document.documentElement.scrollWidth')
        if w > 390: errs.append(f'sideways scroll {w}')
        await b.close()
    print('errors', errs)
asyncio.run(main()); srv.kill()
