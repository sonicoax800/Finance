import os, asyncio, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__)); DOCS = os.path.join(HERE, '..', '..', 'docs')
from playwright.async_api import async_playwright
srv = subprocess.Popen([sys.executable,'-m','http.server','8820','-d',DOCS],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page()
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:8820/?demo#/help/review'); await asyncio.sleep(1)
        t = await pg.inner_text('#app'); print('help loaded:', 'Year in review' in t and 'Good to know' in t)
        if not ('Year in review' in t): errs.append('help not loaded')
        print('errors', errs); await b.close()
asyncio.run(main()); srv.kill()
