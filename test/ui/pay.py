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
        # a P45: its three parts kept as one PDF, named by the leaving date and filed in 2026/27
        await (await pg.query_selector('[data-act=payFiles]')).set_input_files(os.path.join(HERE, '..', 'fixtures', 'p45_made_up.pdf'))
        if not await wait(pg, '[data-act=paySave]'): errs.append('P45 not read')
        t = await pg.inner_text('main')
        if 'P45s' not in t or 'Save 1 PDF' not in t: errs.append('P45 not recognised: ' + t[:300])
        await pg.click('[data-act=paySave]'); await asyncio.sleep(1.5)
        files = await pg.evaluate("Object.keys(window.__mfsStore.storage.files || {}).filter(k => k.startsWith('Attachments/pay/P45s/'))")
        if files != ['Attachments/pay/P45s/P45 2027-01-31.pdf']: errs.append(f'P45 saved as {files}')
        t = await pg.inner_text('main')
        if '2026/27' not in t or 'P45, left 31 Jan 2027' not in t: errs.append('P45 not listed: ' + t[:300])
        # a P45 as a picture: read with the text reader and saved as a one-page PDF
        await pg.evaluate("location.hash='#/pay'"); await asyncio.sleep(0.4)
        await (await pg.query_selector('[data-act=payFiles]')).set_input_files(os.path.join(HERE, '..', 'fixtures', 'p45_made_up.png'))
        if not await wait(pg, '[data-act=paySave]', 90): errs.append('P45 picture not read')
        t = await pg.inner_text('main')
        if 'P45s' not in t: errs.append('P45 picture not recognised: ' + t[:400])
        if await pg.query_selector('[data-act=payFixDate]'):
            await pg.fill('[data-act=payFixDate] >> nth=0', '2027-01-30'); await pg.dispatch_event('[data-act=payFixDate] >> nth=0', 'change')
        await pg.click('[data-act=paySave]'); await asyncio.sleep(2)
        files = await pg.evaluate("Object.keys(window.__mfsStore.storage.files || {}).filter(k => k.startsWith('Attachments/pay/P45s/'))")
        pic = [f for f in files if f != 'Attachments/pay/P45s/P45 2027-01-31.pdf']
        if not pic and 'Attachments/pay/P45s/P45 2027-01-31.pdf' not in files: errs.append(f'P45 picture saved as {files}')
        kind = await pg.evaluate("(async () => { const k = Object.keys(window.__mfsStore.storage.files).filter(k => k.startsWith('Attachments/pay/P45s/')).pop(); const b = window.__mfsStore.storage.files[k]; const head = new TextDecoder().decode(new Uint8Array(await b.slice(0, 5).arrayBuffer())); return head; })()")
        if kind != '%PDF-': errs.append(f'picture not saved as a PDF: {kind}')
        await pg.evaluate("sessionStorage.setItem('payOpen', '2025/26'); location.hash = '#/more'"); await asyncio.sleep(0.3)
        await pg.evaluate("location.hash='#/pay'"); await asyncio.sleep(0.5)
        # open one: the PDF viewer
        await pg.click('.py-year[open] [data-act=payOpen] >> nth=0'); await asyncio.sleep(1)
        # delete one
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        n0 = len(await pg.query_selector_all('[data-act=payDel]'))
        await pg.evaluate("document.querySelector('.modal-close, [data-close]')?.click()")
        await pg.evaluate("location.hash='#/pay'"); await asyncio.sleep(0.4)
        await pg.click('.py-year[open] [data-act=payDel] >> nth=-1'); await asyncio.sleep(0.6)
        if len(await pg.query_selector_all('[data-act=payDel]')) != n0 - 1: errs.append('not deleted')
        # a P11D form: spaced letters, the year only in a form box; then one changed after saving
        await pg.evaluate("location.hash='#/pay'"); await asyncio.sleep(0.4)
        await (await pg.query_selector('[data-act=payFiles]')).set_input_files(os.path.join(HERE, '..', 'fixtures', 'p11d_form.pdf'))
        await wait(pg, '[data-act=paySave]')
        t = await pg.inner_text('main')
        if 'P11Ds\n1' not in t.replace('\t', '\n') or 'Check' in t: errs.append('P11D form not recognised: ' + t[:300])
        await pg.click('[data-act=paySave]'); await asyncio.sleep(1.5)
        files = await pg.evaluate("Object.keys(window.__mfsStore.storage.files || {})")
        if 'Attachments/pay/P11Ds/P11D 2025-26.pdf' not in files: errs.append(f'P11D form saved as {[f for f in files if "P11D" in f or "undated" in f]}')
        # an unrecognised page: set it as a P11D before saving
        await (await pg.query_selector('[data-act=payFiles]')).set_input_files(os.path.join(HERE, '..', 'fixtures', 'card_statement.pdf'))
        await wait(pg, '[data-act=paySave]')
        if await pg.query_selector('[data-act=payFixKind]'):
            await pg.select_option('[data-act=payFixKind] >> nth=0', 'p11d'); await asyncio.sleep(0.3)
            await pg.select_option('[data-act=payFixYear] >> nth=0', '2023'); await asyncio.sleep(0.3)
            if 'P11Ds' not in await pg.inner_text('main'): errs.append('kind change not shown')
            await pg.click('[data-act=payCancel]')
        else: errs.append('no check list for an unrecognised PDF')
        # change a saved payslip into a P11D: renamed and moved in OneDrive
        await pg.evaluate("location.hash='#/pay'"); await asyncio.sleep(0.4)
        sid = await pg.evaluate("window.__mfsStore.ledger.settings.pay.docs.find(d => d.file.path.endsWith('Payslip 2025-05-28.pdf')).id")
        await pg.click(f'[data-act=payEdit][data-id="{sid}"]'); await asyncio.sleep(0.4)
        await pg.select_option('.modal select[name=kind], dialog select[name=kind], form select[name=kind]', 'p11d')
        await pg.select_option('form select[name=ty]', '2024')
        await pg.click('form button.primary'); await asyncio.sleep(0.8)
        files = await pg.evaluate("Object.keys(window.__mfsStore.storage.files || {})")
        if 'Attachments/pay/P11Ds/P11D 2024-25.pdf' not in files or 'Attachments/pay/Payslips/Payslip 2025-05-28.pdf' in files: errs.append('not moved: ' + str([f for f in files if 'P11D' in f]))
        await pg.screenshot(path='/tmp/pay-fixed.png', full_page=True)
        await b.close()
    print('errors', errs)
try: asyncio.run(main())
finally: srv.terminate()
