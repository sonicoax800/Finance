# Pensions > Income > Income target: tax years, modes for each pot and account, top-ups, 40% check
import os, re
HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(HERE, '..', '..', 'docs')
import asyncio, subprocess, sys
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8859', '-d', DOCS], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
async def main():
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': 390, 'height': 844})
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8859/?demo#/pensions/income'); await asyncio.sleep(1)
        await pg.click('.target-link'); await asyncio.sleep(0.6)
        ids = await pg.evaluate("(() => { const a = window.__mfsStore.ledger.accounts; return { sipp: a.find(x => x.name === 'SIPP').id, isa: a.find(x => /stocks/i.test(x.name)).id, sav: a.find(x => x.type === 'savings').id }; })()")
        # the biggest pot starts on fill the gap, staying under 40%
        if await pg.input_value(f'[data-src="{ids["sipp"]}"] select[data-act=tgMode]') != 'fill': errs.append('biggest pot should start on fill')
        # start date: tax years from 2027/28
        await pg.fill('input[data-act=tgStartDate]', '2027-04-30'); await asyncio.sleep(0.5)
        await pg.click('[data-fold=table] > summary'); await asyncio.sleep(0.2)
        first = await pg.inner_text('.tg-table tbody tr td')
        if not first.startswith('2027/28'): errs.append('first tax year: ' + first)
        # ISA: interest only, topped up from savings each April
        await pg.select_option(f'[data-src="{ids["isa"]}"] select[data-act=tgMode]', 'interest'); await asyncio.sleep(0.4)
        await pg.select_option(f'[data-src="{ids["isa"]}"] select[data-act=tgTopFrom]', ids['sav']); await asyncio.sleep(0.4)
        src = await pg.evaluate("window.__mfsStore.ledger.settings.penTarget.sources")
        if src[ids['isa']].get('mode') != 'interest' or src[ids['isa']]['topUp'].get('from') != ids['sav'] or src[ids['isa']]['topUp'].get('amount') != 2000000: errs.append('ISA choices not saved: ' + str(src[ids['isa']]))
        res = await pg.inner_text(f'[data-src="{ids["isa"]}"] .tg-res')
        if 'interest' not in res: errs.append('ISA result: ' + res)
        # a % of a pot
        await pg.select_option(f'[data-src="{ids["sipp"]}"] select[data-act=tgMode]', 'pct'); await asyncio.sleep(0.4)
        await pg.fill(f'[data-src="{ids["sipp"]}"] input[data-act=tgPct]', '6'); await pg.press(f'[data-src="{ids["sipp"]}"] input[data-act=tgPct]', 'Tab'); await asyncio.sleep(0.4)
        if (await pg.evaluate("window.__mfsStore.ledger.settings.penTarget.sources"))[ids['sipp']].get('pct') != 6: errs.append('% not saved')
        # 40% check shows either way
        head = await pg.inner_text('.tg-head')
        if '40%' not in head: errs.append('no 40% check')
        if len(await pg.query_selector_all('svg.chart')) < 2: errs.append('expected two charts')
        # today's money: the target is level after the first part-year
        await pg.click('[data-act=tgMoney][data-v=today]'); await asyncio.sleep(0.4)
        tg = await pg.eval_on_selector_all('.tg-table tbody tr td:nth-last-child(2)', 'r => r.slice(1).map(x => x.textContent)')
        if len(set(tg)) != 1: errs.append("in today's money the target should be level: " + str(set(tg)))
        w = await pg.evaluate('document.documentElement.scrollWidth')
        if w > 390: errs.append(f'sideways scroll {w}')
        await b.close()
    print('errors', errs)
asyncio.run(main()); srv.kill()
