# Future entries in a register: "Due" sits under the date, and they can be limited to the next 7 days.
import os, asyncio, subprocess, sys, tempfile
HERE = os.path.dirname(os.path.abspath(__file__)); DOCS = os.path.join(HERE, '..', '..', 'docs'); TMP = tempfile.gettempdir()
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,'-m','http.server','8842','-d',DOCS],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width':390,'height':844}, device_scale_factor=2)
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8842/?demo#/'); await asyncio.sleep(1)
        await pg.evaluate("""() => { const d = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
          window.__mfsStore.apply({ type: 'upsertTxn', txn: { id: 'f3', date: '2027-12-30', account: 'cur', amount: -1000, payee: 'Next year subscription' } }, { type: 'upsertTxn', txn: { id: 'f1', date: d(3), account: 'cur', amount: -4500, payee: 'Gym membership with a long name' } },
            { type: 'upsertTxn', txn: { id: 'f2', date: d(20), account: 'cur', amount: -12000, payee: 'Car insurance' } }); }""")
        await pg.evaluate("location.hash='#/acct/cur'"); await asyncio.sleep(0.6)
        n_all = await pg.locator('.row.txn.future').count()
        await pg.click('[data-act=regFuture][data-v=week]'); await asyncio.sleep(0.5)
        n_week = await pg.locator('.row.txn.future').count()
        hidden = await pg.inner_text('.reg-hidden')
        print('future rows all/week:', n_all, n_week, '|', hidden)
        if not (n_all >= 3 and n_week == n_all - 2): errs.append('7-day filter wrong')
        # the date column and "Due" must not overlap the payee
        box = await pg.evaluate("""() => { const r = document.querySelector('.row.txn.future'); const d = r.querySelector('.d').getBoundingClientRect(), p = r.querySelector('.p').getBoundingClientRect(); return [d.right, p.left]; }""")
        if box[0] > box[1] + 1: errs.append(f'date overlaps payee {box}')
        await pg.screenshot(path=os.path.join(TMP, 'reg_future.png'))
        await pg.click('[data-act=regFuture][data-v=all]'); await asyncio.sleep(0.4)
        # every date, this year or another, fits its column
        over = await pg.evaluate("""() => [...document.querySelectorAll('.row.txn')].filter(r => { const d = r.querySelector('.d'), p = r.querySelector('.p'); return d && p && d.scrollWidth > d.clientWidth + 1 || (d.getBoundingClientRect().right > p.getBoundingClientRect().left + 1); }).length""")
        if over: errs.append(f'{over} dates overlap the payee')
        if await pg.locator('.row.txn.future').count() != n_all: errs.append('show all failed')
        print('errors', errs); await b.close()
asyncio.run(main()); srv.kill()
