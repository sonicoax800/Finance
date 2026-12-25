import os, tempfile
HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', '..', 'docs')
FIX = os.path.join(HERE, '..', 'fixtures')
TMP = tempfile.gettempdir()
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,'-m','http.server','8785','-d',DOCS],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width':390,'height':844}, device_scale_factor=2)
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        U='http://localhost:8785/?demo'
        await pg.goto(U+'#/'); await asyncio.sleep(0.6)
        # loan
        await pg.goto(U+'#/acct/mtg'); await asyncio.sleep(0.5)
        print('LOAN', (await pg.inner_text('.panel.loan'))[:300].replace('\n',' | '))
        await pg.fill('.overpay input','200'); await pg.press('.overpay input','Tab'); await asyncio.sleep(0.3)
        print('OVER', await pg.inner_text('.overpay'))
        await pg.locator('.panel.loan').screenshot(path=os.path.join(TMP,'r_loan.png'))
        await pg.click('button[data-act=loanSetup]'); await asyncio.sleep(0.3); await pg.click('.modal form button.primary'); await asyncio.sleep(0.4)
        await pg.goto(U+'#/bills'); await asyncio.sleep(0.4)
        print('SCHED', [ (await pg.inner_text(f'.sched >> nth={i}')).replace('\n',' | ') for i in range(await pg.locator('.sched').count())][-2:])
        # bulk recategorise + undo
        await pg.goto(U+'#/search'); await asyncio.sleep(0.4)
        await pg.fill('.search','Tesco'); await asyncio.sleep(0.6)
        await pg.click('button[data-act=selStart]'); await asyncio.sleep(0.2); await pg.click('button[data-act=selAll]'); await asyncio.sleep(0.2)
        await pg.screenshot(path=os.path.join(TMP,'r_sel.png'))
        await pg.click('button[data-act=bulkCat]'); await asyncio.sleep(0.3)
        await pg.select_option('.modal select[name=category]', label='Home'); await pg.click('.modal form button.primary'); await asyncio.sleep(0.5)
        print('undo chip', await pg.locator('.undo-chip').count())
        await pg.screenshot(path=os.path.join(TMP,'r_undo.png'))
        await pg.click('.undo-chip'); await asyncio.sleep(0.5)
        print('toast after undo', await pg.locator('.toast').all_inner_texts())
        # payees
        await pg.goto(U+'#/payees'); await asyncio.sleep(0.4); print('PAYEES', (await pg.inner_text('main'))[:200].replace('\n',' | '))
        # custom report
        await pg.goto(U+'#/reports/custom'); await asyncio.sleep(0.5)
        print('REP rows', await pg.locator('table.rep tr').count())
        await pg.screenshot(path=os.path.join(TMP,'r_rep.png'), full_page=False)
        # attachment
        await pg.goto(U+'#/acct/cur'); await asyncio.sleep(0.4)
        await pg.click('.reg a.row >> nth=0'); await asyncio.sleep(0.3)
        open(os.path.join(TMP,'receipt.png'),'wb').write(open(os.path.join(FIX,'image.png'),'rb').read())
        await pg.set_input_files('.attach input[type=file]',os.path.join(TMP,'receipt.png')); await asyncio.sleep(0.5)
        print('ATT', await pg.inner_text('.attach-list'))
        await pg.click('.modal form button.primary'); await asyncio.sleep(0.4)
        print('clip', await pg.locator('.reg .clip').count())
        await pg.click('.reg a.row >> nth=0'); await asyncio.sleep(0.3); await pg.click('.attach-list .link'); await asyncio.sleep(0.6)
        print('viewer', await pg.locator('.viewer img').count())
        await pg.screenshot(path=os.path.join(TMP,'r_view.png'))
        # desktop quick entry
        d = await b.new_page(viewport={'width':1280,'height':900}); d.on('pageerror', lambda e: errs.append(str(e)))
        await d.goto(U+'#/acct/cur'); await asyncio.sleep(0.6)
        n0 = await d.locator('.reg a.row').count()
        await d.fill('form.quick [name=payee]','Tesco'); await d.press('form.quick [name=payee]','Tab'); await asyncio.sleep(0.2)
        await d.fill('form.quick [name=out]','12.34'); await d.press('form.quick [name=out]','Enter'); await asyncio.sleep(0.5)
        focused = await d.evaluate('document.activeElement.name')
        print('quick', n0, '->', await d.locator('.reg a.row').count(), 'focus', focused, (await d.inner_text('.reg a.row >> nth=0')).replace('\n',' | '))
        await d.click('h1'); await d.keyboard.press('n'); await asyncio.sleep(0.3); print('N opens', await d.locator('.modal').count())
        await d.keyboard.press('Escape'); await asyncio.sleep(0.2); print('Esc closes', await d.locator('.modal').count())
        await d.screenshot(path=os.path.join(TMP,'r_desk.png'))
        for r in ['#/help/loans','#/help/keyboard','#/more','#/reports/custom']:
            await pg.goto(U+r); await asyncio.sleep(0.3)
        print('ERR', errs); await b.close()
asyncio.run(main()); srv.terminate()
