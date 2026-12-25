import os, tempfile
HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', '..', 'docs')
FIX = os.path.join(HERE, '..', 'fixtures')
TMP = tempfile.gettempdir()
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,'-m','http.server','8817','-d',DOCS],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={'width':390,'height':844}, device_scale_factor=2)
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        dl=[]; pg.on('dialog', lambda d: (dl.append(d.message), asyncio.ensure_future(d.accept())))
        await pg.goto('http://localhost:8817/?demo#/'); await asyncio.sleep(0.7)
        await pg.evaluate("""() => { const s = window.__mfsStore.storage;
          s.files['Inbox/Nationwide 6819 Dec.csv'] = new Blob(['Date,Description,Amount\\n20/12/2026,NEW CAFE,-4.20\\n21/12/2026,BOOKSHOP,-12.99\\n'], { type: 'text/csv' });
          s.files['Inbox/statement.pdf'] = new Blob(['%PDF'], { type: 'application/pdf' });
          s.files['Inbox/Imported/old.csv'] = new Blob(['x']); }""")
        await pg.evaluate("location.hash='#/inbox'"); await asyncio.sleep(0.4)
        await pg.click('[data-act=inboxRefresh]'); await asyncio.sleep(0.6)
        print('inbox:', (await pg.inner_text('#app'))[:700].replace('\n',' | '))
        print('guess:', await pg.eval_on_selector('select[data-act=inboxPick]', 'e => e.options[e.selectedIndex].text'))
        await pg.screenshot(path=os.path.join(TMP,'i_inbox.png'), full_page=True)
        await pg.click('[data-act=inboxImport]'); await asyncio.sleep(0.8)
        print('hash', await pg.evaluate('location.hash'), (await pg.inner_text('#app'))[:300].replace('\n',' | '))
        if await pg.locator('[data-act=bankMapped]').count(): await pg.click('[data-act=bankMapped]'); await asyncio.sleep(0.5)
        await pg.click('[data-act=bankGo]'); await asyncio.sleep(1)
        print('after import hash', await pg.evaluate('location.hash'))
        print('files', await pg.evaluate("Object.keys(window.__mfsStore.storage.files)"))
        print('remembered', await pg.evaluate("window.__mfsStore.ledger.settings.inboxAccounts"))
        await pg.evaluate("location.hash='#/'"); await asyncio.sleep(0.5)
        print('notice:', 'statement' in (await pg.inner_text('#app')).lower())
        print('dialogs', dl, 'errors', errs)
        await b.close()
asyncio.run(main()); srv.kill()
