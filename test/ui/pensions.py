import os, tempfile
HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', '..', 'docs')
FIX = os.path.join(HERE, '..', 'fixtures')
TMP = tempfile.gettempdir()
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,'-m','http.server','8800','-d',DOCS],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width':390,'height':844}, device_scale_factor=2)
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8800/?demo#/bank'); await asyncio.sleep(0.5)
        await pg.click('[data-act=bankHow][data-v=paste]'); await asyncio.sleep(0.3)
        await pg.fill('#bankPaste', '20/12/2026  TESCO SUPERSTORE 4412 BRISTOL  23.45\n21/12/2026  OCTOPUS ENERGY LTD REF 99812  95.00\n22/12/2026  RANDOM NEW SHOP  5.00')
        await pg.click('[data-act=bankPasteGo]'); await asyncio.sleep(0.6)
        for r in await pg.locator('.bank-line, .bank-row, li:has(.bank-cat)').all_inner_texts(): print(r.replace('\n',' | ')[:160])
        await pg.screenshot(path=os.path.join(TMP,'b1.png'))
        print(errs); await b.close()
asyncio.run(main()); srv.terminate()
