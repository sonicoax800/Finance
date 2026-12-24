import asyncio, subprocess, sys, json
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,'-m','http.server','8807','-d','/home/claude/finance-repo/docs'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
ROUTES = ['#/', '#/acct/cur', '#/acct/sav0', '#/bills', '#/bills', '#/search', '#/reports', '#/reports/custom', '#/reports/budgets', '#/reports/plan', '#/reports/tax', '#/reports/invest', '#/health', '#/pensions', '#/pensions/income', '#/pensions/tax', '#/payees', '#/categories', '#/more', '#/cat/Groceries', '#/reconcile/cur']
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width':390,'height':844})
        cdp = await pg.context.new_cdp_session(pg)
        if len(sys.argv) > 1: await cdp.send('Emulation.setCPUThrottlingRate', {'rate': float(sys.argv[1])})
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        t = await pg.evaluate("performance.now()")
        await pg.goto('http://localhost:8807/?demo=big#/'); await pg.wait_for_selector('main', timeout=60000); await asyncio.sleep(1)
        print('first load to accounts:', round(await pg.evaluate("performance.now()")), 'ms since nav start')
        res = {}
        for r in ROUTES:
            ms = await pg.evaluate("""(r) => new Promise((res) => { const t0 = performance.now(); const main = document.querySelector('#app');
              const done = () => requestAnimationFrame(() => res(Math.round(performance.now() - t0)));
              if (location.hash === r) { location.hash = '#/x'; }
              window.addEventListener('hashchange', () => setTimeout(done, 0), { once: true }); location.hash = r; })""", r)
            res[r] = ms
        for k, v in res.items(): print(f'{v:6d} ms  {k}')
        # search typing
        await pg.evaluate("location.hash='#/search'"); await asyncio.sleep(0.5)
        t0 = await pg.evaluate("performance.now()"); await pg.fill('.search', 'Tesco'); await pg.wait_for_selector('#results a.row'); t1 = await pg.evaluate("performance.now()")
        print('search Tesco:', round(t1 - t0), 'ms')
        # adding a transaction (apply + save + render)
        ms = await pg.evaluate("""() => { const t0 = performance.now(); return (window.__mfsStore ? window.__mfsStore.apply({ type: 'upsertTxn', txn: { id: 'perf1', date: '2026-12-01', account: 'cur', amount: -100, payee: 'Test', category: null, to: null } }).then(() => Math.round(performance.now() - t0)) : -1); }""")
        print('apply one change:', ms, 'ms')
        print(errs); await b.close()
asyncio.run(main()); srv.terminate()
