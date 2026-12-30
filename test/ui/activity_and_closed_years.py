import os, tempfile
HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', '..', 'docs')
FIX = os.path.join(HERE, '..', 'fixtures')
TMP = tempfile.gettempdir()
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,'-m','http.server','8815','-d',DOCS],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={'width':390,'height':844}, device_scale_factor=2)
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        dialogs=[]
        async def ond(d):
            dialogs.append(d.message); await (d.accept() if len(dialogs) != 2 else d.dismiss())
        pg.on('dialog', lambda d: asyncio.ensure_future(ond(d)))
        await pg.goto('http://localhost:8815/?demo#/'); await asyncio.sleep(0.7)
        print('notice:', (await pg.inner_text('#app'))[:400].replace('\n',' | '))
        await pg.evaluate("location.hash='#/filecheck'"); await asyncio.sleep(0.4)
        print('filecheck:', (await pg.inner_text('section.card')).replace('\n',' | '))
        await pg.evaluate("location.hash='#/settings/more'"); await asyncio.sleep(0.5)
        await pg.select_option('[data-act=closeYear]', '2025'); await asyncio.sleep(0.4)   # dialog 1 accept
        lock = await pg.evaluate("window.__mfsStore.ledger.settings.lockedTo"); print('locked', lock)
        # try changing an old txn: dialog 2 dismissed -> should not change
        r = await pg.evaluate("""async () => { const L = window.__mfsStore.ledger; const t = L.transactions.find(t => t.date < '2026-04-01' && !t.inv);
            const before = t.amount; const res = await window.__mfsStore.apply({ type: 'upsertTxn', txn: { ...t, amount: t.amount - 100 } });
            return [res, before, L.transactions.find(x => x.id === t.id).amount] }""")
        print('guard (dismissed):', r)
        r = await pg.evaluate("""async () => { const L = window.__mfsStore.ledger; const t = L.transactions.find(t => t.date < '2026-04-01' && !t.inv);
            const before = t.amount; await window.__mfsStore.apply({ type: 'upsertTxn', txn: { ...t, amount: t.amount - 100 } });
            return [before, L.transactions.find(x => x.id === t.id).amount] }""")
        print('guard (accepted):', r, dialogs)
        await pg.evaluate("location.hash='#/activity'"); await asyncio.sleep(0.4)
        await pg.screenshot(path=os.path.join(TMP,'r_activity.png'))
        print('activity:', (await pg.inner_text('#app'))[:600].replace('\n',' | '))
        print('errors', errs)
        await b.close()
asyncio.run(main()); srv.kill()
