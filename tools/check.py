#!/usr/bin/env python3
"""A quick look at whether the app still works, on a phone-sized Chromium with a pretend camera:  python3 tools/check.py

Needs playwright and pillow (pip install playwright pillow, playwright install chromium). It takes a picture, checks the
untouched original, survives an empty canvas, develops and saves, films, opens without a network and renews itself. It cannot
stand in for a real iPhone. Screenshots land in the folder given as an argument."""
import base64, io, os, pathlib, shutil, subprocess, sys, tempfile, threading
from PIL import Image
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(pathlib.Path(__file__).parent)); from serve import server
root = pathlib.Path(__file__).resolve().parent.parent; shots = sys.argv[1] if len(sys.argv) > 1 else None; bad = []
def check(what, ok, note=''):
    print(('ok   ' if ok else 'FAIL ') + what + (f'  ({note})' if note != '' else '')); ok or bad.append(what)

check('sw.js knows every file', subprocess.run([sys.executable, root / 'tools/stamp.py', '--check'], capture_output=True).returncode == 0, 'run tools/stamp.py if not')
web = server(8779); threading.Thread(target=web.serve_forever, daemon=True).start(); url = 'http://localhost:8779/emulsion/'
# colour patches, once as the camera stream delivers them and once as a kept original, both through the same film
TWICE = """async () => {
  const m = await import('./js/photo.js'), P = await import('./js/looks.js'), E = __em.eng, F = __em.Finder, W = 960, H = 720, c = document.createElement('canvas'), d = document.createElement('canvas'); F.paused = true; c.width = d.width = W; c.height = d.height = H;
  const cols = ['#808080', '#d9a07c', '#b01e23', '#1f6b35', '#ff2a1e', '#20ff30', '#2a3cff', '#ffb030', '#ff30c0', '#ffffff', '#f4e6c8', '#30c8ff'], g = c.getContext('2d'); cols.forEach((k, i) => { g.fillStyle = k; g.fillRect(i % 4 * 240, (i / 4 | 0) * 240, 240, 240); });
  const L = { ...P.complete(P.PROFILES[0].look), grain: 0, vignette: 0, edge: 0, dust: 0, aspect: '4:3' }, item = { src: 'still', look: L, geo: { tall: false } };
  const seen = () => { const r = E.rt('twice', W, H, { byte: true }); E.render(L, m.geoOf(item), W, H, { key: 'tw', target: r, seed: 7, p3: true }); E.gl.bindFramebuffer(E.gl.FRAMEBUFFER, r.fb); const b = E.read(0, 0, W, H); return cols.flatMap((_, i) => { const k = ((H - 1 - ((i / 4 | 0) * 240 + 120)) * W + i % 4 * 240 + 120) * 4; return [b[k], b[k + 1], b[k + 2]]; }); };
  E.useCamera(); E.upload(c, W, H, { p3: false }); const live = seen(); m.p3ctx(d).drawImage(c, 0, 0); await m.loadStill(E, await new Promise(r => d.toBlob(r, 'image/jpeg', .97)), item); const kept = seen(); F.paused = false; F.dirty = true; return Math.max(...live.map((v, i) => Math.abs(v - kept[i])));
}"""
SHARE = "Object.defineProperty(navigator,'standalone',{get:()=>true});window.shared=[];navigator.canShare=d=>!!d.files?.length;navigator.share=async d=>{for(const f of d.files||[])shared.push([f.name,f.type,f.size])}"
with sync_playwright() as pw:
    exe = shutil.which('google-chrome') or shutil.which('chromium')
    def phone():
        x = pw.chromium.launch_persistent_context(tempfile.mkdtemp(), executable_path=exe, viewport={'width': 393, 'height': 793}, device_scale_factor=1, is_mobile=True, has_touch=True, permissions=['camera', 'microphone'],
            args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'])
        x.add_init_script(SHARE); g = x.new_page(); g.on('pageerror', lambda e: errors.append(str(e))); g.on('console', lambda m: m.type == 'error' and errors.append(m.text)); return x, g
    errors = []; x, g = phone()
    snap = lambda n: shots and (os.makedirs(shots, exist_ok=True), g.screenshot(path=f'{shots}/{n}.png'))
    live = lambda: g.wait_for_function("window.__ready&&__em.Finder.got&&__em.Finder.source==='camera'", timeout=90000)
    kept = lambda n: g.wait_for_function(f'__em.Roll.items.length==={n}&&!__em.Finder.pending', timeout=90000)
    original = lambda: Image.open(io.BytesIO(base64.b64decode(g.evaluate("async()=>{const u=new Uint8Array(await (await __em.Store.blob(__em.Roll.items[0].id)).arrayBuffer());let s='';for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode(...u.subarray(i,i+8192));return btoa(s)}"))))
    g.goto(url); g.wait_for_function('window.__ready', timeout=90000); g.wait_for_timeout(1500); snap('1 opening'); g.click('#openShutter'); live(); g.wait_for_timeout(1500); snap('2 camera')
    g.click('#bShutter'); kept(1); im = original(); im.load(); lo, hi = im.convert('L').getextrema(); size = g.evaluate('()=>[__em.Finder.cam.info().w,__em.Finder.cam.info().h]')
    check('a picture is kept at full size', list(im.size) == size, im.size); check('it is a picture, not an empty canvas', hi - lo > 20); check('it knows its date', 306 in im.getexif()); check('it carries wide colour', b'Display P3' in (im.info.get('icc_profile') or b'').replace(b'\0', b''))
    g.evaluate("()=>{const o=window.__o=CanvasRenderingContext2D.prototype.drawImage;CanvasRenderingContext2D.prototype.drawImage=function(i,...a){if(this.canvas.width>300&&i instanceof HTMLVideoElement)return;return o.call(this,i,...a)}}")
    g.click('#bShutter'); kept(2); im = original(); lo, hi = im.convert('L').getextrema(); check('an empty canvas is caught', hi - lo > 20 and list(im.size) == size, g.evaluate('()=>__em.Roll.items[0].via')); g.evaluate('()=>{CanvasRenderingContext2D.prototype.drawImage=window.__o}')
    gap = g.evaluate(TWICE); check('a kept picture looks like the viewfinder', gap <= 14, f'largest gap {gap} of 255, on pure and clipped colours')
    g.click('#bRoll'); g.wait_for_timeout(600); snap('3 roll'); g.click('.cell'); g.wait_for_function('__em.Dark.ready', timeout=60000); g.wait_for_timeout(800); snap('4 darkroom')
    g.click('#bExport'); g.wait_for_timeout(500); g.click('.sheet .big'); g.wait_for_function("shared.length||document.querySelector('.final')", timeout=180000)
    if g.locator('.final').count(): g.click('.sheet .big'); g.wait_for_timeout(500)
    got = g.evaluate('()=>shared'); check('a developed picture reaches the phone', len(got) == 1 and got[0][1] == 'image/jpeg' and got[0][2] > 50000, got)
    g.click('#dBack'); g.wait_for_timeout(400); g.click('#rBack'); live(); g.click('#mFilm'); g.wait_for_timeout(2500); g.click('#bShutter'); g.wait_for_function('__em.Finder.rec&&__em.Finder.rec.n>2', timeout=60000); g.click('#bShutter'); g.wait_for_function('__em.Roll.items.length===3', timeout=90000); film = g.evaluate('()=>{const i=__em.Roll.items[0];return [i.kind,i.type,i.dur,i.odd||""]}'); check('a film is kept', film[0] == 'film' and film[2] > 1 and not film[3], film)
    g.wait_for_function('navigator.serviceWorker.controller', timeout=60000); x.set_offline(True); g.goto(url); live(); check('it opens without a network, with everything still there', g.evaluate('()=>__em.Roll.items.length') == 3)
    x.close()
    # a phone that has this version gets the next one by itself and keeps its pictures. Drawing without a graphics chip would hold
    # the browser up for a minute, so the page draws slowly here
    spot = pathlib.Path(tempfile.mkdtemp()) / 'site'; shutil.copytree(root, spot, ignore=shutil.ignore_patterns('.git', 'models')); web = server(8778, spot); threading.Thread(target=web.serve_forever, daemon=True).start(); url = 'http://localhost:8778/emulsion/'
    x, g = phone(); x.add_init_script("const R=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=f=>window.slow?setTimeout(()=>R(f),1000):R(f)"); g.goto(url); g.wait_for_function('window.__ready&&navigator.serviceWorker.controller', timeout=90000); g.click('#openShutter'); live(); g.click('#bShutter'); kept(1)
    (spot / 'js/version.js').write_text("export const VERSION = '99';\nexport const NEWS = '';\n"); subprocess.run([sys.executable, spot / 'tools/stamp.py'], check=True, capture_output=True)
    g.goto(url); g.wait_for_function('window.__ready', timeout=90000); g.evaluate('()=>{window.slow=1}'); g.wait_for_function('__em.Fresh.ready', timeout=90000); g.goto(url); g.wait_for_function('window.__ready', timeout=90000); g.wait_for_timeout(500)
    got = g.evaluate("async()=>[(await import('./js/version.js')).VERSION,__em.Roll.items.length,(await caches.keys()).filter(k=>k.startsWith('emulsion-app-')).length]"); check('it renews itself and keeps the pictures', got == ['99', 1, 1], got)
    check('no errors on the way', not errors, errors[:3]); x.close()
sys.exit(1 if bad else print('all fine'))
