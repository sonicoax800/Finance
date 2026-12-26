# A banking-app screenshot (made-up data): the greyed balances in the date headings are not imported
import asyncio, os, subprocess, sys
from playwright.async_api import async_playwright
DOCS, FIX = 'docs', 'test/fixtures'
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8851', '-d', DOCS], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
async def main():
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': 820, 'height': 1000})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8851/?demo#/'); await asyncio.sleep(1)
        await pg.evaluate("location.hash='#/bank'"); await asyncio.sleep(0.6)
        await pg.click('[data-act=bankHow][data-v=image]'); await asyncio.sleep(0.4)
        await pg.set_input_files('input[data-act=bankImage]', os.path.join(FIX, 'app_day_balances.png'))
        await pg.wait_for_selector('.bank-row.ocr', timeout=90000); await asyncio.sleep(0.5)
        rows = await pg.evaluate("[...document.querySelectorAll('.bank-row.ocr')].map(r => [...r.querySelectorAll('input')].map(i => i.value).join(' | '))")
        print('\n'.join(rows))
        amts = await pg.evaluate("[...document.querySelectorAll('.bank-row.ocr .ocr-amt input')].map(i => i.value)")
        for bal in ['2150.00', '2300.00', '3040.00', '3000.00']:
            if bal in amts: errs.append('balance imported ' + bal)
        if len(rows) != 6: errs.append(f'{len(rows)} rows')
        await b.close()
    print('errors', errs)
asyncio.run(main()); srv.kill()
