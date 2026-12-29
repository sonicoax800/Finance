# Income plan extras: stress tests, care, saved plans, report, this tax year; Income tab leads with the plan;
# accounts not updated for a while are flagged
import os
HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', '..', 'docs')
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8862', '-d', DOCS], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
async def main():
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': 390, 'height': 844})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await pg.goto('http://localhost:8862/?demo#/pensions/income'); await asyncio.sleep(1)
        # the Income tab leads with the plan; the older views are folded under it
        if not await pg.query_selector('.ip-summary'): errs.append('no plan summary on Income')
        if not await pg.query_selector('details.ip-older'): errs.append('older views not folded')
        await pg.click('.ip-summary a[href="#/target"]'); await asyncio.sleep(0.8)
        text = await pg.inner_text('main')
        if 'If things go worse than planned' not in text: errs.append('no stress card')
        # care costs: turning it on is saved and raises the target from that age
        await pg.check('[data-act=tgCare]'); await asyncio.sleep(0.6)
        care = await pg.evaluate("window.__mfsStore.ledger.settings.penTarget.care")
        if not care or not care.get('on'): errs.append('care not saved')
        await pg.uncheck('[data-act=tgCare]'); await asyncio.sleep(0.6)
        # saved plans: save, change the target, load it back
        await pg.evaluate("location.hash='#/target/compare'"); await asyncio.sleep(0.8)
        await pg.fill('#scName', 'Plan A'); await pg.click('[data-act=scSave]'); await asyncio.sleep(0.6)
        await pg.evaluate("window.__mfsStore.apply({ type: 'setSettings', settings: { penTarget: { ...window.__mfsStore.ledger.settings.penTarget, monthly: 300000 } } })"); await asyncio.sleep(0.6)
        if len(await pg.query_selector_all('.ip-scen')) != 2: errs.append('expected current plus one saved plan')
        await pg.click('[data-act=scLoad]'); await asyncio.sleep(0.8)
        if (await pg.evaluate("window.__mfsStore.ledger.settings.penTarget.monthly")) != 450000: errs.append('saved plan not loaded')
        # report: a printable page that fits the screen
        await pg.evaluate("location.hash='#/target/report'"); await asyncio.sleep(1)
        if not await pg.query_selector('.ip-report h1'): errs.append('no report')
        if (await pg.evaluate('document.documentElement.scrollWidth')) > 390: errs.append('report scrolls sideways')
        # what can I take: stress cases and what the family gets
        await pg.evaluate("location.hash='#/target/take'"); await asyncio.sleep(1.5)
        t = await pg.inner_text('main')
        for want in ('Early 30% fall', 'What your family gets', 'Inheritance tax'):
            if want not in t: errs.append('take screen missing: ' + want)
        # an account with nothing new for months is flagged
        await pg.evaluate("""(() => { const s = window.__mfsStore; const a = s.ledger.accounts.find(x => x.type === 'savings');
          s.apply({ type: 'bulkDelete', ids: s.ledger.transactions.filter(t => (t.account === a.id || t.to === a.id) && t.date > '2026-08-01').map(t => t.id) });
          s.apply({ type: 'upsertTxn', txn: { id: 'old1', date: '2026-08-01', account: a.id, amount: 100, payee: 'Interest' } }); })()""")
        await pg.evaluate("location.hash='#/'"); await asyncio.sleep(0.8)
        if not await pg.query_selector('a.notice[href="#/stale"]'): errs.append('no stale notice')
        if not await pg.query_selector('.chip.stale'): errs.append('no stale chip on the account')
        await pg.click('a.notice[href="#/stale"]'); await asyncio.sleep(0.6)
        if 'Easy access saver' not in await pg.inner_text('main'): errs.append('stale list missing the account')
        await b.close()
    print('errors', errs)
asyncio.run(main()); srv.kill()
