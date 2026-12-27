// Shared state: the engine, the profiles, the settings, and where the picture sits on the screen.
import { Engine } from './engine.js';
import { Store, uid } from './store.js';
import { PROFILES, clone, complete } from './looks.js';
import { p3ctx, wide } from './photo.js';
import { $, el, icon } from './ui.js';

export const S = {
  view: 'intro', mode: 'photo', turned: false, profiles: [], gone: [], dead: [], cur: 0, look: null, spot: null, ev: 0,
  set: { timer: 0, guides: 1, res: '4k', still: 'natural', sound: true, mirror: false, hold: false, ratio: 0, seenTip: 0, camOK: false, facing: 'environment', turn: false, turnAsked: 0, level: false }, frame: 1,
};
export let eng = null, film = null;
export const canvas = $('#gl');
export async function startEngine() {
  film = await (await fetch(new URL('../film.json', import.meta.url))).json();
  eng = new Engine(canvas, film, { preserve: false, onlost: () => { let n = 0; try { n = +sessionStorage.getItem('lost') || 0; sessionStorage.setItem('lost', n + 1); } catch (e) { /* no memory of it */ } if (n < 2) setTimeout(() => location.reload(), 500); else dispatchEvent(new Event('gpu-lost')); } });
  // the longest side a texture can really have on this device
  return eng;
}

// ---------- profiles
export const cur = () => S.profiles[S.cur];
export const changed = () => { const p = cur(); if (!p) return false; const a = complete(p.look), b = complete(S.look); for (const k in a) if (typeof a[k] === 'number' ? Math.abs(a[k] - b[k]) > 1e-6 : a[k] !== b[k]) return true; return false; };
// takes a saved list over; built-in looks that were never changed always follow the newest version of the app
export function takeProfiles(saved) {
  const built = PROFILES.map(p => clone(p)); S.gone = saved?.gone || []; S.dead = saved?.dead || []; if (!saved?.list) { S.profiles = built; return; }
  const have = new Set(saved.list.map(p => p.id)), gone = new Set(S.gone); S.profiles = saved.list.map(p => { const b = built.find(x => x.id === p.id); if (b && !p.edited) return { ...b, name: p.name || b.name }; return p.look ? { ...p, built: !!b } : null; }).filter(Boolean);
  for (const b of built) if (!have.has(b.id) && !gone.has(b.id)) S.profiles.push(b);     // looks that came with a newer version
  if (!S.profiles.length) S.profiles = built;
}
export const profilesDoc = () => ({ list: S.profiles.map(p => p.built && !p.edited ? { id: p.id, name: p.name } : clone(p)), gone: S.gone || [], dead: S.dead || [] });
export async function loadProfiles() { takeProfiles(await Store.get('profiles', null)); useLast(await Store.get('last', null)); }
export function useLast(last) { S.cur = Math.max(0, S.profiles.findIndex(p => p.id === last?.id)); S.look = clone(complete(last?.look && last.id === cur().id ? last.look : cur().look)); }
export const saveProfiles = () => Store.set('profiles', profilesDoc());
let lt; export const keepLast = () => { clearTimeout(lt); lt = setTimeout(() => Store.set('last', { id: cur().id, look: clone(S.look) }), 500); };
export const addProfile = (name, look, after) => { const p = { id: 'u' + uid(), name, note: 'Your own look', built: false, look: clone(look) }; S.profiles.splice((after ?? S.cur) + 1, 0, p); return p; };
export const originalOf = p => PROFILES.find(x => x.id === p.id);
let st; export const keepSettings = () => { clearTimeout(st); st = setTimeout(() => Store.set('settings', clone(S.set)), 250); };

// ---------- the picture's place on the screen
export const screenRatio = cap => Math.min(cap || 3, window.devicePixelRatio || 1);
export function place(r, ratio) {
  const w = Math.max(2, Math.round(r.w * ratio)), h = Math.max(2, Math.round(r.h * ratio)); Object.assign(canvas.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px', borderRadius: r.round ? r.round + 'px' : '0' });
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; return true; } return false;
}
// the largest box of this shape inside a host element, in host and in screen coordinates
export function fit(host, aspect, pad = 0) {
  const b = host.getBoundingClientRect(), W = b.width - pad * 2, H = b.height; let w = W, h = w / aspect; if (h > H) { h = H; w = h * aspect; } w = Math.round(w); h = Math.round(h); const x = Math.round((b.width - w) / 2), y = Math.round((b.height - h) / 2); return { x: Math.round(b.left) + x, y: Math.round(b.top) + y, w, h, lx: x, ly: y };
}

