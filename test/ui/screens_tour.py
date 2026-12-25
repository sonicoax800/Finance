import os, tempfile
HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', '..', 'docs')
FIX = os.path.join(HERE, '..', 'fixtures')
TMP = tempfile.gettempdir()
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,'-m','http.server','8780','-d',DOCS],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width':390,'height':844}, device_scale_factor=2)
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None)
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        U='http://localhost:8780/?demo'
        await pg.goto(U); await pg.wait_for_selector('.hero'); await asyncio.sleep(0.5)
        await pg.screenshot(path=os.path.join(TMP,'n1.png'), full_page=True)
        shots = [('acct/sipp','n2'),('acct/gia','n3'),('securities','n4'),('security/vwrl','n5'),('reports/invest','n6'),('reports/budgets','n7'),('reports/plan','n8'),('reports/tax','n9'),('taxsummary/2026','n10'),('bills','n11'),('reconcile/cur','n12'),('rules','n13'),('bank','n14'),('backups','n15'),('settings','n16'),('more','n17')]
        for route, name in shots:
            await pg.goto(U+'#/'+route); await asyncio.sleep(0.6)
            await pg.screenshot(path=os.path.join(TMP, f'{name}.png'), full_page=True)
            print(route, 'ok', len(errs))
        print('ERR', errs[:10]); await b.close()
asyncio.run(main()); srv.terminate()
