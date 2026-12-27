// The depth lens: a small network that measures distance, so the background can fall out of focus like behind a fast cinema lens.
import { Store } from './store.js';
// the network comes in parts, so a download that breaks off goes on where it stopped
const FILES = [['wasm', ['../vendor/ort/ort.wasm.gz'], 3798999], ['model', [0, 1, 2, 3, 4, 5].map(i => `../models/depth-small.${i}.bin`), 19093090]], VER = 2;
// packed files are opened here, unless the server or the browser has done so already
const open = async b => { const h = new Uint8Array(await b.slice(0, 2).arrayBuffer()); return h[0] === 0x1f && h[1] === 0x8b ? new Response(b.stream().pipeThrough(new DecompressionStream('gzip'))).blob() : b; };
// quarter turns clockwise of a small RGBA picture
const turn = (a, w, h, q) => { q &= 3; if (!q) return { a, w, h }; const W = q & 1 ? h : w, H = q & 1 ? w : h, s = new Uint32Array(a.buffer, a.byteOffset, w * h), d = new Uint32Array(w * h); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) d[y * W + x] = q === 1 ? s[(h - 1 - x) * w + y] : q === 2 ? s[(h - 1 - y) * w + w - 1 - x] : s[x * w + w - 1 - y]; return { a: new Uint8Array(d.buffer), w: W, h: H }; };
const near = v => Math.max(14, Math.round(v / 14) * 14);
export const Depth = {
  state: 'off', got: 0, total: FILES.reduce((a, f) => a + f[2], 0), jobs: new Map(), n: 0, ms: 0, err: '',
  get busy() { return this.jobs.size > 0; }, get offline() { return /no connection/.test(this.err); },          // then the next look that needs it tries again
  async file([k, paths, size], tick) {
    const id = `~lens-${k}-${VER}`, c = await Store.blob(id).catch(() => null); if (c?.size) { this.got += size; tick?.(); return c.arrayBuffer(); }
    const all = []; for (const path of paths) {
      const part = `${id}-${all.length}`; let b = paths.length > 1 ? await Store.blob(part).catch(() => null) : null; if (b?.size) { this.got += b.size; tick?.(); all.push(b); continue; }
      const r = await fetch(new URL(path, import.meta.url)).catch(() => { throw new Error('no connection'); }); if (!r.ok) throw new Error('the server answered ' + r.status); const got = []; if (r.body?.getReader) { const q = r.body.getReader(); for (;;) { const { done, value } = await q.read().catch(() => { throw new Error('no connection'); }); if (done) break; got.push(value); this.got += value.length; tick?.(); } } else { const a = await r.arrayBuffer(); got.push(a); this.got += a.byteLength; tick?.(); }
      b = new Blob(got); if (paths.length > 1) await Store.putBlob(part, b).catch(() => {}); all.push(b);
    }
    let b = new Blob(all); if (b.size !== size) { for (let i = 0; i < all.length; i++) await Store.delBlob(`${id}-${i}`).catch(() => {}); throw new Error('no connection, the depth lens arrived incomplete'); }
    b = await open(b); const a = await b.arrayBuffer(); await Store.putBlob(id, new Blob([a])).catch(() => {}); if (paths.length > 1) for (let i = 0; i < all.length; i++) await Store.delBlob(`${id}-${i}`).catch(() => {}); return a;
  },
  // loads once; every caller shares the same promise
  load(tick) {
    this.ticks ||= new Set(); if (tick) this.ticks.add(tick); if (this.p) return this.p; this.state = 'loading'; this.got = 0; this.err = ''; const say = () => this.ticks.forEach(f => f(Math.min(1, this.got / this.total)));
    return this.p = (async () => { try { const [wasm, model] = [await this.file(FILES[0], say), await this.file(FILES[1], say)]; const w = this.w = new Worker(new URL('./depth-worker.js', import.meta.url), { type: 'module' }); await new Promise((ok, no) => { w.onmessage = ({ data: m }) => { if (m.t === 'ready') ok(); else if (m.t === 'err') no(new Error(m.e)); }; w.onerror = e => no(new Error(e.message || 'the depth lens did not start')); w.postMessage({ t: 'load', wasm, model }, [wasm, model]); setTimeout(() => no(new Error('the depth lens took too long')), 60000); });
      w.onmessage = ({ data: m }) => { const j = this.jobs.get(m.id); this.jobs.delete(m.id); if (!j) return; if (m.t === 'err') j.no(new Error(m.e)); else { this.ms = this.ms ? this.ms * .7 + m.ms * .3 : m.ms; j.ok(m); } }; this.state = 'ready'; return true; } catch (e) { this.err = String(e.message || e); this.state = this.offline ? 'off' : 'failed'; this.p = null; this.w?.terminate(); this.w = null; throw e; } finally { this.ticks.clear(); } })();
  },
  run(px, w, h) { const id = ++this.n; return new Promise((ok, no) => { this.jobs.set(id, { ok, no }); this.w.postMessage({ t: 'run', id, px, w, h }, [px]); }); },
  stop() { this.w?.terminate(); this.w = null; this.p = null; this.jobs.clear(); this.state = 'off'; },
  size(sw, sh, short) { const k = short / Math.min(sw, sh); return [near(sw * k), near(sh * k)]; },
  // measures the picture that is on the GPU; short: length of the shorter side in pixels (more = finer edges, slower)
  async measure(eng, short, mem) { const s = eng.src, [w, h] = this.size(s.w, s.h, short), px = await new Promise(r => { const iv = setInterval(() => eng.poll(), 6); eng.shrink(w, h, b => { clearInterval(iv); r(b); }); }); const q = (s.rot || 0) & 3; if (!q) return this.pack(await this.run(px.buffer, w, h), mem); const a = turn(px, w, h, q), z = this.pack(await this.run(a.a.buffer, a.w, a.h), mem); return turn(z.a, z.w, z.h, 4 - q); },
  // relative distance (1 = near) with the small picture beside it, which later pulls the edges tight
  pack({ d, w, h, px }, mem) {
    const n = w * h, s = Float32Array.from(d).sort(), lo0 = s[Math.floor(n * .02)], hi0 = s[Math.floor(n * .985)], hi1 = Math.max(hi0, lo0 + .35 * Math.abs(hi0) + 1e-3); let lo = lo0, hi = hi1; if (mem) { if (mem.hi) { lo = mem.lo += (lo0 - mem.lo) * .45; hi = mem.hi += (hi1 - mem.hi) * .45; } else { mem.lo = lo; mem.hi = hi; } } const a = new Uint8Array(px); for (let i = 0; i < n; i++) a[i * 4 + 3] = Math.min(255, Math.max(0, (d[i] - lo) / (hi - lo) * 255)); return { a, w, h };
  },
  // distance at a point of the original picture, or of whatever stands nearest the middle
  at(z, x, y) { const cx = Math.round(x * z.w), cy = Math.round(y * z.h); let t = 0, n = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const u = cx + i, v = cy + j; if (u < 0 || v < 0 || u >= z.w || v >= z.h) continue; t += z.a[(v * z.w + u) * 4 + 3]; n++; } return n ? t / n / 255 : .5; },
  middle(z, x = .5, y = .48) { const H = new Float32Array(256); let W = 0; for (let j = 0; j < z.h; j += 2) for (let i = 0; i < z.w; i += 2) { const dx = (i / z.w - x) / .10, dy = (j / z.h - y) / .12, w = Math.exp(-.5 * (dx * dx + dy * dy)); H[z.a[(j * z.w + i) * 4 + 3]] += w; W += w; } let c = 0; for (let k = 255; k >= 0; k--) { c += H[k]; if (c > W * .45) return k / 255; } return .5; },
};
