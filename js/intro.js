// The opening: the house at night. In an ordinary browser tab it also shows how to put Emulsion on the Home Screen.
import { S, eng, canvas, place, screenRatio, complete } from './core.js'; import { $, icon } from './ui.js'; import { PROFILES } from './looks.js';
const ua = navigator.userAgent, mode = m => matchMedia(`(display-mode: ${m})`).matches;
// where the app is running: from its own icon, in a tab on a phone, or on a computer
export const here = { app: navigator.standalone === true || mode('standalone') || mode('fullscreen'), iphone: /iPhone|iPod/.test(ua), phone: /iPhone|iPad|iPod|Android/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1) };
const memo = (v) => { try { if (v) sessionStorage.setItem('here', 1); return !!sessionStorage.getItem('here'); } catch (e) { return !!v; } };

export const Intro = {
  x: 0, y: 0, tx: 0, ty: 0, n: 0, lit: 0, q: 1,
  init(on) {
    const h = $('#title'); h.innerHTML = [...h.textContent].map(c => `<span aria-hidden="true">${c}</span>`).join(''); this.letters = [...h.children]; const mv = e => { this.tx = e.clientX / innerWidth * 2 - 1; this.ty = 1 - e.clientY / innerHeight * 2; this.px = e.clientX; this.py = e.clientY; this.touch = 1; }; $('#intro').addEventListener('pointermove', mv); $('#intro').addEventListener('pointerdown', mv);
    $('#step1').innerHTML = icon('share'); $('#step2').innerHTML = icon('add'); $('#openShutter').onclick = () => on.camera(); $('#practice').onclick = () => on.practice(); $('#hereAnyway').onclick = $('#deskAnyway').onclick = () => { memo(1); this.panel(); };
    // browsers other than the iPhone's can install with one button
    addEventListener('beforeinstallprompt', e => { e.preventDefault(); const b = $('#install'); b.hidden = false; $('#put ol').hidden = true; b.onclick = () => e.prompt(); });
  },
  panel(quiet) { const w = here.app || memo() ? 'start' : here.phone ? 'put' : 'desk'; for (const id of ['start', 'put', 'desk']) $('#' + id).hidden = id !== w; $('#start').classList.toggle('waits', !!quiet); },
  // quiet: the camera is about to open by itself, so only the scene is shown
  enter(quiet) { S.view = 'intro'; this.panel(quiet); this.show('intro'); this.layout(); },
  show(id) { document.querySelectorAll('.view').forEach(v => v.classList.toggle('on', v.id === id)); document.body.dataset.view = id; canvas.style.visibility = id === 'rollview' ? 'hidden' : 'visible'; canvas.style.opacity = 1; },
  layout() { const k = Math.min(1.5, screenRatio(1.5)) * Math.min(1, Math.sqrt(900 * 700 / (innerWidth * innerHeight))); place({ x: 0, y: 0, w: innerWidth, h: innerHeight }, Math.max(.5, k * this.q)); this.boxes = this.letters.map(l => { const r = l.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }); },
  say(t) { $('#introfine').textContent = t; $('#start').classList.remove('waits'); },
  frame(t) {
    if (t - (this.t || 0) < 1000 / 24 - 3 || eng.behind) return; const d = t - (this.t || t); this.t = t; this.x += (this.tx - this.x) * .06; this.y += (this.ty - this.y) * .06; this.lit = Math.min(1, this.lit + .03); this.n++; if (d > 0 && d < 500) { this.av = (this.av || 45) * .9 + d * .1; if (this.n % 24 === 0 && this.av > 66 && this.q > .45) { this.q *= .78; this.av = 45; this.layout(); } }
    const fl = this.lit < 1 ? this.lit * (.8 + .2 * Math.sin(this.n * 2.1)) : 1; eng.scene(t / 1000 + 40, canvas.width, canvas.height, fl, [this.x, this.y]); eng.render(this.look ||= { ...complete(PROFILES[1].look), grain: 1.05, weave: .5, vignette: .4, gate: 0 }, {}, canvas.width, canvas.height, { seed: 3, frame: this.n, video: true, max: 900 }); eng.sent();
    this.touch = (this.touch || 0) * .985; this.letters.forEach((l, i) => { const b = this.boxes[i], w = Math.sin(t / 1400 + i * .7), dx = (this.px ?? -999) - b[0], dy = (this.py ?? -999) - b[1], n = Math.exp(-(dx * dx + dy * dy) / 9000) * this.touch; l.style.fontVariationSettings = `"wght" ${Math.round(235 + w * 30 + n * 320)},"SOFT" 100,"WONK" 1`; l.style.transform = `translate(${(-dx * n * .10).toFixed(2)}px,${(w * 2 - Math.sign(dy || 1) * n * 9).toFixed(2)}px) scale(${(1 + n * .10).toFixed(3)})`; });
  },
};
