"""Scripted visits to the forest. Each check-*.js drives the real game in a real browser and reports what it measured:
movement, paws, leaps, the shore and the outer trees, and the birds.
Needs Playwright with Chrome (pip install playwright) and `npm start` running in another terminal.
Run all of them, or name some: python3 tools/check.py tools/check-birds.js"""
import asyncio, glob, json, os, subprocess, sys, time
from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPTS = sys.argv[1:] or sorted(glob.glob(os.path.join(HERE, 'check-*.js')))
FLAGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']  # works without a GPU

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(channel='chrome', args=FLAGS)
        for path in SCRIPTS:
            print('---', os.path.basename(path), flush=True)
            page = await browser.new_page(viewport={'width': 800, 'height': 450})
            page.on('pageerror', lambda e: print('PAGE ERROR', str(e)[:600]))
            page.on('console', lambda m: print(m.text, flush=True) if m.type == 'log' and not m.text.startswith('[') else None)
            await page.goto(f"http://localhost:{os.environ.get('PORT', 8123)}/index.html?q={os.environ.get('DETAIL', 'medium')}&test=1")
            start = time.time()
            while time.time() - start < 300:
                ready, failed = await page.evaluate('[window.ready, window.failed]')
                if failed: sys.exit('failed: ' + failed)
                if ready: break
                await asyncio.sleep(.3)
            for row in await page.evaluate(open(path).read()): print(json.dumps(row)[:1500], flush=True)
            await page.close()
        await browser.close()

subprocess.run([sys.executable, os.path.join(HERE, 'offline.py'), '--check'], check=True)
asyncio.run(main())
