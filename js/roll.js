// The roll: every picture and film taken or imported, as contact prints.
import { S, eng, cur, clone, complete } from './core.js'; import { Store, uid } from './store.js'; import { $, el, icon, setIcon, toast, sheet, ask } from './ui.js';
import { loadStill, loadDepth, thumb, bake } from './photo.js'; import { probe } from './film.js'; import { Share } from './share.js'; import { Awake } from './awake.js'; import { drawStamp } from './stamp.js';

export const dur = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
export const Roll = {
  items: [], sel: null, urls: new Map(), on: {},
  init(on) {
    this.on = on; setIcon($('#rBack'), 'back'); $('#rBack').onclick = () => { if (this.sel) this.select(false); else on.back(); }; $('#rSelect').onclick = () => this.select(!this.sel); $('#rImport').onclick = $('#eImport').onclick = () => $('#file').click();
    $('#eSample').onclick = () => this.sample(); $('#file').onchange = async e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) await this.take(f); }; $('#sDelete').onclick = () => this.remove(); $('#sLove').onclick = () => this.love(); $('#sApply').onclick = () => this.apply(); $('#sExport').onclick = () => this.export();
    $('#grid').addEventListener('click', e => { const c = e.target.closest('.cell'); if (!c) return; const id = c.dataset.id; if (this.sel) { this.sel.has(id) ? this.sel.delete(id) : this.sel.add(id); c.classList.toggle('sel', this.sel.has(id)); c.setAttribute('aria-pressed', this.sel.has(id)); this.head(); } else on.open(id); });
  },
  async load() { this.items = await Store.items(); return this.items; },
  add(it) { this.items = [it, ...this.items.filter(x => x.id !== it.id)].sort((a, b) => b.t - a.t); this.count(); },
  count() { const n = this.items.length; $('#rollcount').textContent = n ? (n > 999 ? '999+' : n) : ''; },
  url(it) { const o = this.urls.get(it.id); if (o && o.b === it.thumb) return o.u; if (o) URL.revokeObjectURL(o.u); if (!it.thumb) return ''; const u = URL.createObjectURL(it.thumb); this.urls.set(it.id, { u, b: it.thumb }); return u; },
  // the small print: from memory or from storage
  async print(it) { if (!it.thumb) await Store.thumb(it); return this.url(it); },
  async original(it) { const b = await Store.blob(it.id); if (b) return b; throw new Error(it.imported ? 'The original is no longer on this phone. Import the same file again and it gets this look back.' : 'The original of this picture is no longer on this phone.'); },
  async keep(it) { it.rev = Date.now(); await Store.putItem(it); },
  enter() { S.view = 'roll'; this.sel = null; this.draw(); },
  cell(it) { const b = el('button', 'cell'); b.dataset.id = it.id; b.setAttribute('aria-label', (it.kind === 'film' ? 'Film ' : 'Picture ') + (it.n || '')); const u = this.url(it), i = el('img'); i.alt = ''; i.decoding = 'async'; i.draggable = false; b.append(i); if (u) i.src = u; else this.print(it).then(x => { if (x) i.src = x; else i.remove(); }, () => i.remove()); b.append(el('span', 'no', it.n ? String(it.n).padStart(2, '0') : '')); if (it.kind === 'film') b.append(el('span', 'du', dur((it.out || it.dur) - (it.in || 0)))); if (it.src === 'raw') b.append(el('span', 'du', 'RAW')); if (it.fav) { const l = el('span', 'lv'); l.innerHTML = icon('heart'); b.append(l); } return b; },
  draw() { const g = $('#grid'), y = g.scrollTop; g.replaceChildren(...this.items.map(i => this.cell(i))); g.scrollTop = y; const none = !this.items.length; $('#empty').hidden = !none; g.hidden = none; this.head(); this.count(); },
  head() { const s = this.sel, n = this.items.length, f = this.items.filter(i => i.kind === 'film').length, p = n - f, w = (k, a) => k ? `${k} ${a}${k > 1 ? 's' : ''}` : ''; $('#rTitle').textContent = s ? (s.size ? `${s.size} selected` : 'Tap to select') : 'Your roll'; $('#rSub').textContent = s ? '' : [w(p, 'picture'), w(f, 'film')].filter(Boolean).join(' and '); $('#rSelect').textContent = s ? 'Done' : 'Select'; $('#rSelect').hidden = !n; $('#rImport').hidden = !!s; $('#selbar').hidden = !(s && s.size); },
  select(on) { this.sel = on ? new Set() : null; this.draw(); },
  chosen() { return this.items.filter(i => this.sel?.has(i.id)); },
  async drop(id) { await Store.remove(id); const o = this.urls.get(id); if (o) { URL.revokeObjectURL(o.u); this.urls.delete(id); } this.items = this.items.filter(i => i.id !== id); this.count(); },
  async remove() { const l = this.chosen(), n = l.length; if (!await ask(n > 1 ? `Delete ${n} pictures?` : 'Delete this picture?', 'The untouched original goes too. This cannot be undone.', 'Delete', true)) return; for (const i of l) await this.drop(i.id); this.select(false); },
  async love() { const l = this.chosen(), on = l.some(i => !i.fav); for (const i of l) { i.fav = on ? 1 : 0; await this.keep(i); } this.select(false); },
  async apply() { const l = this.chosen(); for (const it of l) { it.look = { ...clone(complete(S.look)), aspect: it.look.aspect }; it.pname = cur().name; it.pid = cur().id; it.base = clone(it.look); it.stale = 1; await this.keep(it); } this.select(false); toast(`${cur().name} is now on ${l.length > 1 ? 'all of them' : 'it'}`); for (const it of l) { if (it.kind === 'film') continue; try { const o = await Store.blob(it.id); if (!o) continue; await loadStill(eng, o, it); await loadDepth(eng, it); if (it.look.stamp) eng.setStamp(drawStamp(it.t)); it.thumb = await thumb(eng, it, it.look); it.stale = 0; await this.keep(it); if (S.view === 'roll') this.draw(); } catch (e) { /* keeps the old print */ } } },
  // ---------- bringing pictures in from the phone
  async take(files) {
    let first = null, bad = 0, k = 0; const many = files.length > 1;
    for (const f of files) { k++; if (many) toast(`Importing ${k} of ${files.length}`, 9000); else toast('Importing', 9000); try { const it = await this.one(f); first ||= it; this.add(it); this.draw(); } catch (e) { bad++; this.err = e; console.warn('import', f.name, e); } }
    if (bad) toast(bad === files.length ? 'This file could not be opened here.' : `${bad} could not be opened.`, 4500); else toast(many ? `${files.length} pictures are on your roll` : 'It is on your roll'); if (first && !many) this.on.open(first.id);
  },
  async sample() { try { const b = await (await fetch(new URL('../img/christmas-room.jpg', import.meta.url))).blob(); await this.take([new File([b], 'Christmas room.jpg', { type: 'image/jpeg' })]); } catch (e) { toast('The sample could not be loaded.'); } },
  async one(f) {
    const lost = this.items.find(i => i.file === f.name && i.size === f.size); if (lost && !await Store.blob(lost.id)) { await Store.putBlob(lost.id, f.slice(0, f.size, f.type)); return lost; }        // the original of a picture that came back without it
    const L = clone(complete(S.look)), it = { id: uid(), t: Date.now(), at: f.lastModified || Date.now(), kind: 'photo', src: 'still', look: L, shot: clone(L), pname: cur().name, pid: cur().id, file: f.name, size: f.size, type: f.type, geo: { tall: false, rot: 0, flip: false, zoom: 1, cx: .5, cy: .5, tilt: 0, spot: null }, seed: 1 + Math.random() * 9e4 | 0, fav: 0, imported: 1 };
    const h = new Uint8Array(await f.slice(0, 16).arrayBuffer()), tiff = (h[0] === 0x49 && h[1] === 0x49 && h[2] === 42) || (h[0] === 0x4d && h[1] === 0x4d && h[3] === 42), vid = /^video\//.test(f.type) || /\.(mov|mp4|m4v|webm)$/i.test(f.name); if (it.look.stamp) eng.setStamp(drawStamp(it.t)); eng.setDepth(null);
    if (vid) { const p = await probe(f); Object.assign(it, { kind: 'film', w: p.w, h: p.h, dur: p.dur, fps: Math.round(p.fps), in: 0, out: 0 }); it.geo.tall = p.h > p.w; const { firstFrame } = await import('./dark.js'); await firstFrame(f); }
    else { if (tiff) it.src = 'raw'; const r = await loadStill(eng, f, it, it.src === 'raw' ? v => toast(`Opening the RAW, ${Math.round(v * 100)}%`, 9000) : null); if (it.note) toast(it.note, 6000); it.w = r.w; it.h = r.h; if (r.meta) it.meta = r.meta; if (r.date) it.t = r.date; it.geo.tall = r.h > r.w; }
    it.thumb = await thumb(eng, it, it.look); it.n = (await Store.get('counter', 0)) + 1; await Store.set('counter', it.n); it.rev = Date.now(); await Store.putBlob(it.id, f.slice(0, f.size, f.type)); await Store.putItem(it); return it;
  },
  // develops everything that is selected, then hands it over in one go
  async export() {
    const l = this.chosen().filter(i => i.kind !== 'film'), films = this.chosen().length - l.length; if (!l.length) { toast('Films are developed one at a time: open one first.', 4000); return; } const done = []; let stop = false; Awake.hold('develop');
    await sheet(async (s, close) => {
      s.append(el('h2', '', 'Developing')); const p = el('p', '', ''), bar = el('div', 'pbar'), b = el('i'); bar.append(b); s.append(p, bar); const x = el('button', 'pill ghost', 'Stop'); x.onclick = () => close(); const r = el('div', 'row'); r.append(x); s.append(r);
      for (let i = 0; i < l.length && !stop; i++) { p.textContent = `Picture ${i + 1} of ${l.length}`; const it = l[i]; try { await loadStill(eng, await this.original(it), it); await loadDepth(eng, it); if (it.look.stamp) eng.setStamp(drawStamp(it.t)); const o = await bake(eng, it, complete(it.look), { title: it.pname, progress: v => { b.style.width = (i + v) / l.length * 100 + '%'; } }); done.push([o.blob, fileName(it, 'jpg')]); } catch (e) { this.err = e; } }
      Awake.free('develop'); if (stop) return; const n = done.length; if (!n) { s.replaceChildren(el('h2', '', 'Nothing could be developed'), el('p', '', String(this.err?.message || ''))); return; }
      s.replaceChildren(el('h2', '', n > 1 ? `${n} pictures are ready` : 'Your picture is ready'), el('p', '', (films ? 'Films are developed one at a time, from their own page. ' : '') + `Next, choose ${n > 1 ? `Save ${n} Images` : 'Save Image'}.`)); const go = el('button', 'big', 'Save to phone');
      go.onclick = async () => { go.disabled = true; const q = await Share.files(done); go.disabled = false; if (q === 'shared' || q === 'saved') { close(); this.select(false); toast(n > 1 ? `${n} pictures saved` : 'Saved'); } else if (q === 'failed') toast('The phone refused: ' + Share.err, 5000); }; const rr = el('div', 'row'); rr.append(go); s.append(rr);
    }, { label: 'Save to phone' }); stop = true; Awake.free('develop');
  },
};
export const fileName = (it, ext, extra = '') => { const d = new Date(it.t), p = n => String(n).padStart(2, '0'); return `Emulsion ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}.${p(d.getSeconds())} ${String(it.pname || '').replace(/[^\p{L}\p{N} ._-]+/gu, '').trim()}${extra}`.trim() + '.' + ext; };
