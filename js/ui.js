// Small interface kit: icons, sheets, toasts, the ruler and the adjusting panel.
import { PARAMS, NEGS, PRINTS, GAUGES, complete } from './looks.js';
export const $ = (s, r = document) => r.querySelector(s);
export const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
const P = {
  timer: '<circle cx="12" cy="13" r="7.5"/><path d="M12 13V9M10 2.8h4"/>', guide: '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M12 9.5v5M9.5 12h5"/>', torch: '<path d="M13 3 6 13.2h5L10.6 21 18 10.4h-5.2z"/>',
  flip: '<path d="M4 11a8 8 0 0 1 13.6-4.7L20 8.6M20 4v4.6h-4.6M20 13a8 8 0 0 1-13.6 4.7L4 15.4M4 20v-4.6h4.6"/>', more: '<circle cx="5.5" cy="12" r=".9"/><circle cx="12" cy="12" r=".9"/><circle cx="18.5" cy="12" r=".9"/>', tune: '<path d="M4 7h9M17.5 7H20M4 12h2.5M11 12h9M4 17h11M19.5 17h.5"/><circle cx="15.2" cy="7" r="2.1"/><circle cx="8.7" cy="12" r="2.1"/><circle cx="17.2" cy="17" r="2.1"/>',
  back: '<path d="M14.5 5 7.5 12l7 7"/>', heart: '<path d="M12 19.5C5.5 15.2 4 12 4 9.2A4.2 4.2 0 0 1 12 7.4a4.2 4.2 0 0 1 8 1.8c0 2.800-1.500 6-8 10.300z"/>', trash: '<path d="M5 7h14M10 7V4.500h4V7M7 7l.8 12.500h8.400L17 7M10.300 10.500v5.500M13.700 10.500v5.500"/>', play: '<path d="M8 5.500v13l10.500-6.500z"/>', pause: '<path d="M8.500 6v12M15.500 6v12"/>', plus: '<path d="M12 5.500v13M5.500 12h13"/>', down: '<path d="M12 4v11M7.500 11 12 15.500 16.500 11M5 20h14"/>', rot: '<path d="M4.500 12a7.500 7.500 0 1 1 2.200 5.300M4.500 19v-4.500H9"/>', mirror: '<path d="M12 4v16M8.500 7.500 4 17h4.500zM15.500 7.500 20 17h-4.500z"/>', turn: '<rect x="4" y="8" width="16" height="9" rx="1.500"/><path d="M9 4.500h6"/>', close: '<path d="m6 6 12 12M18 6 6 18"/>',
  share: '<path d="M12 14.500V3.500M8.300 7 12 3.300 15.700 7M8.500 10.500H6.800a1.300 1.300 0 0 0-1.300 1.300v7.400a1.300 1.300 0 0 0 1.300 1.300h10.400a1.300 1.300 0 0 0 1.300-1.300v-7.400a1.300 1.300 0 0 0-1.300-1.300h-1.700"/>', add: '<rect x="4" y="4" width="16" height="16" rx="4.200"/><path d="M12 8.300v7.400M8.300 12h7.400"/>',
};
export const icon = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;
export const setIcon = (b, n, extra = '') => { b.innerHTML = icon(n) + extra; };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export { esc };

// one short message at a time, above everything else
let toastT; export function toast(msg, ms = 2400) { const v = $('#toast'); v.textContent = msg; v.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => v.classList.remove('on'), ms); }
export const hush = () => { clearTimeout(toastT); $('#toast').classList.remove('on'); };

