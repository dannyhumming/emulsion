#!/usr/bin/env python3
"""Run this after every change, before committing:  python3 tools/stamp.py

It writes the list of modules into index.html, and the list of files with their fingerprints into sw.js. Phones compare that list with what they have, fetch only
what changed, and open the new version at the next start. Without this step a change never reaches the phone.
With --check it changes nothing and fails if sw.js is out of date."""
import hashlib, json, pathlib, re, sys, time

root = pathlib.Path(__file__).resolve().parent.parent
# everything the app needs to open and work without a network. The depth lens (models/, ort.wasm.gz) is fetched on demand.
parts = ['index.html', 'app.css', 'manifest.webmanifest', 'film.json', 'js/*.js', 'fonts/*.woff2', 'img/*', 'icons/icon-180.png', 'icons/icon-192.png', 'vendor/*.js', 'vendor/ort/*.js']
# the page asks for its modules all at once instead of discovering them one by one
page = root / 'index.html'; html = page.read_text(); top, more = html.split('<!-- modules, written by tools/stamp.py -->\n', 1); _, bottom = more.split('<!-- end of modules -->', 1)
mods = sorted(p.name for p in (root / 'js').glob('*.js') if not p.name.endswith('worker.js') and p.name != 'raw.js')
fresh = top + '<!-- modules, written by tools/stamp.py -->\n' + ''.join(f'<link rel="modulepreload" href="js/{m}">\n' for m in mods) + '<!-- end of modules -->' + bottom
if '--check' in sys.argv: fresh == html or sys.exit('index.html is out of date: run python3 tools/stamp.py')
else: page.write_text(fresh)
files = sorted({p.relative_to(root).as_posix() for g in parts for p in root.glob(g) if p.is_file()})
sums = {f: hashlib.sha256((root / f).read_bytes()).hexdigest()[:16] for f in files}
version = re.search(r"VERSION = '([^']+)'", (root / 'js/version.js').read_text()).group(1)
sw = root / 'sw.js'; text = sw.read_text(); head, rest = text.split('// stamp\n', 1); _, tail = rest.split('// end of stamp', 1)
body = json.dumps(sums, separators=(',', ':')); build = version + '-' + hashlib.sha256((body + head + tail).encode()).hexdigest()[:8]
# the time tells phones which of two copies is the newer one. It only moves when something has really changed
was = re.search(r"const MADE = (\d+), BUILD = '([^']+)'", rest); made = int(was.group(1)) if was and was.group(2) == build else int(time.time())
new = f"{head}// stamp\nconst MADE = {made}, BUILD = '{build}', FILES = {body};\n// end of stamp{tail}"
if '--check' in sys.argv:
    sys.exit(0 if new == text else 'sw.js is out of date: run python3 tools/stamp.py')
sw.write_text(new); print(f'{build}: {len(files)} files, {sum((root / f).stat().st_size for f in files) / 1e6:.1f} MB')
