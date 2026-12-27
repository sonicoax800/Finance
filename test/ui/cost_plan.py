# Reports > Budgets > Costs from my last 12 months: lines, include/exclude, yearly increase, totals, to age 90
import os
HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', '..', 'docs')
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8856', '-d', DOCS], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
num = lambda s: int(s.replace('£', '').replace(',', ''))
async def main():
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': 390, 'height': 844})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8856/?demo#/reports/budgets'); await asyncio.sleep(1)
        await pg.click('a[href="#/costs"]'); await asyncio.sleep(0.6)
        total = num(await pg.inner_text('.cost-total b'))
        first = int(await pg.input_value('.cost-row .cost-val input'))
        rows = await pg.eval_on_selector_all('.cost-proj tbody tr', 'r => r.length')
        last_age = await pg.inner_text('.cost-proj tbody tr:last-child td')
        if last_age != '90': errs.append('projection should end at 90, ends ' + last_age)
        await pg.uncheck('.cost-row input[type=checkbox]'); await asyncio.sleep(0.5)
        total2 = num(await pg.inner_text('.cost-total b'))
        if abs(total2 - (total - first)) > 1: errs.append(f'excluding a line: {total} - {first} != {total2}')
        y1 = num(await pg.inner_text('.cost-proj tbody tr:nth-child(2) td:nth-child(3)'))
        await pg.fill('.cost-row:nth-child(2) .cost-rate input', '20'); await pg.press('.cost-row:nth-child(2) .cost-rate input', 'Tab'); await asyncio.sleep(0.5)
        y1b = num(await pg.inner_text('.cost-proj tbody tr:nth-child(2) td:nth-child(3)'))
        if not y1b > y1: errs.append('a higher increase should raise next year')
        # your own amount, kept when you come back, and reset
        sel = '.cost-row:nth-child(2) .cost-val input'
        await pg.fill(sel, '9999'); await pg.press(sel, 'Tab'); await asyncio.sleep(0.5)
        await pg.evaluate("location.hash='#/reports/budgets'"); await asyncio.sleep(0.4); await pg.evaluate("location.hash='#/costs'"); await asyncio.sleep(0.5)
        if await pg.input_value(sel) != '9999': errs.append('own amount not kept: ' + await pg.input_value(sel))
        if not await pg.query_selector('.cost-row:nth-child(2) [data-act=costReset]'): errs.append('no reset link')
        await pg.click('.cost-row:nth-child(2) [data-act=costReset]'); await asyncio.sleep(0.5)
        if await pg.input_value(sel) == '9999': errs.append('reset did not work')
        saved = await pg.evaluate("JSON.stringify(window.__mfsStore.ledger.settings.costPlan)")
        monthly = num(await pg.inner_text('.cost-total:nth-of-type(2) b')) if await pg.query_selector('.cost-total:nth-of-type(2) b') else None
        print('total', total, '->', total2, 'rows', rows, 'next year', y1, '->', y1b, saved)
        await b.close()
    print('errors', errs)
asyncio.run(main()); srv.kill()