// a sheet slides up from the bottom edge and answers with whatever closed it
const wrap = $('#sheetwrap'), sheetEl = $('#sheet'); let sheetDone = null, outT;
export function sheet(build, opt = {}) {
  closeSheet(); clearTimeout(outT); wrap.classList.remove('out'); sheetEl.replaceChildren(); wrap.hidden = false; sheetEl.scrollTop = 0; sheetEl.setAttribute('aria-label', opt.label || '');
  return new Promise(ok => { sheetDone = v => { sheetDone = null; document.activeElement?.blur?.(); wrap.classList.add('out'); outT = setTimeout(() => { wrap.hidden = true; wrap.classList.remove('out'); sheetEl.replaceChildren(); }, 170); ok(v); }; build(sheetEl, v => closeSheet(v)); sheetEl.querySelector('[data-focus]')?.focus(); });
}
export function closeSheet(v) { if (sheetDone) sheetDone(v); }
addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
// while the keyboard is up, the sheet stands on top of it, and afterwards nothing stays shifted
const vv = window.visualViewport, room = () => { const up = vv && !wrap.hidden && innerHeight - vv.height > 120; Object.assign(wrap.style, up ? { top: vv.offsetTop + 'px', height: vv.height + 'px', bottom: 'auto' } : { top: '', height: '', bottom: '' }); }; vv?.addEventListener('resize', room); vv?.addEventListener('scroll', room);
addEventListener('focusout', () => setTimeout(() => { if (!/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) scrollTo(0, 0); }, 60));
wrap.addEventListener('pointerdown', e => { if (e.target === wrap && !wrap.dataset.lock) closeSheet(); });
export const ask = (title, text, yes, bad) => sheet((s, done) => { s.append(el('h2', '', title)); if (text) s.append(el('p', '', text)); const r = el('div', 'row'), a = el('button', bad ? 'pill danger' : 'big', yes), b = el('button', 'pill ghost', 'Cancel'); a.style.height = b.style.height = '50px'; a.style.flex = b.style.flex = '1'; a.onclick = () => done(true); b.onclick = () => done(false); r.append(b, a); s.append(r); });
export const menu = (title, items) => sheet((s, done) => { if (title) s.append(el('h2', '', title)); const m = el('div', 'menu'); for (const [label, val, bad] of items) { const b = el('button', bad ? 'bad' : '', label); b.onclick = () => done(val); m.append(b); } s.append(m); });
export const nameIt = (title, text, value, yes, second) => sheet((s, done) => {
  s.append(el('h2', '', title)); if (text) s.append(el('p', '', text)); const i = el('input'); i.type = 'text'; i.id = 'nameField'; i.value = value; i.maxLength = 28; i.setAttribute('aria-label', 'Name'); i.autocomplete = 'off'; s.append(i);
  const r = el('div', 'row'), a = el('button', 'big', yes); a.onclick = () => { const v = i.value.trim(); if (v) done({ name: v }); }; i.addEventListener('keydown', e => { if (e.key === 'Enter') a.click(); }); if (second) { const b = el('button', 'pill ghost', second); b.style.height = '52px'; b.onclick = () => done({ update: true }); r.append(b); } r.append(a); s.append(r); setTimeout(() => { i.focus(); i.select(); }, 60);
});

export const fmt = (id, v) => {
  if (id === 'tilt') return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v * 180 / Math.PI).toFixed(1) + '°'; const p = PARAMS.find(x => x[0] === id), u = p?.[7]; if (u === 'ev') return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1); if (u === 'x') return v.toFixed(2); if (u === 'stop') return v < .005 ? 'Off' : 'T' + (5.6 * (1.3 / 5.6) ** v).toFixed(1);
  if (u === 'deg') return Math.round(v * 90) + '°'; if (u === 'sh') return Math.round(v * 360) + '°'; if (u === 'sep') return String(Math.round(v / .45 * 100)); if (u === 'pm') { const n = Math.round(v * 250); return (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n); } const n = Math.round(v * 100); return n < 0 ? '−' + -n : String(n);
};

