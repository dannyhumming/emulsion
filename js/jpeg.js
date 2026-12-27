// Baseline JPEG encoder that keeps full colour resolution (4:4:4), so grain keeps its colour.
// Runs as a worker: {t:'open',w,h,q,icc,exif} then {t:'rows',buf,rows,flip} strips from top to bottom, then {t:'end'}.
const ZZ = [0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63];
const LQ = [16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99];
const CQ = [17, 18, 24, 47, 99, 99, 99, 99, 18, 21, 26, 66, 99, 99, 99, 99, 24, 26, 56, 99, 99, 99, 99, 99, 47, 66, 99, 99, 99, 99, 99, 99, ...new Array(32).fill(99)];
const DCL = [[0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]], DCC = [[0, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]];
const hx = s => s.match(/../g).map(x => parseInt(x, 16));
const ACL = [[0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 0x7d], hx('01020300041105122131410613516107227114328191a1082342b1c11552d1f02433627282090a161718191a25262728292a3435363738393a434445464748494a535455565758595a636465666768696a737475767778797a838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae1e2e3e4e5e6e7e8e9eaf1f2f3f4f5f6f7f8f9fa')];
const ACC = [[0, 2, 1, 2, 4, 4, 3, 4, 7, 5, 4, 4, 0, 1, 2, 0x77], hx('0001020311040521310612415107617113223281081442 91a1b1c109233352f0156272d10a162434e125f11718191a262728292a35363738393a434445464748494a535455565758595a636465666768696a737475767778797a82838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae2e3e4e5e6e7e8e9eaf2f3f4f5f6f7f8f9fa'.replace(/ /g, ''))];
const huff = ([n, v]) => { const c = new Uint32Array(256), l = new Uint8Array(256); let k = 0, code = 0; for (let i = 0; i < 16; i++) { for (let j = 0; j < n[i]; j++) { c[v[k]] = code++; l[v[k]] = i + 1; k++; } code <<= 1; } return { c, l }; };
export class Jpeg {
  constructor(w, h, q = 95, icc, exif) {
    this.w = w; this.h = h; this.parts = []; this.out = new Uint8Array(1 << 20); this.n = 0; this.acc = 0; this.bits = 0; this.pd = [0, 0, 0];
    const s = q < 50 ? 5000 / q : 200 - q * 2, mk = t => t.map(x => Math.max(1, Math.min(255, Math.floor((x * s + 50) / 100)))); const ql = mk(LQ), qc = mk(CQ);
    const af = [1, 1.387039845, 1.306562965, 1.175875602, 1, .785694958, .541196100, .275899379], fd = t => { const o = new Float32Array(64); for (let i = 0; i < 64; i++) o[i] = 1 / (t[i] * af[i >> 3] * af[i & 7] * 8); return o; };
    this.fl = fd(ql); this.fc = fd(qc); this.hd = [huff(DCL), huff(DCC)]; this.ha = [huff(ACL), huff(ACC)]; this.blk = new Float32Array(64); this.zz = new Int32Array(64);
    this.b16(0xffd8); this.b16(0xffe0); this.b16(16); this.bytes([74, 70, 73, 70, 0, 1, 1, 1, 0, 72, 0, 72, 0, 0]);
    if (exif) { this.b16(0xffe1); this.b16(exif.length + 2); this.bytes(exif); }
    if (icc) { this.b16(0xffe2); this.b16(icc.length + 16); this.bytes([73, 67, 67, 95, 80, 82, 79, 70, 73, 76, 69, 0, 1, 1]); this.bytes(icc); }
    for (const [i, t] of [[0, ql], [1, qc]]) { this.b16(0xffdb); this.b16(67); this.b8(i); for (let k = 0; k < 64; k++) this.b8(t[ZZ[k]]); }
    this.b16(0xffc0); this.b16(17); this.b8(8); this.b16(h); this.b16(w); this.bytes([3, 1, 0x11, 0, 2, 0x11, 1, 3, 0x11, 1]);
    for (const [i, t] of [[0, DCL], [0x10, ACL], [1, DCC], [0x11, ACC]]) { this.b16(0xffc4); this.b16(3 + 16 + t[1].length); this.b8(i); this.bytes(t[0]); this.bytes(t[1]); }
    this.b16(0xffda); this.b16(12); this.bytes([3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0]);
  }
  room(k) { if (this.n + k > this.out.length) { this.parts.push(this.out.slice(0, this.n)); this.n = 0; } }
  b8(v) { this.room(1); this.out[this.n++] = v; } b16(v) { this.b8(v >> 8 & 255); this.b8(v & 255); } bytes(a) { for (const v of a) this.b8(v); }
  put(code, len) { this.acc = (this.acc << len) | code; this.bits += len; while (this.bits >= 8) { const b = this.acc >>> (this.bits - 8) & 255; this.out[this.n++] = b; if (b === 255) this.out[this.n++] = 0; this.bits -= 8; } this.acc &= (1 << this.bits) - 1; }
  dct(d) {
    for (let i = 0; i < 64; i += 8) this.d8(d, i, 1); for (let i = 0; i < 8; i++) this.d8(d, i, 8);
  }
  d8(d, o, s) {
    const a0 = d[o], a1 = d[o + s], a2 = d[o + 2 * s], a3 = d[o + 3 * s], a4 = d[o + 4 * s], a5 = d[o + 5 * s], a6 = d[o + 6 * s], a7 = d[o + 7 * s];
    const t0 = a0 + a7, t7 = a0 - a7, t1 = a1 + a6, t6 = a1 - a6, t2 = a2 + a5, t5 = a2 - a5, t3 = a3 + a4, t4 = a3 - a4; let p0 = t0 + t3, p3 = t0 - t3, p1 = t1 + t2, p2 = t1 - t2;
    d[o] = p0 + p1; d[o + 4 * s] = p0 - p1; const z1 = (p2 + p3) * .707106781; d[o + 2 * s] = p3 + z1; d[o + 6 * s] = p3 - z1;
    p0 = t4 + t5; p1 = t5 + t6; p2 = t6 + t7; const z5 = (p0 - p2) * .382683433, z2 = .541196100 * p0 + z5, z4 = 1.306562965 * p2 + z5, z3 = p1 * .707106781, z11 = t7 + z3, z13 = t7 - z3;
    d[o + 5 * s] = z13 + z2; d[o + 3 * s] = z13 - z2; d[o + s] = z11 + z4; d[o + 7 * s] = z11 - z4;
  }
  block(f, c, t) {
    const d = this.blk, z = this.zz, hd = this.hd[t], ha = this.ha[t]; this.dct(d);
    for (let i = 0; i < 64; i++) { const v = d[ZZ[i]] * f[ZZ[i]]; z[i] = v < 0 ? (v - .5) | 0 : (v + .5) | 0; }
    const df = z[0] - this.pd[c]; this.pd[c] = z[0]; let a = df < 0 ? -df : df, n = 32 - Math.clz32(a); this.put(hd.c[n], hd.l[n]); if (n) this.put(df < 0 ? df + (1 << n) - 1 : df, n);
    let e = 63; while (e > 0 && !z[e]) e--; let run = 0;
    for (let i = 1; i <= e; i++) { const v = z[i]; if (!v) { run++; continue; } while (run > 15) { this.put(ha.c[0xf0], ha.l[0xf0]); run -= 16; } a = v < 0 ? -v : v; n = 32 - Math.clz32(a); const s = run << 4 | n; this.put(ha.c[s], ha.l[s]); this.put(v < 0 ? v + (1 << n) - 1 : v, n); run = 0; }
    if (e < 63) this.put(ha.c[0], ha.l[0]);
  }
  // rgba rows, `rows` high; flip = first row in the buffer is the bottom one. rows must be a multiple of 8 except in the last strip
  rows(buf, rows, flip) {
    const w = this.w, d = this.blk, st = w * 4;
    for (let y = 0; y < rows; y += 8) for (let x = 0; x < w; x += 8) {
      this.room(4096);
      for (let c = 0; c < 3; c++) {
        let k = 0;
        for (let j = 0; j < 8; j++) { const yy = Math.min(y + j, rows - 1), ro = (flip ? rows - 1 - yy : yy) * st; for (let i = 0; i < 8; i++) { const p = ro + (x + i < w ? x + i : w - 1) * 4, r = buf[p], g = buf[p + 1], b = buf[p + 2]; d[k++] = c === 0 ? .299 * r + .587 * g + .114 * b - 128 : c === 1 ? -.168736 * r - .331264 * g + .5 * b : .5 * r - .418688 * g - .081312 * b; } }
        this.block(c ? this.fc : this.fl, c, c ? 1 : 0);
      }
    }
  }
  end() { if (this.bits) this.put((1 << (8 - this.bits)) - 1, 8 - this.bits); this.b16(0xffd9); this.parts.push(this.out.slice(0, this.n)); return this.parts; }
}
// EXIF block: capture time, profile and app name, so Photos files the picture under the right day
export function exif({ date, desc, w, h }) {
  const te = new TextEncoder(), z = s => { const a = te.encode(s); const b = new Uint8Array(a.length + 1); b.set(a); return b; }, p2 = n => String(n).padStart(2, '0');
  const d = new Date(date || Date.now()), ds = `${d.getFullYear()}:${p2(d.getMonth() + 1)}:${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`, off = -d.getTimezoneOffset(), oz = (off < 0 ? '-' : '+') + p2(Math.abs(off) / 60 | 0) + ':' + p2(Math.abs(off) % 60);
  const out = [], ifd = (tags, base) => { const head = 2 + tags.length * 12 + 4, b = [], x = []; let o = base + head; b.push(tags.length & 255, tags.length >> 8); for (const [id, ty, v] of tags) { b.push(id & 255, id >> 8, ty, 0); if (ty === 2) { const s = z(v); b.push(s.length & 255, s.length >> 8 & 255, 0, 0); if (s.length <= 4) { for (let i = 0; i < 4; i++) b.push(s[i] || 0); } else { b.push(o & 255, o >> 8 & 255, 0, 0); x.push(...s); o += s.length; if (s.length & 1) { x.push(0); o++; } } } else if (ty === 3) b.push(1, 0, 0, 0, v & 255, v >> 8, 0, 0); else b.push(1, 0, 0, 0, v & 255, v >> 8 & 255, v >> 16 & 255, v >> 24 & 255); } b.push(0, 0, 0, 0); return [...b, ...x]; };
  const t0 = p => [[0x010e, 2, desc || 'Emulsion'], [0x0112, 3, 1], [0x0131, 2, 'Emulsion'], [0x0132, 2, ds], [0x8769, 4, p]]; const len0 = ifd(t0(0), 8).length, e = [[0x9003, 2, ds], [0x9004, 2, ds], [0x9011, 2, oz], [0xa001, 3, 65535], [0xa002, 4, w], [0xa003, 4, h]];
  out.push(69, 120, 105, 102, 0, 0, 73, 73, 42, 0, 8, 0, 0, 0, ...ifd(t0(8 + len0), 8), ...ifd(e, 8 + len0)); return new Uint8Array(out);
}
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  let j = null; self.onmessage = ({ data: m }) => { try { if (m.t === 'open') j = new Jpeg(m.w, m.h, m.q, m.icc, m.exif); else if (m.t === 'rows') { j.rows(new Uint8Array(m.buf), m.rows, m.flip); self.postMessage({ t: 'ok', buf: m.buf }, [m.buf]); } else if (m.t === 'end') { const p = j.end(); j = null; self.postMessage({ t: 'done', blob: new Blob(p, { type: 'image/jpeg' }) }); } } catch (e) { self.postMessage({ t: 'err', e: String(e?.message || e) }); } };
}
