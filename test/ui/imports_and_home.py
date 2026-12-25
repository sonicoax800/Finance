import os, tempfile
HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', '..', 'docs')
FIX = os.path.join(HERE, '..', 'fixtures')
TMP = tempfile.gettempdir()
import asyncio, subprocess, sys, json
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,'-m','http.server','8811','-d',DOCS],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width':390,'height':844}, device_scale_factor=2)
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await pg.goto('http://localhost:8811/?demo#/'); await asyncio.sleep(0.6)
        info = await pg.evaluate("""() => { const L = window.__mfsStore.ledger; const s = L.schedules.find(s => s.template.account === 'cur' && !s.template.to && s.next);
          L.accounts.find(a=>a.id==='isa') ; return { s: s && { payee: s.template.payee, amount: s.template.amount, next: s.next }, accts: L.accounts.map(a=>a.id) } }""")
        print(info)
        s = info['s']
        # add a plain payment in cur that's really a transfer to the ISA
        await pg.evaluate("""() => window.__mfsStore.apply({ type: 'upsertTxn', txn: { id: 'pt1', date: '2026-12-21', account: 'cur', amount: -30000, payee: 'Transfer to ISA', category: null, to: null } })""")
        def d(iso): y,m,dd = iso.split('-'); return f'{dd}/{m}/{y}'
        csv = 'Date,Description,Amount\n' + f"{d(s['next'])},{s['payee'].upper()} DD,{s['amount']/100*1.08:.2f}\n" + '22/12/2026,NEW CAFE LTD,-4.20\n'
        open(os.path.join(TMP,'cur.csv'),'w').write(csv)
        await pg.evaluate("location.hash='#/bank'"); await asyncio.sleep(0.4)
        await pg.select_option('#bankAcct', 'cur')
        await pg.set_input_files('input[data-act=bankFile]', os.path.join(TMP,'cur.csv')); await asyncio.sleep(0.5)
        await pg.click('[data-act=bankMapped]'); await asyncio.sleep(0.5)
        print('review1:', (await pg.inner_text('.card')).replace('\n',' | ')[:300])
        print([x.replace('\n',' ') for x in await pg.locator('.bank-row').all_inner_texts()])
        await pg.click('[data-act=bankGo]'); await asyncio.sleep(0.6)
        st = await pg.evaluate(f"""() => {{ const L = window.__mfsStore.ledger; return L.schedules.filter(x => x.template.payee === {json.dumps(s['payee'])}).map(x => x.next) }}""")
        print('schedule now next:', st)
        # second import, same format, into the ISA: should skip the column step and pair the transfer
        open(os.path.join(TMP,'isa.csv'),'w').write('Date,Description,Amount\n22/12/2026,FROM CURRENT,300.00\n')
        isa = 'fix'
        await pg.evaluate("location.hash='#/bank'"); await asyncio.sleep(0.4)
        await pg.select_option('#bankAcct', isa)
        await pg.set_input_files('input[data-act=bankFile]', os.path.join(TMP,'isa.csv')); await asyncio.sleep(0.6)
        print('step skipped:', await pg.locator('[data-act=bankMapped]').count() == 0)
        print([x.replace('\n',' ') for x in await pg.locator('.bank-row').all_inner_texts()])
        await pg.click('[data-act=bankGo]'); await asyncio.sleep(0.6)
        print('pt1 gone:', await pg.evaluate("!window.__mfsStore.ledger.transactions.some(t=>t.id==='pt1')"), 'transfer:', await pg.evaluate(f"window.__mfsStore.ledger.transactions.filter(t=>t.to==='{isa}' && t.account==='cur' && t.amount===-30000).length"))
        # receipt
        await pg.evaluate("location.hash='#/acct/cur'"); await asyncio.sleep(0.4)
        await pg.click('.fab'); await asyncio.sleep(0.4)
        await pg.set_input_files('.scan-add input', os.path.join(FIX,'receipt.jpg')); await asyncio.sleep(12)
        print('receipt:', await pg.input_value('.modal [name=payee]'), await pg.input_value('.modal [name=amount]'), await pg.input_value('.modal [name=date]'), '|', await pg.inner_text('.attach-lab'))
        await pg.keyboard.press('Escape')
        # home customise
        await pg.evaluate("location.hash='#/'"); await asyncio.sleep(0.4)
        await pg.click('[data-act=homeEdit]'); await asyncio.sleep(0.3)
        await pg.uncheck('.modal [name=show_chart]'); await pg.check('.modal [name=pin_cur]'); await pg.click('.modal button.primary'); await asyncio.sleep(0.5)
        print('favourites:', await pg.locator('.group-head h2', has_text='Favourites').count(), 'spark:', await pg.locator('.hero svg').count())
        print(errs); await b.close()
asyncio.run(main()); srv.terminate()
