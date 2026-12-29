# Pay records: one PDF of a year's payslips plus a P60 and P11D, split into one PDF each and listed to open
import os
HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', '..', 'docs')
PDF = os.path.join(HERE, '..', 'fixtures', 'payslips_2025.pdf')
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8874', '-d', DOCS], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
async def wait(pg, sel, t=40):
    for _ in range(t * 5):
        if await pg.query_selector(sel): return True
        await asyncio.sleep(0.2)
    return False
async def main():
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': 390, 'height': 844})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8874/?demo#/more'); await asyncio.sleep(1)
        if not await pg.query_selector('a[href="#/pay"]'): errs.append('no Pay records in More')
        await pg.evaluate("location.hash='#/pay'"); await asyncio.sleep(0.5)
        await (await pg.query_selector('[data-act=payFiles]')).set_input_files(PDF)
        if not await wait(pg, '[data-act=paySave]'): errs.append('not read')
        if 'Save 14 PDFs' not in await pg.inner_text('main'): errs.append('expected 14 PDFs: ' + (await pg.inner_text('main'))[:300])
        await pg.click('[data-act=paySave]')
        for _ in range(150):
            if await pg.query_selector('.py-docs'): break
            await asyncio.sleep(0.2)
        files = await pg.evaluate("Object.keys(window.__mfsStore.storage.files || {}).filter(k => k.startsWith('Attachments/pay/'))")
        if len([f for f in files if 'Payslips/' in f]) != 12: errs.append(f'split into {len(files)} files')
        if 'Attachments/pay/Payslips/Payslip 2025-12-28.pdf' not in files: errs.append('December payslip not named by pay date')
        if 'Attachments/pay/P60s/P60 2025-26.pdf' not in files or 'Attachments/pay/P11Ds/P11D 2025-26.pdf' not in files: errs.append('P60 or P11D not saved')
        pages = await pg.evaluate("(async () => { const b = window.__mfsStore.storage.files['Attachments/pay/Payslips/Payslip 2025-12-28.pdf']; const lib = await import('./vendor/pdf-lib/pdf-lib.esm.min.js'); return (await lib.PDFDocument.load(new Uint8Array(await b.arrayBuffer()))).getPageCount(); })()")
        if pages != 2: errs.append(f'December payslip has {pages} pages')
        t = await pg.inner_text('main')
        if '2025/26' not in t or 'Payslip, 28 Mar 2026' not in t or 'P60' not in t: errs.append('list missing: ' + t[:300])
        await pg.screenshot(path='/tmp/pay-list.png', full_page=True)
        if (await pg.evaluate('document.documentElement.scrollWidth')) > 390: errs.append('scrolls sideways')
        # open one: the PDF viewer
        await pg.click('[data-act=payOpen] >> nth=0'); await asyncio.sleep(1)
        # delete one
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        n0 = len(await pg.query_selector_all('[data-act=payDel]'))
        await pg.evaluate("document.querySelector('.modal-close, [data-close]')?.click()")
        await pg.evaluate("location.hash='#/pay'"); await asyncio.sleep(0.4)
        await pg.click('[data-act=payDel] >> nth=-1'); await asyncio.sleep(0.6)
        if len(await pg.query_selector_all('[data-act=payDel]')) != n0 - 1: errs.append('not deleted')
        await b.close()
    print('errors', errs)
try: asyncio.run(main())
finally: srv.terminate()
