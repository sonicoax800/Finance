import os, tempfile
HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', '..', 'docs')
FIX = os.path.join(HERE, '..', 'fixtures')
TMP = tempfile.gettempdir()
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,'-m','http.server','8812','-d',DOCS],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for dark in (False, True):
            pg = await b.new_page(viewport={'width':390,'height':844}, device_scale_factor=2, color_scheme='dark' if dark else 'light')
            errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto('http://localhost:8812/?demo#/'); await asyncio.sleep(0.7)
            for h in ['review/2026-11','subscriptions','whatif','reports','more']:
                await pg.evaluate(f"location.hash='#/{h}'"); await asyncio.sleep(0.5)
                if h=='reports':
                    t = pg.locator('[data-tab=plan], [data-act=repTab][data-id=plan]')
                    if await t.count(): await t.first.click(); await asyncio.sleep(0.4)
                n=h.replace('/','_')+('_d' if dark else '')
                await pg.screenshot(path=os.path.join(TMP, f's_{n}.png'), full_page=True)
                if not dark: print(h, (await pg.inner_text('main, #app'))[:500].replace('\n',' | '))
            if not dark:
                await pg.evaluate("location.hash='#/whatif'"); await asyncio.sleep(0.4)
                await pg.fill('[data-f=extra]', '300'); await pg.press('[data-f=extra]','Tab'); await asyncio.sleep(0.4)
                print('after extra:', (await pg.locator('section.card').first.inner_text()).replace('\n',' | '))
            print('errors', errs)
        await b.close()
asyncio.run(main()); srv.kill()
