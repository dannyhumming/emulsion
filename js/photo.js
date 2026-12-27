// Loading originals onto the GPU and baking finished stills, always from the untouched original.
import { ratio } from './looks.js';
import { exif } from './jpeg.js';
import P3ICC from './p3.js';

export const wide = (() => { try { const c = document.createElement('canvas'); c.width = c.height = 2; const g = c.getContext('2d', { colorSpace: 'display-p3' }); return g?.getContextAttributes?.().colorSpace === 'display-p3'; } catch (e) { return false; } })();
export const p3ctx = (c, opt = {}) => c.getContext('2d', wide ? { colorSpace: 'display-p3', ...opt } : opt);

const webkit = /AppleWebKit/.test(navigator.userAgent) && !/Chrome\//.test(navigator.userAgent);
const asImage = async blob => { const u = URL.createObjectURL(blob); try { const i = new Image(); i.src = u; await i.decode(); return i; } finally { setTimeout(() => URL.revokeObjectURL(u), 8000); } };
// iPhone browsers keep wide colour and HEIC intact through an image element, others through a bitmap
export async function decode(blob) { const a = [asImage, b => createImageBitmap(b)]; if (!webkit) a.reverse(); try { return await a[0](blob); } catch (e) { return a[1](blob); } }
// one shade everywhere: what an empty canvas looks like. A real photograph always carries some noise. Six small samples
// are enough, and unlike a look at the whole picture they cost no extra memory at the very moment when it is short.
export function flat(g, w, h) {
  let lo = 255, hi = 0; for (const [x, y] of [[.5, .5], [.1, .12], [.9, .16], [.16, .88], [.84, .9], [.5, .04]]) { const d = g.getImageData(Math.min(w - 16, x * w) | 0, Math.min(h - 16, y * h) | 0, 16, 16).data; for (let i = 0; i < d.length; i++) { if (i % 4 === 3) continue; if (d[i] < lo) lo = d[i]; if (d[i] > hi) hi = d[i]; } } return hi - lo < 3;
}
export async function empty(blob) { const b = await createImageBitmap(blob), c = document.createElement('canvas'); c.width = c.height = 160; const g = c.getContext('2d'); g.drawImage(b, 0, 0, 160, 160); b.close(); return flat(g, 160, 160); }
// the encoder in its own thread: strips from top to bottom, then the finished file
const press = o => { const wk = new Worker(new URL('./jpeg.js', import.meta.url), { type: 'module' }), ask = (m, move = []) => new Promise((ok, no) => { wk.onmessage = ({ data: r }) => r.t === 'err' ? no(new Error(r.e)) : ok(r); wk.onerror = e => no(new Error(e.message || 'encoder failed')); wk.postMessage(m, move); }); wk.postMessage({ t: 'open', ...o }); return { rows: async (buf, rows, flip) => (await ask({ t: 'rows', buf, rows, flip }, [buf])).buf, end: async () => (await ask({ t: 'end' })).blob, stop: () => wk.terminate() }; };
// the picture exactly as it lies on the GPU, top row first: the way out when a phone short of memory hands over an empty canvas
export function grab(eng) {
  const gl = eng.gl, s = eng.src, fb = gl.createFramebuffer(), strips = []; let lo = 255, hi = 0; gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, s.tex, 0);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) for (let y = 0; y < s.h; y += 512) { const n = Math.min(512, s.h - y), b = eng.read(0, y, s.w, n); strips.push([b, n]); for (let i = 0; i < b.length; i += 4004) for (let k = 0; k < 3; k++) { const v = b[i + k]; if (v < lo) lo = v; if (v > hi) hi = v; } }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); return { w: s.w, h: s.h, p3: s.p3, strips, flat: hi - lo < 3 };
}
export async function encode(g, item) { const p = press({ w: g.w, h: g.h, q: 97, icc: g.p3 ? P3ICC : null, exif: exif({ date: item.t, desc: 'Emulsion original', w: g.w, h: g.h }) }); try { for (const [b, n] of g.strips) await p.rows(b.buffer, n, false); return await p.end(); } finally { p.stop(); } }
// writes the moment of the shot into a picture that came from a canvas, so Photos files it under the right day
export async function dated(blob, item) { const h = new Uint8Array(await blob.slice(0, 2).arrayBuffer()); if (h[0] !== 0xff || h[1] !== 0xd8) return blob; const x = exif({ date: item.t, desc: 'Emulsion original', w: item.w, h: item.h }), n = x.length + 2; return new Blob([h, new Uint8Array([0xff, 0xe1, n >> 8, n & 255]), x, blob.slice(2)], { type: blob.type }); }
// puts a still on the GPU in Display-P3, strip by strip to stay light on memory
export async function loadStill(eng, blob, item, tick) {
  if (item.src === 'raw') { const { develop } = await import('./raw.js'); try { return await develop(blob, eng, tick); } catch (e) { if (e.code !== 'compression') throw e; item.src = 'still'; item.note = 'Opened with the phone’s own RAW processing, because this file uses a compression the page cannot read.'; } }
  const img = await decode(blob); let w = img.naturalWidth || img.width, h = img.naturalHeight || img.height; const lim = Math.min(eng.maxTex, 8192), k = Math.min(1, lim / Math.max(w, h)); w = Math.round(w * k); h = Math.round(h * k); const gl = eng.gl;
  if (!wide) { eng.upload(img, w, h, { p3: false }); img.close?.(); return { w, h }; }
  eng.upload(null, w, h, { p3: true }); const sh = Math.min(h, 768), c = document.createElement('canvas'); c.width = w; c.height = sh; const g = p3ctx(c, { willReadFrequently: true });
  for (let y = 0; y < h; y += sh) { const r = Math.min(sh, h - y); g.clearRect(0, 0, w, sh); g.drawImage(img, 0, -y, w, h); const d = g.getImageData(0, 0, w, r, { colorSpace: 'display-p3' }); gl.bindTexture(gl.TEXTURE_2D, eng.src.tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, w, r, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(d.data.buffer)); }
  c.width = c.height = 1; img.close?.(); return { w, h };
}
// the stored distance map of an item, or none
export async function loadDepth(eng, item) {
  eng.setDepth(null); if (!(item.look.blur > .005) || !item.depthOn) return; const { Store } = await import('./store.js'), k = await Store.blob(item.id + '~d'); if (!k) return; const h = new Uint32Array(await k.slice(0, 8).arrayBuffer()), d = new Uint8Array(await k.slice(8).arrayBuffer());
  const a = await new Promise(r => { const iv = setInterval(() => eng.poll(), 6); eng.shrink(h[0], h[1], b => { clearInterval(iv); r(b); }); }); for (let n = 0; n < d.length; n++) a[n * 4 + 3] = d[n]; eng.setDepth(a, h[0], h[1]);
}
// picture shape for an item: the look's ratio, stood up or laid down
export const shape = (look, geo) => { const r = ratio(look.aspect); return geo.tall ? 1 / r : r; };
export const geoOf = i => ({ rot: 0, flip: false, zoom: 1, cx: .5, cy: .5, tilt: 0, ...i.geo });
export function outSize(eng, item, look, longest) {
  const E = eng.constructor, a = shape(look, item.geo), G = geoOf(item), m = E.map({ sw: eng.src.w, sh: eng.src.h, aspect: a, ...G, rot: G.rot + (eng.src.rot || 0) }); let w = m.pxW, h = m.pxH; if (longest) { const k = longest / Math.max(w, h); w *= k; h *= k; } const s = Math.min(1, 8000 / Math.max(w, h)); return [Math.max(16, Math.round(w * s / 2) * 2), Math.max(16, Math.round(h * s / 2) * 2)];
}
export async function thumb(eng, item, look, S = 420) {
  const a = shape(look, item.geo), w = a >= 1 ? Math.round(S * a / 2) * 2 : S, h = a >= 1 ? S : Math.round(S / a / 2) * 2, r = eng.rt('thumbOut', w, h, { byte: true });
  eng.render(look, geoOf(item), w, h, { key: 'th', target: r, seed: item.seed, p3: wide, depth: item.depthOn, focus: item.geo.focus, spot: item.geo.spot }); const gl = eng.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, r.fb); const b = eng.read(0, 0, w, h); eng.drop('th'); return pixelsToBlob(b, w, h, .86);
}
export async function pixelsToBlob(b, w, h, q) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = p3ctx(c), id = wide ? new ImageData(w, h, { colorSpace: 'display-p3' }) : new ImageData(w, h), st = w * 4; for (let y = 0; y < h; y++) id.data.set(b.subarray((h - 1 - y) * st, (h - y) * st), y * st); g.putImageData(id, 0, 0); return new Promise(r => c.toBlob(r, 'image/jpeg', q));
}
// full-size finished picture: rendered in tiles, encoded without colour subsampling, in Display-P3
export async function bake(eng, item, look, { longest = 0, q = 95, progress, title } = {}) {
  const [w, h] = outSize(eng, item, look, longest), gl = eng.gl, T = Math.min(2048, eng.maxTex), th = Math.min(T, h) & ~7, G = geoOf(item);
  const pr = press({ w, h, q, icc: P3ICC, exif: exif({ date: item.t, desc: title || 'Emulsion', w, h }) });
  try {
    let first = true, done = 0, buf = null;
    for (let top = 0; top < h; top += th) {
      const rows = Math.min(th, h - top), strip = buf && buf.byteLength === w * rows * 4 ? new Uint8Array(buf) : new Uint8Array(w * rows * 4);
      for (let x = 0; x < w; x += T) {
        const tw = Math.min(T, w - x), r = eng.rt('bakeOut', tw, rows, { byte: true });
        eng.render(look, G, w, h, { key: 'bk', region: [x, h - top - rows, tw, rows], first, target: r, vp: [0, 0, tw, rows], seed: item.seed, p3: true, max: 1800, quality: 1, depth: item.depthOn, focus: item.geo.focus, spot: item.geo.spot }); first = false;
        gl.bindFramebuffer(gl.FRAMEBUFFER, r.fb); if (tw === w) eng.read(0, 0, tw, rows, strip); else { const t = eng.read(0, 0, tw, rows); for (let y = 0; y < rows; y++) strip.set(t.subarray(y * tw * 4, (y + 1) * tw * 4), (y * w + x) * 4); }
      }
      buf = await pr.rows(strip.buffer, rows, true); done += rows; progress?.(done / h); await new Promise(r => setTimeout(r));
    }
    return { blob: await pr.end(), w, h };
  } finally { pr.stop(); eng.drop('bk'); eng.drop('bakeOut'); }
}
