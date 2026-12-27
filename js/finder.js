// The camera: live viewfinder through the chosen film, gestures, lenses, taking pictures and films.
import { S, eng, canvas, cur, changed, keepLast, keepSettings, place, fit, screenRatio, Strip, saveProfiles, addProfile, originalOf, complete, clone } from './core.js';
import { Camera } from './camera.js'; import { Store, uid } from './store.js'; import { ratio, lookCode } from './looks.js'; import { Share } from './share.js';
import { $, el, icon, setIcon, toast, hush, sheet, menu, ask, nameIt, Tune, fmt } from './ui.js';
import { p3ctx, wide, thumb, flat, empty, grab, encode, dated } from './photo.js'; import { Recorder, finish } from './film.js';
import { Sound, shutterSound, click, wake, levelOf, tap } from './sound.js'; import { drawStamp } from './stamp.js'; import { Depth } from './depth.js'; import { Level } from './level.js'; import { Awake } from './awake.js'; import { Engine } from './engine.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), wait = ms => new Promise(r => setTimeout(r, ms));
export const Finder = {
  cam: null, source: 'none', fresh: false, dirty: true, z: 1, digital: 1, seed: 1 + Math.random() * 9e4 | 0, sw: null, rec: null, gamut: { p3: null, a: 0, b: 0, n: 0 }, stats: { up: 0, draw: 0, n: 0 }, pending: 0, on: {},
  init(on) {
    this.on = on; const S1 = S.set;
    setIcon($('#bTimer'), 'timer'); setIcon($('#bGuide'), 'guide'); setIcon($('#bTorch'), 'torch'); setIcon($('#bFlip'), 'flip'); setIcon($('#bMore'), 'more'); setIcon($('#bTune'), 'tune');
    $('#bTimer').onclick = () => { S1.timer = { 0: 3, 3: 10, 10: 0 }[S1.timer]; keepSettings(); this.marks(); toast(S1.timer ? `Self-timer: ${S1.timer} seconds` : 'Self-timer off'); };
    $('#bGuide').onclick = () => { S1.guides = (S1.guides + 1) % 3; keepSettings(); this.marks(); }; $('#bTorch').onclick = async () => { await this.cam?.torch(!this.cam.torchOn); this.marks(); };
    $('#bFlip').onclick = () => this.turnAround(); $('#bMore').onclick = () => on.settings(); $('#bName').onclick = () => this.lookMenu(S.cur); $('#bAspect').onclick = () => this.shapeSheet(); $('#bTune').onclick = () => this.showTune($('#tune').hidden);
    $('#mPhoto').onclick = () => this.setMode('photo'); $('#mFilm').onclick = () => this.setMode('film'); $('#bRoll').onclick = () => on.roll(); $('#bShutter').onclick = () => this.press();
    this.strip = new Strip($('#strip'), { keep: true, current: () => S.cur, pick: i => this.pick(i), menu: i => this.lookMenu(i), add: () => this.saveLook(true), lookFor: i => i === S.cur ? this.now() : S.profiles[i].look });
    this.tune = new Tune($('#tune'), { look: () => S.look, home: () => cur().look, film: () => S.mode === 'film', status: () => ({ changed: changed(), text: changed() ? cur().name + ', changed' : cur().name }), save: () => this.saveLook(), undo: () => { S.look = clone(complete(cur().look)); this.edited(); this.layout(); }, change: (k, v, end) => { S.look[k] = v; this.edited(end); if (k === 'aspect') this.layout(); if (k === 'blur' || k === 'focusr') { this.drawSpot(true); this.wantDepth(); } } });
    this.gestures($('#pic')); document.addEventListener('visibilitychange', () => this.visibility()); $('#camera').addEventListener('pointerdown', () => this.stir(), { passive: true }); this.marks();
    Level.cb = () => this.held(); Level.refused = () => { S.set.turn = S.set.level = false; keepSettings(); this.held(); toast('All right. Pictures stay the way the screen stands.', 3600); };
  },
  // ---------- opening and closing
  async enter() {
    const c = this.source === 'camera' && !this.cam?.live ? this.again() : null;       // asked for first, while the tap that led here still counts
    S.view = 'camera'; this.marks(); this.strip.build(); this.refresh(); this.layout(); clearTimeout(this.rest); eng.setDepth(null); this.zm = null; this.ft = undefined; this.wantDepth(true); this.stir(); this.dirty = true; if (this.wantsLevel && !Level.on) Level.start(); await c;
    if (!S.set.seenTip && this.source !== 'none') { S.set.seenTip = 1; keepSettings(); setTimeout(() => toast('Swipe the picture sideways to change the look. Slide up or down for more or less light.', 5200), 1500); }
  },
  // the screen stays on for two minutes after the last touch
  stir() { Awake.hold('finder'); clearTimeout(this.dz); this.dz = setTimeout(() => Awake.free('finder'), 12e4); },
  leave() { this.showTune(false); clearTimeout(this.dz); Awake.free('finder'); clearTimeout(this.rest); this.rest = setTimeout(() => { if (S.view !== 'camera' && !this.rec) this.cam?.stop(); }, 15000); },
  async open(quiet) {
    if (!this.cam) { this.cam = new Camera(); this.cam.addEventListener('ended', () => { if (this.rec) this.stopFilm(); if (S.view === 'camera' && !document.hidden) this.again(); }); }
    const c = this.cam; c.facing = S.set.facing; this.opening = true; try { await c.start({ mode: S.mode, res: S.set.res, audio: S.mode === 'film' }); } catch (e) { this.err = e; throw e; } finally { this.opening = false; this.alive = performance.now(); this.nudged = 0; }
    this.source = 'camera'; eng.useCamera(); S.set.camOK = true; keepSettings(); this.gamut = { p3: this.gamut.p3, a: 0, b: 0, n: 0 }; this.z = c.zoom || 1; this.digital = c.digital || 1; this.watch(); if (S.set.hold) c.lockWhite(true);
    if (S.mode === 'film') Store.warm(); if (S.mode === 'film' && c.noMic && !quiet) toast('No microphone here, so this film will be silent.', 4200); this.lenses(); this.marks(); this.dirty = true;
  },
  async again() { if (this.opening) return; const t = performance.now(); try { await this.open(true); } catch (e) { this.on.blocked?.(e, performance.now() - t < 500); } },
  practice() { this.source = 'practice'; this.z = this.digital = 1; this.lenses(); this.marks(); },
  watch() { const v = this.cam.video, id = this.watchId = (this.watchId || 0) + 1; if (v.requestVideoFrameCallback) { const f = () => { if (id !== this.watchId) return; this.fresh = true; v.requestVideoFrameCallback(f); }; v.requestVideoFrameCallback(f); this.vfc = true; } else this.vfc = false; },
  // the camera is left open when the app goes to the background: the phone mutes it there by itself, and a muted camera
  // comes back without asking for permission again, while a stopped one asks after a minute
  visibility() { if (document.hidden) { if (this.rec) this.stopFilm(); return; } this.shown = performance.now(); this.nudged = 0; if (S.view !== 'camera' || this.source !== 'camera') return; this.stir(); if (this.cam?.live) this.cam.wake(); else this.again(); },
  // if no picture arrives, wake the player first, then open the camera anew, then say so
  nurse(t) {
    if (this.fresh) { this.alive = t; this.nudged = 0; return; } if (!this.cam?.live || this.opening || this.moving) { this.alive = t; return; } const d = t - Math.max(this.alive ||= t, this.shown || 0);
    if (d > 1200 && !this.nudged) { this.nudged = 1; this.cam.wake(); } else if (d > 3200 && this.nudged === 1) { this.nudged = 2; const s = performance.now(); this.again().then(() => { this.nudged = 2; this.alive = s; }); } else if (d > 9000 && this.nudged === 2) { this.nudged = 3; toast('The camera sends no picture. Close Emulsion completely and open it again.', 8000); }
  },
  async setMode(m) {
    if (this.rec || m === S.mode || this.moving) return; S.mode = m; S.set.mode = m; keepSettings(); this.marks(); this.tune.build(); this.dirty = true; if (this.source !== 'camera') return; this.moving = true; try { await this.open(); } catch (e) { S.mode = 'photo'; this.marks(); await this.again(); } this.moving = false; this.layout();
  },
  async turnAround() { if (this.source !== 'camera') { toast('There is only one side to this scene.'); return; } if (this.moving) return; this.moving = true; S.set.facing = S.set.facing === 'user' ? 'environment' : 'user'; this.cam.facing = S.set.facing; this.cam.deviceId = null; this.cam.zoom = 1; keepSettings(); try { await this.open(true); } catch (e) { S.set.facing = 'environment'; await this.again(); } this.moving = false; },
  // ---------- what is drawn
  now() { const l = complete(S.look); return S.ev ? { ...l, ev: clamp(l.ev + S.ev, -4, 4) } : l; },
  geo() { return { rot: 0, flip: this.source === 'camera' && S.set.facing === 'user', zoom: this.digital, cx: .5, cy: .5, tilt: 0, spot: S.spot, focus: this.f }; },
  // ---------- depth: measure the scene a few times a second, and pull focus smoothly
  async wantDepth(quiet) {
    if (!(S.look.blur > .005) || Depth.state !== 'off') return; let last = 0; const say = v => { const n = performance.now(); if (n - last > 400 && S.view === 'camera') { last = n; toast(`Fetching the depth lens, ${Math.round(v * 100)}%. Only this once.`, 6000); } };
    try { await Depth.load(quiet ? null : say); if (S.view === 'camera' && S.look.blur > .005 && !S.set.depthTip) { S.set.depthTip = 1; keepSettings(); toast('The background now blurs by distance. Tap what should be sharp.', 4500); } this.drawSpot(true); } catch (e) { this.err = e; toast(Depth.offline ? 'No connection for the depth lens. Until it is here, the blur follows the ring.' : 'The depth lens is not available here. The blur follows the ring instead.', 5000); }
  },
  async measure(t) {
    this.mt = t; try { const z = await Depth.measure(eng, Depth.ms && Depth.ms < 240 ? 224 : Depth.ms > 700 ? 168 : 196, this.dm ||= {}); if (S.view !== 'camera') return; this.zm = z; eng.setDepth(z.a, z.w, z.h); this.aim(); this.dirty = true; } catch (e) { this.err = e; }
  },
  aim() { const z = this.zm, b = this.box; if (!z || !b) return; let v; if (S.spot && S.touched) { const m = Engine.map({ sw: eng.src.w, sh: eng.src.h, aspect: b.w / b.h, ...this.geo() }).m, u = S.spot[0], w = 1 - S.spot[1]; v = Depth.at(z, m[0] * u + m[3] * w + m[6], m[1] * u + m[4] * w + m[7]); } else v = Depth.middle(z); if (this.ft === undefined) this.f = v; this.ft = v; },
  pull(t) { if (this.ft === undefined || this.f === undefined) return; const d = this.ft - this.f, dt = Math.min(120, t - (this.lf || t)); this.lf = t; if (Math.abs(d) > .002) { this.f += d * (1 - Math.exp(-dt / 170)); this.dirty = true; } },
  layout() {
    if (S.view !== 'camera') return; const up = innerHeight >= innerWidth, r = ratio(S.look.aspect); S.tall = up !== S.turned; const f = fit($('#finder'), S.tall ? 1 / r : r), p = $('#pic'); Object.assign(p.style, { left: f.lx + 'px', top: f.ly + 'px', width: f.w + 'px', height: f.h + 'px' }); this.box = f; this.ratio ||= Math.min(screenRatio(3), S.set.ratio || 2); place({ ...f, round: 3 }, Math.min(this.ratio, screenRatio(3))); this.dirty = true; this.drawSpot();
    const b = $('#bAspect'), i = b.firstChild, a = S.tall ? 1 / r : r, m = 21; i.style.width = (a >= 1 ? m : m * a) + 'px'; i.style.height = (a >= 1 ? m / a : m) + 'px'; b.lastChild.textContent = S.look.aspect;
  },
  upload() {
    const v = this.cam.video, w = v.videoWidth, h = v.videoHeight; if (v.readyState < 2 || !w) return false; const t = performance.now();
    if (this.viaCanvas) { const c = this.cv2 ||= document.createElement('canvas'); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } const g = this.cg2 ||= p3ctx(c); g.drawImage(v, 0, 0, w, h); eng.upload(c, w, h, { p3: wide }); } else eng.upload(v, w, h, { p3: this.gamut.p3 === true });
    this.stats.up += performance.now() - t; if (this.gamut.p3 === null && this.gamut.n < 1500 && ++this.gamut.n % (this.gamut.n < 40 ? 5 : 40) === 1) this.compare(v, w, h); return true;
  },
  // the browser may hand frames to the GPU in either colour space (or black): compare with a canvas that is known to be right
  compare(v, w, h) {
    try {
      const W = 96, H = 72, c = this.cc ||= Object.assign(document.createElement('canvas'), { width: W, height: H }), g = this.cg ||= p3ctx(c, { willReadFrequently: true }); g.drawImage(v, 0, 0, W, H); const A = g.getImageData(0, 0, W, H, wide ? { colorSpace: 'display-p3' } : undefined).data, r = eng.rt('cmp', W, H, { byte: true }), gl = eng.gl;
      eng.use('BLIT'); eng.set({ uTex: eng.src.tex, uSrcRect: [0, 0, 1, 1], uSize: [W, H], uRound: 0, uDim: 1, uBg: [0, 0, 0] }); eng.draw(r); const B = eng.read(0, 0, W, H), dec = x => { x /= 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }, enc = x => 255 * (x <= .0031308 ? 12.92 * x : 1.055 * Math.max(x, 0) ** (1 / 2.4) - .055);
      let ma = 0, mb = 0, e1 = 0, e2 = 0, n = 0; for (let by = 0; by < 6; by++) for (let bx = 0; bx < 8; bx++) { const a = [0, 0, 0], b = [0, 0, 0]; for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) { const i = ((by * 12 + y) * W + bx * 12 + x) * 4; for (let k = 0; k < 3; k++) { a[k] += A[i + k] / 144; b[k] += B[i + k] / 144; } } ma += a[0] + a[1] + a[2]; mb += b[0] + b[1] + b[2]; if (Math.max(...a) - Math.min(...a) < 36) continue; const l = b.map(dec), q = [.822462 * l[0] + .177538 * l[1], .033194 * l[0] + .966806 * l[1], .017083 * l[0] + .072397 * l[1] + .91052 * l[2]].map(enc); for (let k = 0; k < 3; k++) { e1 += Math.abs(a[k] - q[k]); e2 += Math.abs(a[k] - b[k]); } n++; }
      if (ma > 600 && mb < ma * .04) { this.viaCanvas = true; this.gamut.note = 'black frames, using a canvas'; return; } if (n > 1) { this.gamut.a += e1 / n; this.gamut.b += e2 / n; this.gamut.k = (this.gamut.k || 0) + 1; if (this.gamut.k >= 3) { this.gamut.p3 = this.gamut.b < this.gamut.a * .9; this.dirty = true; } }
    } catch (e) { this.gamut.note = String(e.message || e); this.gamut.p3 = false; }
  },
  frame(t) {
    eng.poll(); this.horizon(); if (this.paused || eng.behind) return;
    if (this.source === 'camera') { this.nurse(t); if (!this.vfc && this.cam?.video.currentTime !== this.lastT) { this.lastT = this.cam?.video.currentTime; this.fresh = true; } if (this.fresh && this.cam?.live) { this.fresh = false; if (!this.upload()) return; this.got = true; this.pace(t); } else if (!this.dirty || !this.got) return; }
    else if (this.source === 'practice') { if (t - (this.tp || 0) < 1000 / 24 - 3 && !this.dirty) return; this.tp = t; const up = S.tall; eng.practice(t / 1000, up ? 900 : 1200, up ? 1200 : 900, 1, [0, 0]); this.got = true; this.pace(t); } else return;
    const need = S.look.blur > .005; if (need) { this.nb = t; this.pull(t); if (Depth.state === 'ready' && !Depth.busy && t - (this.mt || 0) > 140) this.measure(t); } else if (Depth.state === 'ready' && !Depth.busy && t - (this.nb || t) > 60000) { Depth.stop(); eng.setDepth(null); this.zm = null; }
    this.dirty = false; this.draw(t); if (!this.sw && !this.rec && S.frame % 2 === 0 && $('#tune').hidden) this.strip.step(eng.proxy(192), { ...this.geo(), zoom: Math.max(1, this.digital) }, 3);
    eng.sent();
  },
  draw() {
    const w = canvas.width, h = canvas.height, L = this.now(), G = this.geo(), film = S.mode === 'film', o = { seed: this.seed, gseed: ++S.frame, frame: S.frame, video: film, blend: film ? (performance.now() - (this.ld || 0) < 80 ? L.shutter * .34 : 0) : undefined, max: 1100 }; const t = this.ld = performance.now(); if (L.stamp) this.stamp();
    eng.render(L, G, w, h, o);
    if (this.sw && this.sw.x > .002) { const s = this.sw, r = eng.rt('swipe', w, h, { byte: true }), B = complete(S.profiles[s.to].look); eng.render({ ...B, ev: B.ev + S.ev }, G, w, h, { ...o, key: 's', target: r, blend: undefined, vp: [0, 0, w, h] }); const k = clamp(s.x, 0, 1), px = Math.round(w * k); if (px > 1) { const x0 = s.dir > 0 ? w - px : 0; eng.blit(r.t, [x0, 0, px, h], { rect: [x0 / w, 0, px / w, 1] }); if (px < w - 2) { const gl = eng.gl; gl.enable(gl.SCISSOR_TEST); gl.scissor(s.dir > 0 ? x0 : px - 2, 0, 2, h); gl.clearColor(1, .70, .28, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.SCISSOR_TEST); } } }
    this.stats.draw += performance.now() - t; this.stats.n++;
  },
  stamp() { const d = Math.floor(Date.now() / 6e4); if (this.stampMin === d) return; this.stampMin = d; eng.setStamp(drawStamp(Date.now())); },
  // keeps the picture moving at the camera's own pace by drawing fewer pixels when the phone falls behind
  pace(t) { const d = t - (this.pt || t); this.pt = t; if (d > 0 && d < 400 && !this.sw) { this.dt = (this.dt || 42) * .94 + d * .06; this.pn = (this.pn || 0) + 1; } if (this.pn > 45) { this.pn = 0; const want = 42; if (this.dt > want * 1.32 && this.ratio > 1) { this.ratio = Math.max(1, this.ratio * .8); S.set.ratio = this.ratio; keepSettings(); this.dt = want; this.layout(); } } },
  // ---------- looks
  refresh() { $('#hName').textContent = cur().name; $('#hDot').hidden = !changed(); this.tune.status(); },
  edited() { this.dirty = true; keepLast(); this.refresh(); },
  title(name, note, host = '#label') { const l = $(host); l.children[0].textContent = name; l.children[1].textContent = note || ''; l.classList.add('on'); clearTimeout(this.lt); this.lt = setTimeout(() => l.classList.remove('on'), 1150); },
  pick(i, quiet) { i = (i + S.profiles.length) % S.profiles.length; S.cur = i; S.look = clone(complete(cur().look)); keepLast(); this.strip.mark(i); this.refresh(); if (!$('#tune').hidden) this.tune.build(); this.layout(); if (!quiet) this.title(cur().name, cur().note); this.dirty = true; tap(); this.wantDepth(); },
  async lookMenu(i) {
    const p = S.profiles[i], b = originalOf(p), items = [['Rename', 'name'], ['Duplicate', 'copy']]; if (i === S.cur && changed()) items.unshift(['Save changes', 'save'], ['Undo changes', 'undo']); if (i > 0) items.push(['Move earlier', 'left']); if (i < S.profiles.length - 1) items.push(['Move later', 'right']); if (b && p.edited) items.push(['Restore the original look', 'orig']); items.push(['Share this look', 'share']); if (S.profiles.length > 1) items.push([p.built ? 'Remove from the strip' : 'Delete', 'del', true]);
    const r = await menu(p.name, items); if (!r) return; const me = cur(), swap = d => { S.profiles.splice(i, 1); S.profiles.splice(i + d, 0, p); };
    if (r === 'save') return this.saveLook(); if (r === 'undo') { S.look = clone(complete(cur().look)); this.edited(); this.layout(); return; }
    if (r === 'share') { const q = await Share.text(lookCode(p.name, i === S.cur ? S.look : p.look)); if (q === 'copied') toast('Copied. Whoever pastes it into Emulsion has this look.', 3600); else if (q === 'failed') toast('The phone did not allow it.'); return; }
    if (r === 'name') { const n = await nameIt('Rename', '', p.name, 'Rename'); if (!n) return; p.name = n.name; if (p.built) p.edited = true; } if (r === 'copy') addProfile(p.name + ' copy', i === S.cur ? S.look : p.look, i); if (r === 'left') swap(-1); if (r === 'right') swap(1); if (r === 'orig') { Object.assign(p, clone(b), { edited: false }); if (p === me) S.look = clone(complete(p.look)); }
    if (r === 'del') { if (!p.built && !await ask(`Delete ${p.name}?`, 'Pictures taken with it keep their look.', 'Delete', true)) return; S.profiles.splice(i, 1); (p.built ? S.gone : S.dead).push(p.id); }
    const k = S.profiles.indexOf(me); await saveProfiles(); if (k >= 0) { S.cur = k; this.strip.build(); this.refresh(); this.layout(); } else { this.strip.build(); this.pick(Math.min(i, S.profiles.length - 1)); }
  },
  async saveLook(fresh) {
    const p = cur(), r = await nameIt(fresh && !changed() ? 'New profile' : 'Save this look', 'It keeps the film, the colours, the grain, the blur and the picture shape.', p.built ? 'My ' + p.name : p.name + ' 2', 'Save as new', changed() && !fresh ? 'Update ' + (p.name.length > 14 ? 'this one' : p.name) : null); if (!r) return;
    if (r.update) { p.look = clone(S.look); if (p.built) p.edited = true; toast(p.name + ' updated'); } else { const n = addProfile(r.name, S.look); S.cur = S.profiles.indexOf(n); S.look = clone(n.look); this.title(n.name, 'Saved'); } await saveProfiles(); keepLast(); this.strip.build(); this.refresh(); if (!$('#tune').hidden) this.tune.build();
  },
  showTune(on) { const t = $('#tune'); if (t.hidden === !on) return; t.hidden = !on; $('#deck').hidden = on; $('#bTune').classList.toggle('on', on); $('#bTune').setAttribute('aria-expanded', on); if (on) this.tune.build(); this.layout(); if (on) this.tune.ruler.p && this.tune.ruler.paint(); },
  shapeSheet() { sheet(s => { s.append(el('h2', '', 'Picture shape')); s.append(el('p', '', 'The shape belongs to the look and is saved with it.')); const g = el('div', 'shapes'); const draw = () => { g.replaceChildren(...[['1.85', 'Cinema'], ['3:2', '35 mm photo'], ['4:3', 'Old cinema'], ['16:9', 'Television'], ['2.39', 'Widescreen'], ['1:1', 'Square']].map(([a, n]) => { const b = el('button', 'shp' + (S.look.aspect === a ? ' on' : '')), i = el('i'), r = S.tall ? 1 / ratio(a) : ratio(a), m = 38; i.style.width = (r >= 1 ? m : m * r) + 'px'; i.style.height = (r >= 1 ? m / r : m) + 'px'; const q = el('span'); q.append(i); b.append(q, el('b', '', a), el('small', '', n)); b.onclick = () => { S.look.aspect = a; this.edited(); this.layout(); draw(); }; return b; })); }; draw(); s.append(g); const seg = el('div', 'seg wide'); const sd = () => seg.replaceChildren(...[['Upright', true], ['Sideways', false]].map(([t, v]) => { const b = el('button', S.tall === v ? 'on' : '', t); b.onclick = () => { if (S.tall !== v) { S.turned = !S.turned; this.layout(); draw(); sd(); } }; return b; })); sd(); s.append(seg); }, { label: 'Picture shape' }); },
  marks() {
    const s = S.set, film = S.mode === 'film'; setIcon($('#bTimer'), 'timer', s.timer ? `<small>${s.timer}</small>` : ''); $('#bTimer').classList.toggle('on', !!s.timer); $('#pic').className = 'pic g' + s.guides; $('#bTorch').hidden = !(this.source === 'camera' && this.cam?.hasTorch); $('#bTorch').classList.toggle('on', !!this.cam?.torchOn);
    $('#cam').classList.toggle('film', film); $('#mPhoto').setAttribute('aria-pressed', !film); $('#mFilm').setAttribute('aria-pressed', film); $('#bShutter').setAttribute('aria-label', film ? (this.rec ? 'Stop filming' : 'Start filming') : 'Take a picture'); $('#bFlip').hidden = this.source !== 'camera'; $('#cam').classList.toggle('recording', !!this.rec);
  },
  drawSpot(show) {
    const s = $('#spot'), b = this.box; if (!b || !(S.look.blur > .005)) { s.hidden = true; return; } const deep = Depth.state === 'ready', p = S.spot || [.5, .5, .24, .34], k = S.look.focusr ?? 1; if (deep && !(S.spot && S.touched)) { s.hidden = true; return; } s.hidden = false; s.classList.toggle('af', deep);
    Object.assign(s.style, { left: p[0] * b.w + 'px', top: p[1] * b.h + 'px', width: deep ? '68px' : p[2] * 2 * k * b.h + 'px', height: deep ? '68px' : p[3] * 2 * k * b.h + 'px' }); if (show && deep) { s.classList.remove('go'); void s.offsetWidth; s.classList.add('go'); } s.classList.remove('dim'); clearTimeout(this.sd); this.sd = setTimeout(() => s.classList.add('dim'), 900);
  },
  sun(show) { const s = $('#sun'); s.hidden = !show && !S.ev; const q = S.ev; s.querySelector('em').style.top = 75 - q / 3 * 70 + 'px'; $('#sunv').textContent = show || q ? fmt('ev', q) : ''; s.style.opacity = show ? 1 : .6; },
  // ---------- lenses and zoom
  lenses() { const h = $('#lenses'), list = this.source === 'camera' ? this.cam.lenses() : [{ label: '1', zoom: 1 }, { label: '2', zoom: 2 }]; this.lens = list; h.replaceChildren(...(list.length < 2 ? [] : list.map(l => { const b = el('button', '', l.label); b.setAttribute('aria-label', l.label + ' times'); b.onclick = () => this.useLens(l); return b; }))); this.markLens(); },
  markLens() { const k = [...$('#lenses').children]; let on = 0; this.lens?.forEach((l, i) => { const v = l.label === '.5' ? .5 : +l.label; if (this.zoomNow() >= v - .02) on = i; }); k.forEach((b, i) => { const l = this.lens[i], v = l.label === '.5' ? .5 : +l.label, z = this.zoomNow(); b.classList.toggle('on', i === on); b.textContent = i === on && Math.abs(z - v) > .04 ? z.toFixed(1) + '×' : l.label + (i === on ? '×' : ''); }); },
  zoomNow() { const d = this.cam?.deviceId, l = this.lens?.find(x => x.device && x.device === d && x.zoom === 1); return this.source === 'camera' && l && !this.cam.caps?.zoom ? (l.label === '.5' ? .5 : +l.label) * this.z : this.z; },
  async useLens(l) { tap(); if (l.device && l.device !== this.cam.deviceId && !this.cam.caps?.zoom) { this.cam.deviceId = l.device; this.cam.zoom = l.zoom; try { await this.open(true); } catch (e) { this.cam.deviceId = null; await this.open(true).catch(() => {}); } this.z = l.zoom; this.digital = l.zoom; this.markLens(); return; } const a = this.z, t0 = performance.now(); const run = t => { const k = Math.min(1, (t - t0) / 240), e = 1 - (1 - k) ** 3; this.zoomTo(a * (l.zoom / a) ** e, k === 1); if (k < 1) requestAnimationFrame(run); }; requestAnimationFrame(run); },
  zoomTo(z, end) {
    const c = this.cam?.caps?.zoom, camera = this.source === 'camera', lo = camera && c ? c.min : 1, hi = Math.max(camera && c ? Math.min(c.max, 12) : 1, 6); this.z = clamp(z, lo, hi); this.dirty = true; this.markLens();
    if (!camera || !c) { this.digital = this.z; if (this.cam) this.cam.zoom = this.z; return; } if (this.zb) { this.zn = this.z; return; } this.zb = true; const go = async v => { this.digital = await this.cam.setZoom(v); this.dirty = true; if (this.zn && this.zn !== v) { const n = this.zn; this.zn = 0; return go(n); } this.zb = false; }; go(this.z);
  },
  // ---------- fingers
  gestures(p) {
    const P = new Map(); let g = null; const step = 200;
    p.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; P.set(e.pointerId, [e.clientX, e.clientY]); try { p.setPointerCapture(e.pointerId); } catch (x) { /* synthetic */ } wake(); if (P.size === 1) g = { x: e.clientX, y: e.clientY, t: performance.now(), ev: S.ev, k: '' }; else if (P.size === 2) { const [a, b] = [...P.values()]; if (this.sw) this.sw = null; g = { k: 'pinch', d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: this.z }; } });
    p.addEventListener('pointermove', e => {
      if (!P.has(e.pointerId) || !g) return; P.set(e.pointerId, [e.clientX, e.clientY]); if (g.k === 'pinch') { if (P.size < 2) return; const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); this.zoomTo(g.z * d / g.d); return; }
      const dx = e.clientX - g.x, dy = e.clientY - g.y; if (!g.k && Math.hypot(dx, dy) > 9) { g.k = Math.abs(dx) > Math.abs(dy) ? (this.rec ? 'none' : 'swipe') : 'ev'; g.x = e.clientX; g.y = e.clientY; return; }
      if (g.k === 'swipe') { const dir = dx < 0 ? 1 : -1, to = (S.cur + dir + S.profiles.length) % S.profiles.length; if (!this.sw || this.sw.dir !== dir) { this.sw = { dir, to, x: 0 }; this.title(S.profiles[to].name, S.profiles[to].note); clearTimeout(this.lt); } this.sw.x = Math.min(1, Math.abs(dx) / (this.box.w * .92)); g.v = (g.v || 0) * .6 + (e.clientX - (g.px ?? e.clientX)) * .4; g.px = e.clientX; this.dirty = true; }
      if (g.k === 'ev') { let v = clamp(Math.round((g.ev - dy / step * 2) * 20) / 20, -3, 3); if (Math.abs(v) < .11) v = 0; if (v !== S.ev) { if (v === 0) tap(); S.ev = v; this.dirty = true; } this.sun(true); }
    });
    const up = e => {
      if (!P.has(e.pointerId)) return; P.delete(e.pointerId); if (!g) return; if (g.k === 'pinch') { if (!P.size) g = null; return; }
      if (g.k === 'swipe') { const s = this.sw, go = s && (s.x > .3 || (Math.abs(g.v || 0) > 5 && Math.sign(-g.v) === s.dir && s.x > .05)) && e.type !== 'pointercancel'; if (s) this.settle(go); } else if (g.k === 'ev') { clearTimeout(this.se); this.se = setTimeout(() => this.sun(false), 700); this.strip.next = S.cur; } else if (!g.k && e.type === 'pointerup' && performance.now() - g.t < 420) this.touch(e);
      g = null;
    };
    p.addEventListener('pointerup', up); p.addEventListener('pointercancel', up);
  },
  settle(go) { const s = this.sw, a = s.x, b = go ? 1 : 0, t0 = performance.now(); const run = t => { if (this.sw !== s) return; const k = Math.min(1, (t - t0) / 190); s.x = a + (b - a) * (1 - (1 - k) ** 2); this.dirty = true; if (k < 1) return requestAnimationFrame(run); this.sw = null; if (go) this.pick(s.to); else $('#label').classList.remove('on'); }; requestAnimationFrame(run); },
  touch(e) { const n = performance.now(); if (n - (this.lastTap || 0) < 330) { this.lastTap = 0; if (S.touched) { S.spot = null; S.touched = false; this.drawSpot(); this.aim(); } if (S.ev || this.z !== 1) { S.ev = 0; this.sun(false); if (this.source !== 'camera' || this.z !== 1) this.zoomTo(1); this.dirty = true; } return; } this.lastTap = n; if (S.look.blur > .005) { const r = $('#pic').getBoundingClientRect(), o = S.spot || [.5, .5, .24, .34]; S.spot = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, o[2], o[3]]; S.touched = true; this.drawSpot(true); this.aim(); this.dirty = true; } },
  // ---------- taking pictures
  async press() {
    wake(); if (S.mode === 'film') { if (this.rec) return this.stopFilm(); } else if (this.pending > 1) return; if (this.counting) { this.counting = false; return; } if (this.source === 'none' || !this.got) return;
    if (S.set.timer) { this.counting = true; const c = $('#count'); c.hidden = false; for (let i = S.set.timer; i > 0 && this.counting; i--) { c.textContent = i; click(i < 4 ? 2100 : 1500, .10); await wait(1000); } c.hidden = true; if (!this.counting) return; this.counting = false; } if (S.mode === 'film') return this.startFilm(); return this.takePhoto();
  },
  newItem(kind) { const L = clone(this.now()), G = this.geo(), front = this.source === 'camera' && S.set.facing === 'user', q = Level.on && S.set.turn && this.source === 'camera' ? (front ? (4 - Level.turn) % 4 : Level.turn) : 0; return { id: uid(), t: Date.now(), kind, src: 'still', title: '', look: L, shot: clone(L), pname: cur().name, pid: cur().id, evs: S.ev, base: clone(this.now()), geo: { tall: q & 1 ? !S.tall : S.tall, rot: q, flip: S.set.facing === 'user' && S.set.mirror && this.source === 'camera', zoom: G.zoom, cx: .5, cy: .5, tilt: 0, spot: S.spot ? this.spun(S.spot, q) : null, focus: this.f }, depthOn: !!eng.depth, seed: this.seed, fav: 0 }; },
  spun(p, q) { let [x, y, a, b] = p; for (let i = 0; i < q; i++) { [x, y] = [1 - y, x]; [a, b] = [b, a]; } return [x, y, a, b]; },
  // icons and horizon follow the way the phone is held
  held() { const t = Level.on && S.set.turn ? Level.turn : 0, r = t === 3 ? 90 : t * -90; $('#cam').style.setProperty('--turn', r + 'deg'); $('#hor').hidden = !(Level.on && S.set.level); },
  horizon() { if (!Level.on || !S.set.level) return; const h = $('#hor'), a = Level.tilt || 0, base = Level.turn * -90; h.style.transform = `translate(-50%,-50%) rotate(${(base - a).toFixed(2)}deg)`; h.style.opacity = Math.abs(a) > 14 ? 0 : 1; const ok = Math.abs(a) < .7; if (ok !== this.lv) { this.lv = ok; h.classList.toggle('ok', ok); if (ok) tap(); } },
  get wantsLevel() { return !!(S.set.turn || S.set.level); },
  // 'turn' keeps pictures upright, 'level' shows the horizon. Both need the phone's movement; must come from a tap
  async useLevel(what, on) { S.set[what] = !!on; keepSettings(); if (!this.wantsLevel) { Level.stop(); this.held(); return true; } const ok = Level.on || await Level.start(); if (!ok) { S.set[what] = false; keepSettings(); } this.held(); return ok; },
  async takePhoto() {
    const it = this.newItem('photo'); tap(); shutterSound(it.look.gauge > 30 || it.look.stamp); const bl = $('#blink'); bl.classList.remove('go'); void bl.offsetWidth; bl.classList.add('go'); this.pending++; this.paused = true; this.seed = 1 + Math.random() * 9e4 | 0; if (it.look.stamp) { this.stampMin = 0; eng.setStamp(drawStamp(it.t)); }
    try {
      let blob = null, c = null, raw = null; const live = this.source === 'camera', full = S.set.still === 'full' && live;
      if (live) { const v = this.cam.video, w = v.videoWidth, h = v.videoHeight; c = document.createElement('canvas'); c.width = it.w = w; c.height = it.h = h; const g = p3ctx(c); g?.drawImage(v, 0, 0, w, h); if (!g || flat(g, w, h)) { raw = grab(eng); c.width = c.height = 1; c = null; } }      // an empty canvas: take the very same frame from the GPU
      const th = await thumb(eng, it, it.look); it.thumb = th;
      if (this.source === 'practice') { const r = eng.rt('phone', eng.src.w, eng.src.h, { byte: true }), gl = eng.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, r.fb); const px = eng.read(0, 0, r.w, r.h); it.w = r.w; it.h = r.h; c = document.createElement('canvas'); c.width = r.w; c.height = r.h; const id = wide ? new ImageData(r.w, r.h, { colorSpace: 'display-p3' }) : new ImageData(r.w, r.h); id.data.set(px); p3ctx(c).putImageData(id, 0, 0); }
      this.paused = false; this.showThumb(th, 1); if (full) { try { blob = await this.cam.fullStill(); if (blob) { it.src = 'still'; it.via = 'full'; raw = null; } } catch (e) { blob = null; } }
      if (!blob && c) { blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .97)); if (live && (!blob || (blob.size < it.w * it.h * .03 && await empty(blob)))) { blob = null; raw = grab(eng); } } if (c) c.width = c.height = 1;
      if (!blob && raw) { it.via = 'gpu'; if (raw.flat) throw Object.assign(new Error('empty'), { name: 'Empty' }); it.w = raw.w; it.h = raw.h; blob = await encode(raw, it); } else if (blob && it.via !== 'full') blob = await dated(blob, it); if (!blob) throw new Error('it could not be encoded');
      it.size = blob.size; it.type = blob.type; it.rev = Date.now(); it.n = (await Store.get('counter', 0)) + 1; await Store.set('counter', it.n); await Store.putBlob(it.id, blob); await Store.putItem(it); this.on.taken(it);
    } catch (e) { this.err = e; toast(e?.name === 'Empty' ? 'That one came out black, so it was not kept.' : /full|quota/i.test(String(e)) ? 'The phone has no room left for this app. Save some pictures and delete them here.' : 'That picture was lost: ' + (e.message || e), 5000); } finally { this.pending--; this.paused = false; this.dirty = true; }
  },
  showThumb(b, pop) { const u = URL.createObjectURL(b), r = $('#rollthumb'); r.style.backgroundImage = `url(${u})`; if (this.tu) setTimeout((x => () => URL.revokeObjectURL(x))(this.tu), 1500); this.tu = u; if (pop) { const q = $('#bRoll'); q.classList.remove('pop'); void q.offsetWidth; q.classList.add('pop'); } },
  // ---------- filming
  async startFilm() {
    if (this.source !== 'camera') { toast('Filming needs the real camera.'); return; } if (this.starting) return; this.starting = true; const it = this.newItem('film'), v = this.cam.video; it.w = v.videoWidth; it.h = v.videoHeight; click(1700, .2); tap(); await wait(70);
    let r; try { r = new Recorder(this.cam.stream, it.w * it.h, it.id); await r.start(); } catch (e) { this.err = e; this.starting = false; toast('The film did not start: ' + (e.message || e), 5000); return; } this.rec = r; Awake.hold('film'); this.item = it; this.starting = false; this.seed = 1 + Math.random() * 9e4 | 0; $('#recbar').hidden = false; this.showTune(false); this.marks(); this.meter = this.cam.audio ? levelOf(this.cam.stream) : null; const lim = r.limit, tm = $('#rectime'), lv = $('#level'); let pk = 0;
    const tick = () => { if (this.rec !== r) return; const s = r.secs; tm.textContent = `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` + (lim - s < 15 ? `, ${Math.max(0, Math.ceil(lim - s))} left` : ''); if (this.meter) { pk = Math.max(this.meter.read(), pk * .86); lv.style.width = Math.min(100, Math.sqrt(pk) * 100) + '%'; } if (s > lim || r.failed) { this.stopFilm(); return; } setTimeout(tick, 90); }; tick();
    if (it.look.stamp) { this.stampMin = 0; this.stamp(); } it.thumb = await thumb(eng, it, it.look).catch(() => null); this.dirty = true; const { thumb: _, ...rest } = it; await Store.set('filming', rest);
  },
  async stopFilm() {
    const r = this.rec, it = this.item; if (!r || r.ending) return; if (r.secs < .7) await wait(700); r.ending = true; const secs = r.secs; this.meter?.end(); this.meter = null; this.rec = null; $('#recbar').hidden = true; this.marks(); this.pending++; tap();
    try { const raw = await r.stop(); if (!raw?.size) throw r.failed || new Error('nothing was recorded'); const slow = setTimeout(() => toast('Putting the film away', 20000), 1500); await finish(it, raw, secs); clearTimeout(slow); hush(); if (it.odd) this.err = it.odd; it.fps = Math.round(this.cam?.info().fps || 24); it.rev = Date.now(); it.n = (await Store.get('counter', 0)) + 1; await Store.set('counter', it.n); await Store.putItem(it); await Store.set('filming', null); await Store.delBlob(it.id + '~rec'); if (it.thumb) this.showThumb(it.thumb, 1); this.on.taken(it); click(1300, .16); } catch (e) { this.err = e; toast('That film was lost: ' + (e.message || e), 5000); } finally { this.pending--; Awake.free('film'); }
  },
};
