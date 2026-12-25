"""Writes the list of game files, with their fingerprints, into sw.js. Run it before every commit that changes the game:
python3 tools/offline.py          (--check only says whether the list is current)
Phones that have the game stored compare fingerprints and download only what changed."""
import glob, hashlib, json, os, re, sys
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
names = ['index.html', 'manifest.webmanifest'] + sorted(f for p in ('js/*.js', 'lib/*.js', 'tex/*', 'icons/*.png') for f in glob.glob(p) if f != 'js/debug.js')
files = {n: hashlib.sha256(open(n, 'rb').read()).hexdigest() for n in names}
text = open('sw.js').read(); new = re.sub(r'const FILES = \{.*?\};', lambda m: 'const FILES = ' + json.dumps(files, indent=1) + ';', text, count=1, flags=re.S)
if '--check' in sys.argv: sys.exit(0 if new == text else 'sw.js is out of date: run python3 tools/offline.py')
open('sw.js', 'w').write(new); print(len(files), 'files,', round(sum(os.path.getsize(n) for n in names) / 1e6, 1), 'MB')
