import os, tempfile
HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', '..', 'docs')
FIX = os.path.join(HERE, '..', 'fixtures')
TMP = tempfile.gettempdir()
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,'-m','http.server','8819','-d',DOCS],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for dark in (False, True):
            pg = await b.new_page(viewport={'width':390,'height':844}, device_scale_factor=2, color_scheme='dark' if dark else 'light')
            errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto('http://localhost:8819/?demo#/bills'); await asyncio.sleep(0.7)
            await pg.click('[data-act=billsMode][data-v=cal]'); await asyncio.sleep(0.4)
            await pg.click('[data-act=calMonth][data-n="1"]'); await asyncio.sleep(0.3)
            await pg.click('.cd.h4, .cd.h3, .cd.h2, .cd.h1'); await asyncio.sleep(0.3)
            await pg.screenshot(path=os.path.join(TMP, f'k_cal{'_d' if dark else ''}.png'), full_page=True)
            if not dark: print((await pg.inner_text('#app'))[:600].replace('\n',' | '))
            await pg.evaluate("location.hash='#/year/2026'"); await asyncio.sleep(0.6)
            await pg.screenshot(path=os.path.join(TMP, f'k_year{'_d' if dark else ''}.png'), full_page=True)
            if not dark: print((await pg.inner_text('#app'))[:700].replace('\n',' | '))
            print('errors', errs)
        await b.close()
asyncio.run(main()); srv.kill()