export class Ruler {
  constructor(on) {
    this.on = on; this.el = el('div', 'ruler'); this.out = el('output'); this.cv = el('canvas'); this.el.append(this.out, this.cv); this.el.setAttribute('role', 'slider'); this.el.tabIndex = 0; let sx = 0, sv = 0, down = false, last = 0;
    this.el.addEventListener('pointerdown', e => { down = true; sx = e.clientX; sv = this.v; try { this.el.setPointerCapture(e.pointerId); } catch (x) { /* synthetic */ } const n = performance.now(); if (n - last < 300) { this.reset(); down = false; } last = n; e.preventDefault(); });
    this.el.addEventListener('pointermove', e => { if (!down) return; const p = this.p, r = p[4] - p[3]; this.put(sv - (e.clientX - sx) / 620 * r); });
    const up = () => { if (down) { down = false; this.on(this.p[0], this.v, true); } }; this.el.addEventListener('pointerup', up); this.el.addEventListener('pointercancel', up);
    this.el.addEventListener('keydown', e => { const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (k) { this.put(this.v + k * this.p[6] * 5); this.on(this.p[0], this.v, true); e.preventDefault(); } });
  }
  show(p, v, home) { this.p = p; this.v = v; this.home = home; this.el.setAttribute('aria-label', p[1]); this.paint(); }
  put(v) { const p = this.p; v = Math.min(p[4], Math.max(p[3], Math.round(v / p[6]) * p[6])); if (Math.abs(v - this.home) < (p[4] - p[3]) * .008) v = this.home; if (v === this.v) return; this.v = v; this.paint(); this.on(p[0], v, false); }
  reset() { this.v = this.home; this.paint(); this.on(this.p[0], this.v, true); }
  paint() {
    const p = this.p; this.out.textContent = fmt(p[0], this.v); this.el.setAttribute('aria-valuetext', this.out.textContent); const c = this.cv, d = Math.min(3, devicePixelRatio || 1), w = this.el.clientWidth || 320, h = 26; if (c.width !== (w * d | 0)) { c.width = w * d | 0; c.height = h * d; } const g = c.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h);
    const r = p[4] - p[3], N = 60, step = 620 / N, x0 = w / 2 - (this.v - p[3]) / r * 620; for (let i = 0; i <= N; i++) { const x = x0 + i * step; if (x < -2 || x > w + 2) continue; const big = i % 10 === 0; g.fillStyle = big ? 'rgba(243,233,218,.75)' : 'rgba(166,173,204,.42)'; g.fillRect(x - .5, h - (big ? 18 : 11), 1, big ? 18 : 11); }
    const hx = x0 + (this.home - p[3]) / r * 620; g.fillStyle = '#ffb347'; g.beginPath(); g.arc(hx, 3, 2, 0, 7); g.fill();
  }
}

