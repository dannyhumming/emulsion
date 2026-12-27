// Emulsion: start-up, and the one loop that draws everything.
import { Fresh } from './fresh.js'; import { S, eng, startEngine, canvas, loadProfiles } from './core.js'; import { Store } from './store.js'; import { $, toast } from './ui.js'; import { Intro, here } from './intro.js'; import { Finder } from './finder.js'; import { Roll } from './roll.js'; import { Dark } from './dark.js';
import { Settings } from './settings.js'; import { Sound, wake } from './sound.js'; import { Camera } from './camera.js'; import { finish } from './film.js'; import { VERSION, NEWS } from './version.js';

const show = id => Intro.show(id), once = k => { try { const v = sessionStorage.getItem(k); sessionStorage.removeItem(k); return !!v; } catch (e) { return false; } };
const why = e => {
  const n = e?.name || ''; if (/NotAllowed|Security/.test(n)) return here.app ? 'The camera was not allowed. Tap the button and your phone asks again.' : here.iphone ? 'The camera is blocked. In iPhone Settings, open Apps, then Chrome, and switch Camera on.' : 'The camera is blocked for this page. Allow it in the address bar, then try again.';
  if (/NotFound|Overconstrained/.test(n) || !Camera.possible) return 'There is no camera here. You can practise on this scene or import pictures.'; if (/NotReadable|Abort/.test(n)) return 'Another app is holding the camera. Close it and try again.'; return 'The camera did not open: ' + (e?.message || n || 'unknown reason');
};
const hello = () => here.app && here.iphone ? 'Your iPhone asks for the camera each time you start Emulsion. Nothing you shoot leaves this phone.' : 'Nothing you shoot leaves this device.';
let refused = false;
// A phone that has said no only asks again after a fresh start. If the answer came at once, nobody was asked at all:
// then the phone only wants a tap first.
function blocked(e, atOnce) { const no = /NotAllowed|Security/.test(e?.name || ''); refused = no && here.app && !atOnce; const b = $('#openShutter'); b.disabled = false; b.textContent = refused ? 'Ask me again' : 'Open the shutter'; Intro.enter(); Intro.say(no && atOnce ? hello() : why(e)); }
async function openCamera(quiet) {
  if (refused && !quiet) { try { sessionStorage.setItem('ask', 1); } catch (e) { /* asks anyway */ } location.reload(); return; } const b = $('#openShutter'); b.disabled = true; b.textContent = 'Opening'; const t = performance.now();
  try { await Finder.open(quiet); await go(); b.disabled = false; b.textContent = 'Open the shutter'; } catch (e) { console.warn('camera', e.name, e.message); blocked(e, quiet && performance.now() - t < 500); }
}
async function go() { show('camera'); await Finder.enter(); }
function toRoll() { Finder.leave(); show('rollview'); Roll.enter(); }

const views = { intro: Intro, camera: Finder, dark: Dark };
const relayout = () => views[S.view]?.layout?.();
async function boot() {
  Intro.init({ camera: () => { wake(); openCamera(); }, practice: () => { wake(); Finder.practice(); go(); } });
  try { await startEngine(); } catch (e) { Intro.enter(); $('#introline').textContent = 'This browser cannot run the film engine.'; Intro.say(String(e.message || e)); $('#openShutter').hidden = $('#practice').hidden = true; console.error(e); return; }
  addEventListener('gpu-lost', () => { Intro.enter(); Intro.say('The phone stopped the graphics twice, probably to save memory. Close some apps and open Emulsion again.'); }); setTimeout(() => once('lost'), 60000);
  window.__em = { S, eng, Finder, Roll, Dark, Store, Settings, Fresh }; const loop = t => { requestAnimationFrame(loop); if (eng.lost) return; try { views[S.view]?.frame(t); } catch (e) { if (!loop.said) { loop.said = 1; console.error(e); toast('Drawing failed: ' + e.message, 8000); } } };
  await Store.init(); Object.assign(S.set, await Store.get('settings', {})); Sound.on = S.set.sound; S.mode = S.set.mode === 'film' ? 'film' : 'photo'; await loadProfiles(); await Store.quiet();
  const latest = () => { const i = Roll.items[0]; if (i) Roll.print(i).then(() => { if (i.thumb && Roll.items[0] === i) Finder.showThumb(i.thumb); }, () => {}); };
  Settings.on = { camera: () => openCamera(), sample: () => { toRoll(); Roll.sample(); } }; Finder.init({ roll: toRoll, settings: () => Settings.open(), taken: it => { Roll.add(it); if (S.view === 'roll' && !Roll.sel) Roll.draw(); }, blocked }); Roll.init({ back: () => { go(); latest(); }, open: id => Dark.open(id) }); Dark.init({ view: () => show('dark'), roll: toRoll, title: (a, b, c) => Finder.title(a, b, c) });
  let rt; addEventListener('resize', () => { relayout(); clearTimeout(rt); rt = setTimeout(relayout, 260); }); addEventListener('orientationchange', () => setTimeout(relayout, 320));
  document.addEventListener('touchmove', e => { if (e.cancelable && !e.target.closest?.('.strip,.prow,.groups,.grid,.sheet,.selbar')) e.preventDefault(); }, { passive: false }); for (const k of ['gesturestart', 'dblclick']) document.addEventListener(k, e => e.preventDefault());
  addEventListener('pagehide', () => Dark.flush()); document.addEventListener('visibilitychange', () => { if (document.hidden) Dark.flush(); });
  const auto = Camera.possible && (S.set.camOK || once('ask')); Intro.enter(auto); if (!auto) Intro.say(Camera.possible ? hello() : why()); requestAnimationFrame(loop); await Roll.load(); Roll.count(); latest(); rescue().then(latest); setTimeout(() => Store.delBlob('~out').catch(() => {}), 4000);
  if (document.fonts?.ready) document.fonts.ready.then(() => { if (S.view === 'intro') Intro.layout(); }); if (auto) openCamera(true);
  Fresh.busy = () => !!Finder.rec || !!Dark.working || Finder.pending > 0; setTimeout(() => Fresh.start(), 1200); const was = await Store.get('version', null); if (was !== VERSION) { Store.set('version', VERSION); if (was && NEWS) setTimeout(() => toast(NEWS, 7000), 5000); } window.__ready = 1; once('again');
}
// a film that was being shot when the app was closed is put back together
async function rescue() {
  const it = await Store.get('filming', null); if (!it) return; const from = it.id + '~rec', again = (it.tries || 0) > 0; it.tries = (it.tries || 0) + 1; await Store.set('filming', it);
  try { const raw = await Store.blob(from); if (raw?.size > 2e5) { await finish(it, raw, 0, again); delete it.tries; it.rev = Date.now(); it.fps ||= 24; it.n = (await Store.get('counter', 0)) + 1; await Store.set('counter', it.n); await Store.putItem(it); Roll.add(it); toast('The film that was cut off has been saved', 4000); } } catch (e) { Roll.err = e; } if ((await Store.get('filming', null))?.id === it.id) await Store.set('filming', null); await Store.delBlob(from).catch(() => {});
}
boot().catch(window.trouble);
