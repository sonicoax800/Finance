# Pay records: one PDF of a year's payslips plus a P60 and P11D, split into one PDF per pay date,
# taught once, checked against the P60, and the reports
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
        S = "window.__mfsStore.ledger"
        await pg.goto('http://localhost:8874/?demo#/more'); await asyncio.sleep(1)
        if not await pg.query_selector('a[href="#/pay"]'): errs.append('no Pay records in More')
        await pg.evaluate("location.hash='#/pay'"); await asyncio.sleep(0.5)
        await (await pg.query_selector('[data-act=payFiles]')).set_input_files(PDF)
        if not await wait(pg, '[data-act=paySave]'): errs.append('not read')
        t = await pg.inner_text('main')
        if 'Payslips\n12' not in t.replace('\t', '\n'): errs.append('expected 12 payslips: ' + t[:400])
        await pg.screenshot(path='/tmp/pay-ready.png', full_page=True)
        await pg.click('a[href="#/pay/teach"]'); await asyncio.sleep(0.5)
        if not await pg.query_selector('[data-teach]'): errs.append('no teach screen')
        if 'Check:' not in await pg.inner_text('[data-teach]'): errs.append('guesses did not add up')
        await pg.screenshot(path='/tmp/pay-teach.png', full_page=True)
        await pg.click('[data-act=payTeachSave]'); await asyncio.sleep(0.6)
        await wait(pg, '[data-act=paySave]', 5)
        await pg.click('[data-act=paySave]')
        for _ in range(150):
            n = await pg.evaluate(f"({S}.settings.pay?.slips || []).length")
            if n: break
            await asyncio.sleep(0.2)
        if n != 12: errs.append(f'{n} payslips saved')
        files = await pg.evaluate("Object.keys(window.__mfsStore.storage.files || {}).filter(k => k.startsWith('Attachments/pay/'))")
        if len([f for f in files if 'Payslips/' in f]) != 12: errs.append(f'split into {len(files)} files: {files[:3]}')
        if 'Attachments/pay/Payslips/Payslip 2025-12-28.pdf' not in files: errs.append('December payslip not named by pay date')
        if not any('P60s/P60 2025-26.pdf' in f for f in files): errs.append('P60 not saved')
        pages = await pg.evaluate("(async () => { const b = window.__mfsStore.storage.files['Attachments/pay/Payslips/Payslip 2025-12-28.pdf']; const lib = await import('./vendor/pdf-lib/pdf-lib.esm.min.js'); return (await lib.PDFDocument.load(new Uint8Array(await b.arrayBuffer()))).getPageCount(); })()")
        if pages != 2: errs.append(f'December payslip has {pages} pages')
        await asyncio.sleep(0.5)
        await pg.screenshot(path='/tmp/pay-home.png', full_page=True)
        for path, want in [('#/pay/years', 'Take-home'), ('#/pay/p60', '1 of 1 match'), ('#/pay/allowance', 'You could still pay in'), ('#/pay/benefits', 'Medical insurance')]:
            await pg.evaluate(f"location.hash='{path}'"); await asyncio.sleep(0.6)
            t = await pg.inner_text('main')
            if want not in t: errs.append(f'{path}: missing {want!r}')
            await pg.screenshot(path=f"/tmp/pay-{path.split('/')[-1]}.png", full_page=True)
            if (await pg.evaluate('document.documentElement.scrollWidth')) > 390: errs.append(f'{path} scrolls sideways')
        # use in the tax estimate
        await pg.evaluate("location.hash='#/pay/year-2025'"); await asyncio.sleep(0.5)
        btn = await pg.query_selector('[data-act=payUseTax]')
        if btn:
            await btn.click(); await asyncio.sleep(0.4)
            if (await pg.evaluate(f"{S}.settings.income[2025]")) != 9125004 + 131000: errs.append('tax estimate not set')
        else: errs.append('no use-in-tax button')
        await b.close()
    print('errors', errs)
try: asyncio.run(main())
finally: srv.terminate()
