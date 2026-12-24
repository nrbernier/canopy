"""Scripted walk through the forest: climbs, circles a trunk, leaps, and reports how smooth it was.
Needs Playwright with Chrome (pip install playwright) and `npm start` running in another terminal."""
import asyncio, json, os, sys, time
from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = open(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, 'check-movement.js')).read()
FLAGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']  # works without a GPU

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(channel='chrome', args=FLAGS)
        page = await browser.new_page(viewport={'width': 800, 'height': 450})
        page.on('pageerror', lambda e: print('PAGE ERROR', str(e)[:600]))
        await page.goto(f"http://localhost:{os.environ.get('PORT', 8123)}/index.html?q=medium&test=1")
        start = time.time()
        while time.time() - start < 300:
            ready, failed = await page.evaluate('[window.ready, window.failed]')
            if failed: sys.exit('failed: ' + failed)
            if ready: break
            await asyncio.sleep(.3)
        for row in await page.evaluate(SCRIPT): print(json.dumps(row)[:1500])
        await browser.close()

asyncio.run(main())
