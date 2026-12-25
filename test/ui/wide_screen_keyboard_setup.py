import os, tempfile
HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', '..', 'docs')
FIX = os.path.join(HERE, '..', 'fixtures')
TMP = tempfile.gettempdir()
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,'-m','http.server','8816','-d',DOCS],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={'width':1180,'height':820}, device_scale_factor=1)
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8816/?demo#/'); await asyncio.sleep(0.8)
        for h in ['', 'more', 'review/2026-11', 'reports', 'whatif']:
            await pg.evaluate(f"location.hash='#/{h}'"); await asyncio.sleep(0.6)
            await pg.screenshot(path=os.path.join(TMP, f'w_{h.replace('/','_') or 'home'}.png'))
        # keyboard: tab to a row li and press enter
        await pg.evaluate("location.hash='#/review/2026-11'"); await asyncio.sleep(0.4)
        n = await pg.evaluate("document.querySelectorAll('li[role=button][tabindex]').length"); print('kbd rows', n)
        await pg.focus('li[role=button]'); await pg.keyboard.press('Enter'); await asyncio.sleep(0.4)
        print('modal open via keyboard:', await pg.locator('.modal').count(), await pg.evaluate("document.activeElement.tagName+':'+(document.activeElement.name||document.activeElement.textContent.slice(0,20))"))
        await pg.keyboard.press('Escape'); await asyncio.sleep(0.2)
        print('modal closed:', await pg.locator('.modal').count(), 'focus back:', await pg.evaluate("document.activeElement.getAttribute('role')"))
        await pg.evaluate("location.hash='#/reports'"); await asyncio.sleep(0.6); print('chart labels:', await pg.evaluate("[...document.querySelectorAll('.chart-host[role=img]')].map(h=>h.getAttribute('aria-label')).slice(0,3)"))
        # setup wizard on an empty demo? use the wizard steps in demo
        p2 = await b.new_page(viewport={'width':390,'height':844}, device_scale_factor=2)
        p2.on('pageerror', lambda e: errs.append(str(e)))
        await p2.goto('http://localhost:8816/?demo#/setup'); await asyncio.sleep(0.7)
        await p2.fill('[name=dob]', '1970-05-12'); await p2.fill('[name=income]', '62000'); await p2.click('[data-act=setupAbout]'); await asyncio.sleep(0.4)
        await p2.screenshot(path=os.path.join(TMP,'w_setup1.png'))
        await p2.click('[data-act=setupAddRow]'); await asyncio.sleep(0.2); await p2.fill('[name=name0]', 'Monzo'); await p2.fill('[name=bal0]', '1200'); await p2.select_option('[name=type1]', 'credit'); await p2.fill('[name=name1]', 'Amex'); await p2.fill('[name=bal1]', '300')
        await p2.click('[data-act=setupAccounts]'); await asyncio.sleep(0.4)
        print('accts:', await p2.evaluate("window.__mfsStore.ledger.accounts.slice(-2).map(a=>[a.name,a.type,a.opening])"), await p2.evaluate("window.__mfsStore.ledger.settings.income"))
        await p2.click('[data-act=setupNext]'); await asyncio.sleep(0.3); await p2.click('[data-act=setupNext]'); await asyncio.sleep(0.3)
        await p2.screenshot(path=os.path.join(TMP,'w_setup5.png'))
        await p2.click('[data-act=setupDone]'); await asyncio.sleep(0.4); print('done ->', await p2.evaluate('location.hash'))
        await p2.evaluate("location.hash='#/more'"); await asyncio.sleep(0.4)
        print('install row:', await p2.locator('.install-row').count())
        await p2.click('.install-row'); await asyncio.sleep(0.3); print('install modal:', (await p2.inner_text('.modal'))[:120].replace('\n',' | '))
        print('errors', errs)
        await b.close()
asyncio.run(main()); srv.kill()