// ---------- profile chips with a live picture in each
export class Strip {
  constructor(host, o) { this.host = host; this.o = o; this.chips = []; this.next = 0; this.busy = 0; let t, sx = 0, sy = 0; host.addEventListener('pointerdown', e => { const c = e.target.closest('.chip'); clearTimeout(t); if (!c || c.classList.contains('add')) return; sx = e.clientX; sy = e.clientY; t = setTimeout(() => { this.held = true; o.menu?.(+c.dataset.i); }, 520); }); const stop = () => clearTimeout(t); host.addEventListener('pointerup', stop); host.addEventListener('pointercancel', stop); host.addEventListener('pointermove', e => { if (Math.hypot(e.clientX - sx, e.clientY - sy) > 8) stop(); }); host.addEventListener('scroll', stop, { passive: true }); host.addEventListener('contextmenu', e => e.preventDefault()); }
  build() {
    this.host.replaceChildren(); this.size = Math.round(52 * screenRatio(3)); this.seen ||= new Map(); this.list = this.o.list ? this.o.list() : S.profiles; this.chips = this.list.map((p, i) => { const b = el('button', 'chip' + (p.built ? '' : ' mine')), k = p.shot ? 0 : p.id, old = k && this.o.keep ? this.seen.get(k) : null, c = old || el('canvas'); if (c.width !== this.size) c.width = c.height = this.size; if (k) this.seen.set(k, c); b.dataset.i = i; b.setAttribute('aria-label', p.name); b.append(c); b.onclick = () => { if (this.held) { this.held = false; return; } this.o.pick(i); }; this.host.append(b); return { b, c, g: c.g || null, p }; });
    if (this.o.add) { const a = el('button', 'chip add'); a.innerHTML = icon('plus'); a.setAttribute('aria-label', 'Save the current look as a new profile'); a.onclick = () => this.o.add(); this.host.append(a); } this.next = 0; this.mark(this.o.current());
  }
  mark(i, smooth = true) { this.chips.forEach((c, k) => { c.b.classList.toggle('on', k === i); c.b.setAttribute('aria-pressed', k === i); }); const b = this.chips[i]?.b, h = this.host; if (b && h.clientWidth) { if (h.scrollWidth > h.clientWidth + 2) h.scrollTo({ left: b.offsetLeft - h.clientWidth / 2 + b.offsetWidth / 2, behavior: smooth ? 'smooth' : 'auto' }); else h.scrollTo({ top: b.offsetTop - h.clientHeight / 2 + b.offsetHeight / 2, behavior: smooth ? 'smooth' : 'auto' }); } }
  // renders one chip per call, so the live picture never has to wait for them
  step(src, geo, seed = 3) {
    if (!this.chips.length || this.busy > 2) return; const i = this.next++ % this.chips.length, c = this.chips[i], n = this.size, L = this.o.lookFor ? this.o.lookFor(i) : c.p.look, r = eng.rt('chipOut', n, n, { byte: true }); this.busy++;
    eng.with(src, () => eng.render({ ...complete(L), blur: 0, dust: 0, gate: 0, stamp: 0, weave: 0, grain: complete(L).grain * .6 }, geo, n, n, { key: 'chip', target: r, seed, p3: wide, max: n }));
    eng.later(r, (d, w, h) => { this.busy--; if (!c.g) c.g = c.c.g = p3ctx(c.c); const id = wide ? new ImageData(w, h, { colorSpace: 'display-p3' }) : new ImageData(w, h), st = w * 4; for (let y = 0; y < h; y++) id.data.set(d.subarray((h - 1 - y) * st, (h - y) * st), y * st); c.g.putImageData(id, 0, 0); });
  }
  all(src, geo, seed) { this.busy = 0; this.next = 0; let n = this.chips.length; const go = () => { if (n-- <= 0) return; this.step(src(), geo, seed); eng.poll(); requestAnimationFrame(go); }; go(); }
}
export { complete, clone };
export const stampDate = {};