const GROUPS = ['Film', 'Light', 'Colour', 'Grain', 'Glow', 'Lens', 'Projector', 'Frame'];
export class Tune {
  // host: element; o: {look(), home(), change(k,v,final), film() }
  constructor(host, o) { this.o = o; this.host = host; this.group = 'Light'; this.par = {}; this.tabs = el('div', 'groups'); this.row = el('div', 'prow'); this.ruler = new Ruler((k, v, f) => { o.change(k, v, f); this.refresh(k); this.status(); });
    this.head = el('div', 'thead'); this.st = el('span'); this.undo = el('button', 'pill ghost', 'Undo'); this.save = el('button', 'pill', 'Save look'); this.undo.onclick = () => { o.undo(); this.build(); }; this.save.onclick = () => o.save(); this.head.append(this.st, this.undo, this.save); this.row2 = el('div', 'prow two'); host.append(this.head, this.tabs, this.row, this.row2, this.ruler.el); this.build(); }
  status() { const s = this.o.status(); this.st.textContent = s.text; this.undo.hidden = this.save.hidden = !s.changed; }
  build() {
    this.status(); this.tabs.replaceChildren(...GROUPS.map(g => { const b = el('button', g === this.group ? 'on' : '', g); b.onclick = () => { this.group = g; this.build(); b.scrollIntoView?.({ inline: 'center', block: 'nearest' }); }; return b; })); const L = complete(this.o.look()), H = complete(this.o.home()); this.row.replaceChildren(); this.ruler.el.hidden = true;
    const opts = (row, list, key, now) => { for (const [v, a, b] of list) { const q = el('button', 'opt' + (now === v ? ' on' : ''), a); if (b) q.append(el('small', '', b)); q.setAttribute('aria-pressed', now === v); q.onclick = () => { const x = [this.row.scrollLeft, this.row2.scrollLeft]; this.o.change(key, v, true); this.build(); this.row.scrollLeft = x[0]; this.row2.scrollLeft = x[1]; }; row.append(q); } };
    const lab = (row, t) => row.append(el('span', 'lab', t)), show = () => requestAnimationFrame(() => { for (const r of [this.row, this.row2]) { const o = r.querySelector('.on'); if (o && r.clientWidth && (o.offsetLeft < r.scrollLeft || o.offsetLeft + o.offsetWidth > r.scrollLeft + r.clientWidth)) r.scrollLeft = o.offsetLeft - 60; } }); this.row2.replaceChildren(); this.row2.hidden = !['Film', 'Frame'].includes(this.group);
    if (this.group === 'Film') { lab(this.row, 'Negative'); opts(this.row, NEGS, 'neg', L.neg); lab(this.row2, 'Print'); opts(this.row2, PRINTS, 'print', L.print); lab(this.row2, 'Film width'); opts(this.row2, GAUGES.map(([v, n]) => [v, n, v < 15 ? 'coarse' : v < 30 ? 'cinema' : v < 40 ? 'finer' : 'finest']), 'gauge', L.gauge); show(); return; }
    if (this.group === 'Frame') { lab(this.row, 'Shape'); opts(this.row, [['1.85', '1.85', 'cinema'], ['3:2', '3:2', '35 mm photo'], ['4:3', '4:3', 'old cinema'], ['16:9', '16:9', 'television'], ['2.39', '2.39', 'widescreen'], ['1:1', '1:1', 'square']], 'aspect', L.aspect); lab(this.row2, 'Date'); opts(this.row2, [[0, 'Off', 'no date'], [1, 'Stamped', 'orange, 1990s']], 'stamp', L.stamp); lab(this.row2, 'Edges'); opts(this.row2, [[0, 'Clean', 'cut straight'], [1, 'Camera gate', 'round, soft']], 'gate', L.gate); lab(this.row2, 'Stars'); opts(this.row2, [[4, '4', 'points'], [6, '6', 'points'], [8, '8', 'points']], 'starpts', L.starpts); show(); return; }
    const film = this.o.film?.(), list = PARAMS.filter(p => p[2] === this.group && (film || !['weave', 'flicker', 'shutter', 'sound'].includes(p[0]))); if (!list.some(p => p[0] === this.par[this.group])) this.par[this.group] = list[0]?.[0];
    this.btn = {}; for (const p of list) { const b = el('button', 'par'); b.append(p[1], el('b')); b.onclick = () => { this.par[this.group] = p[0]; this.pick(); b.scrollIntoView({ inline: 'center', block: 'nearest' }); }; this.btn[p[0]] = b; this.row.append(b); this.refresh(p[0]); } this.pick();
  }
  pick() { const k = this.par[this.group], p = PARAMS.find(x => x[0] === k); if (!p) return; for (const i in this.btn) this.btn[i].classList.toggle('on', i === k); this.ruler.el.hidden = false; this.ruler.show(p, complete(this.o.look())[k], complete(this.o.home())[k]); this.o.picked?.(k); }
  refresh(k) { const b = this.btn?.[k]; if (!b) return; const v = complete(this.o.look())[k], h = complete(this.o.home())[k]; b.lastChild.textContent = fmt(k, v); b.classList.toggle('mod', Math.abs(v - h) > 1e-6); }
  sync() { this.build(); }
  get current() { return ['Film', 'Frame'].includes(this.group) ? null : this.par[this.group]; }
}
