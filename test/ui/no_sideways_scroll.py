# Every screen fits a small phone (320 px) without scrolling sideways.
import os, asyncio, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__)); DOCS = os.path.join(HERE, '..', '..', 'docs')
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,'-m','http.server','8837','-d',DOCS],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
SCREENS = ['#/','#/acct/cur','#/bills','#/search','#/reports/overview','#/reports/invest','#/reports/tax','#/reports/plan','#/reports/budgets','#/reports/custom','#/pensions','#/pensions/income','#/pensions/tax','#/pension/sipp','#/pension/fs','#/more','#/data','#/health','#/review','#/year/2026','#/subscriptions','#/whatif','#/sa/2025','#/property','#/gifts','#/estate','#/inbox','#/bank','#/settings','#/backups','#/activity','#/setup','#/whatsnew','#/help','#/filecheck']
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width':320,'height':700})
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8837/?demo#/'); await asyncio.sleep(1)
        for h in SCREENS:
            await pg.evaluate(f"location.hash='{h}'"); await asyncio.sleep(0.3)
            w = await pg.evaluate('document.documentElement.scrollWidth')
            if w > 321: errs.append(f'{h} is {w}px wide')
        print('errors', errs); await b.close()
asyncio.run(main()); srv.kill()
