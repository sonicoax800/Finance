import os, tempfile
HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', '..', 'docs')
FIX = os.path.join(HERE, '..', 'fixtures')
TMP = tempfile.gettempdir()
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,'-m','http.server','8813','-d',DOCS],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={'width':390,'height':844}, device_scale_factor=2)
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8813/?demo#/'); await asyncio.sleep(0.7)
        await pg.evaluate("location.hash='#/property'"); await asyncio.sleep(0.4)
        await pg.click('[data-act=rentalSetup]'); await asyncio.sleep(0.4)
        # add rent + a repair in this tax year to current account
        await pg.evaluate("""() => { const L = window.__mfsStore.ledger; const c = (n) => L.categories.find(x => x.name === n).id;
          window.__mfsStore.apply({ type: 'upsertTxn', txn: { id: 'r1', date: '2026-11-01', account: 'cur', amount: 95000, payee: 'Tenant', category: c('Rental: Rent received') } });
          window.__mfsStore.apply({ type: 'upsertTxn', txn: { id: 'r2', date: '2026-11-10', account: 'cur', amount: -32000, payee: 'Plumber', category: c('Rental: Repairs') } });
          window.__mfsStore.apply({ type: 'upsertTxn', txn: { id: 'r3', date: '2025-11-10', account: 'cur', amount: 85000, payee: 'Tenant', category: c('Rental: Rent received') } }); }""")
        await asyncio.sleep(0.3)
        for h in ['property','sa/2025','reports/tax','estate','gifts','more']:
            await pg.evaluate(f"location.hash='#/{h}'"); await asyncio.sleep(0.5)
            await pg.screenshot(path=os.path.join(TMP, f't_{h.replace('/','_')}.png'), full_page=True)
            print(h, (await pg.inner_text('#app'))[:700].replace('\n',' | '))
        await pg.evaluate("location.hash='#/gifts'"); await asyncio.sleep(0.3)
        await pg.click('[data-act=giftEdit]'); await asyncio.sleep(0.3)
        await pg.fill('.modal [name=to]', 'Sarah'); await pg.fill('.modal [name=date]', '2023-06-01'); await pg.fill('.modal [name=amount]', '400000')
        await pg.click('.modal button.primary'); await asyncio.sleep(0.4)
        await pg.click('[data-act=ihtStatus][data-v=couple]'); await asyncio.sleep(0.4)
        await pg.fill('[data-f=partner]', '250000'); await pg.press('[data-f=partner]','Tab'); await asyncio.sleep(0.4)
        await pg.screenshot(path=os.path.join(TMP,'t_gifts2.png'), full_page=True)
        print('gifts2', (await pg.inner_text('#app'))[:1400].replace('\n',' | '))
        await pg.evaluate("location.hash='#/estate'"); await asyncio.sleep(0.3)
        await pg.fill('[data-f=will]', 'With Smith & Co'); await pg.press('[data-f=will]','Tab'); await asyncio.sleep(0.3)
        print('estate will', await pg.evaluate("window.__mfsStore.ledger.settings.estate.will"))
        print('errors', errs)
        await b.close()
asyncio.run(main()); srv.kill()
