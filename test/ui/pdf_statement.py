import os, tempfile
HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', '..', 'docs')
FIX = os.path.join(HERE, '..', 'fixtures')
TMP = tempfile.gettempdir()
import asyncio, subprocess, sys, base64
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,'-m','http.server','8818','-d',DOCS],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
b64 = base64.b64encode(open(os.path.join(FIX,'statement.pdf'),'rb').read()).decode()
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={'width':390,'height':844}, device_scale_factor=2)
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: m.type=='error' and errs.append(m.text))
        dl=[]; pg.on('dialog', lambda d: (dl.append(d.message), asyncio.ensure_future(d.accept())))
        await pg.goto('http://localhost:8818/?demo#/'); await asyncio.sleep(0.7)
        await pg.evaluate(f"""() => {{ const bin = atob('{b64}'); const u = new Uint8Array(bin.length); for (let i=0;i<bin.length;i++) u[i]=bin.charCodeAt(i);
          window.__mfsStore.storage.files['Inbox/Nationwide 6819 statement.pdf'] = new Blob([u], {{ type: 'application/pdf' }}); }}""")
        await pg.evaluate("location.hash='#/inbox'"); await asyncio.sleep(0.3); await pg.click('[data-act=inboxRefresh]'); await asyncio.sleep(0.5)
        await pg.click('[data-act=inboxImport]'); await asyncio.sleep(3)
        print((await pg.inner_text('#app'))[:900].replace('\n',' | '))
        await pg.screenshot(path=os.path.join(TMP,'i_pdf.png'), full_page=True)
        print('dialogs', dl, 'errors', errs)
        await b.close()
asyncio.run(main()); srv.kill()
