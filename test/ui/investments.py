import os, tempfile
HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', '..', 'docs')
FIX = os.path.join(HERE, '..', 'fixtures')
TMP = tempfile.gettempdir()
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,'-m','http.server','8814','-d',DOCS],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for dark in (False, True):
            pg = await b.new_page(viewport={'width':390,'height':844}, device_scale_factor=2, color_scheme='dark' if dark else 'light')
            errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto('http://localhost:8814/?demo#/reports/invest'); await asyncio.sleep(0.8)
            if not dark:
                await pg.click('details.fold summary:has-text("Performance")'); await asyncio.sleep(0.2); await pg.select_option('[data-f=benchmark]', 'vwrl'); await asyncio.sleep(0.4)
                await pg.click('details.fold summary:has-text("Asset allocation")'); await asyncio.sleep(0.2); await pg.click('[data-act=pfTargets]'); await asyncio.sleep(0.3); await pg.click('.modal button.primary'); await asyncio.sleep(0.4)
                print((await pg.inner_text('#app'))[:1800].replace('\n',' | '))
            await pg.screenshot(path=os.path.join(TMP, f'p_inv{'_d' if dark else ''}.png'), full_page=True)
            print('errors', errs)
        await b.close()
asyncio.run(main()); srv.kill()
