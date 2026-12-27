// Film engine: runs a camera picture through a virtual negative and print on the GPU.
import * as SH0 from './shaders.js';
import { NIGHT } from './scene.js';
const SH = { ...SH0, NIGHT };

const f16 = b64 => { const s = atob(b64), n = s.length, u = new Uint8Array(n); for (let i = 0; i < n; i++) u[i] = s.charCodeAt(i); return u.buffer; };
const ID3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
export const SRGB_TO_P3 = [0.822462, 0.177538, 0, 0.033194, 0.966806, 0, 0.017083, 0.072397, 0.91052];   // row major
const P3_TO_SRGB = [1.22494, -0.22494, 0, -0.042057, 1.042057, 0, -0.019638, -0.078636, 1.098274];
const colMajor = m => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
const mul3 = (a, b) => { const o = new Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]; return o; };

export class Engine {
  constructor(canvas, film, opt = {}) {
    this.canvas = canvas; this.film = film;
    const gl = this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: !!opt.preserve, powerPreference: 'high-performance', desynchronized: false });
    if (!gl) throw new Error('This browser has no WebGL 2');
    this.floatRT = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
    gl.getExtension('OES_texture_float_linear');
    this.p3 = false;
    if (opt.p3 !== false && 'drawingBufferColorSpace' in gl) { try { gl.drawingBufferColorSpace = 'display-p3'; this.p3 = gl.drawingBufferColorSpace === 'display-p3'; } catch (e) { /* sRGB it is */ } }
    this.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao);
    this.prog = {}; this.pool = new Map(); this.tabs = {}; this.luts = {}; this.plates = {};
    this.src = { tex: this.tex(gl.LINEAR), w: 1, h: 1, p3: false, linear: false };
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.DITHER);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    this.black = this.tex(gl.NEAREST); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
    canvas.addEventListener?.('webglcontextlost', e => { e.preventDefault(); this.lost = true; opt.onlost?.(); });
  }
  tex(filter, wrap) {
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap || gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap || gl.CLAMP_TO_EDGE);
    return t;
  }
  program(name) {
    if (this.prog[name]) return this.prog[name];
    const gl = this.gl, mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const p = gl.createProgram(), v = mk(gl.VERTEX_SHADER, SH.VERT), f = mk(gl.FRAGMENT_SHADER, SH[name]);
    gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(name + ': ' + (gl.getShaderInfoLog(f) || gl.getShaderInfoLog(v) || gl.getProgramInfoLog(p)));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i), nm = a.name.replace(/\[0\]$/, ''); u[nm] = { l: gl.getUniformLocation(p, a.name), t: a.type, n: a.size }; }
    return this.prog[name] = { p, u };
  }
  use(name) { const P = this.program(name); this.gl.useProgram(P.p); this.cur = P; this.unit = 0; return P; }
  set(o) {
    const gl = this.gl, U = this.cur.u;
    for (const k in o) {
      const u = U[k]; if (!u) continue; const v = o[k];
      switch (u.t) {
        case gl.FLOAT: u.n > 1 ? gl.uniform1fv(u.l, v) : gl.uniform1f(u.l, v); break;
        case gl.FLOAT_VEC2: gl.uniform2fv(u.l, v); break;
        case gl.FLOAT_VEC3: gl.uniform3fv(u.l, v); break;
        case gl.FLOAT_VEC4: gl.uniform4fv(u.l, v); break;
        case gl.FLOAT_MAT3: gl.uniformMatrix3fv(u.l, false, v); break;
        case gl.SAMPLER_2D: gl.activeTexture(gl.TEXTURE0 + this.unit); gl.bindTexture(gl.TEXTURE_2D, v); gl.uniform1i(u.l, this.unit++); break;
        case gl.SAMPLER_3D: gl.activeTexture(gl.TEXTURE0 + this.unit); gl.bindTexture(gl.TEXTURE_3D, v); gl.uniform1i(u.l, this.unit++); break;
        default: gl.uniform1i(u.l, v);
      }
    }
  }
  // reusable float render targets, keyed by role and size
  rt(key, w, h, opt = {}) {
    w = Math.max(1, w | 0); h = Math.max(1, h | 0);
    const gl = this.gl; let r = this.pool.get(key);
    if (r && r.w === w && r.h === h) return r;
    if (r) { gl.deleteFramebuffer(r.fb); r.all.forEach(t => gl.deleteTexture(t)); }
    const all = [], n = opt.count || 1, fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    for (let i = 0; i < n; i++) {
      const t = this.tex(gl.LINEAR);
      if (opt.byte || !this.floatRT) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0); all.push(t);
    }
    if (n > 1) gl.drawBuffers(all.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    r = { fb, t: all[0], all, w, h }; this.pool.set(key, r); return r;
  }
  drop(prefix) { const gl = this.gl; for (const [k, r] of this.pool) if (k.startsWith(prefix)) { gl.deleteFramebuffer(r.fb); r.all.forEach(t => gl.deleteTexture(t)); this.pool.delete(k); } }
  draw(target, vp) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fb : null);
    if (vp) gl.viewport(vp[0], vp[1], vp[2], vp[3]); else if (target) gl.viewport(0, 0, target.w, target.h); else gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  // ---------- film data
  tab(id) {
    if (this.tabs[id]) return this.tabs[id]; const gl = this.gl, F = this.film, t = this.tex(gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, F.ng, 1, 0, gl.RGBA, gl.FLOAT, new Float32Array(f16(F.negs[id].tab))); return this.tabs[id] = t;
  }
  lut(id) {
    if (this.luts[id]) return this.luts[id]; const gl = this.gl, n = this.film.n, u = new Uint16Array(f16(this.film.prints[id].lut)), a = new Float32Array(n * n * n * 4);
    for (let r = 0; r < n; r++) for (let g = 0; g < n; g++) for (let b = 0; b < n; b++) { const i = (r * n * n + g * n + b) * 3, j = (b * n * n + g * n + r) * 4; a[j] = u[i] / 65535; a[j + 1] = u[i + 1] / 65535; a[j + 2] = u[i + 2] / 65535; a[j + 3] = 1; }
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_3D, t);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, k, gl.CLAMP_TO_EDGE);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, n, n, n, 0, gl.RGBA, gl.FLOAT, a); return this.luts[id] = t;
  }
  // a tile of dye clouds, 2.5 micrometres per texel, calibrated so a 48 um aperture reads 1.0 rms
  plate(soft) {
    const key = soft.toFixed(1); if (this.plates[key]) return this.plates[key];
    const gl = this.gl, N = 1024, a = this.rt('plA', N, N), b = this.rt('plB', N, N);
    this.use('PLATE_SEED'); this.set({ uSeed: 11 }); this.draw(a);
    for (const r of [a, b]) { gl.bindTexture(gl.TEXTURE_2D, r.t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT); }
    const s = [1.9 * soft, 1.75 * soft, 2.35 * soft];
    this.use('PLATE_BLUR'); this.set({ uTex: a.t, uDir: [1 / N, 0], uS: s, uGain: 1 }); this.draw(b);
    const t = this.tex(gl.LINEAR, gl.REPEAT); gl.texImage2D(gl.TEXTURE_2D, 0, this.floatRT ? gl.RGBA16F : gl.RGBA8, N, N, 0, gl.RGBA, this.floatRT ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    this.use('PLATE_BLUR'); this.set({ uTex: b.t, uDir: [0, 1 / N], uS: s, uGain: 17 }); gl.viewport(0, 0, N, N); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.deleteFramebuffer(fb); gl.bindTexture(gl.TEXTURE_2D, t);
    try { gl.generateMipmap(gl.TEXTURE_2D); if (!gl.getError()) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); } catch (e) { /* stays bilinear */ }
    this.drop('pl'); return this.plates[key] = t;
  }
  // ---------- picture source
  upload(img, w, h, info = {}) {
    const gl = this.gl, s = this.src; if (this.camTex) s.tex = this.camTex; gl.bindTexture(gl.TEXTURE_2D, s.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    if (!img) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    else if (ArrayBuffer.isView(img)) {
      if (img instanceof Uint16Array) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, img);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, img);
    } else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    Object.assign(s, { w, h, p3: false, linear: false, toP3: null, raw: false, gain: 1, yup: false, rot: 0 }, info);
  }
  // RAW pictures arrive as light, in tiles: shared-exponent floats keep highlights at four bytes a pixel
  uploadLight(w, h) { const gl = this.gl, s = this.src; if (this.camTex) s.tex = this.camTex; gl.bindTexture(gl.TEXTURE_2D, s.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB9_E5, w, h, 0, gl.RGB, gl.UNSIGNED_INT_5_9_9_9_REV, null); Object.assign(s, { w, h, p3: true, linear: true, toP3: null, raw: true, gain: 1, yup: false, rot: 0 }); }
  lightTile(x, y, w, h, px) { const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, this.src.tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, gl.RGB, gl.UNSIGNED_INT_5_9_9_9_REV, px); }
  // distance map: small RGBA picture whose alpha says how near each point is
  setDepth(data, w, h) {
    const gl = this.gl; if (!data) { this.depth = null; return; }
    this.depthTex ||= this.tex(gl.LINEAR); gl.bindTexture(gl.TEXTURE_2D, this.depthTex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data); this.depth = { t: this.depthTex, w, h };
  }
  // hands back a small copy of the source, first row on top, without stalling
  shrink(w, h, cb) { const s = this.src, r = this.rt('shrink', w, h, { byte: true }); this.use('SHRINK'); this.set({ uSrc: s.tex, uStep: [1 / w, 1 / h], uLinear: s.linear ? 1 : 0, uGain: s.gain || 1 }); this.draw(r); this.later(r, cb); }
  setStamp(canvas) { const gl = this.gl; if (!this.stamp) this.stamp = this.tex(gl.LINEAR); gl.bindTexture(gl.TEXTURE_2D, this.stamp); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas); this.stampA = canvas.width / canvas.height; }

  // the way from the source's colours to scene light in Display-P3; curve: the phone's tone curve is undone on the way
  space(curve) { const s = this.src; return curve ? { uTo709: colMajor(s.p3 ? P3_TO_SRGB : ID3), uToP3: colMajor(SRGB_TO_P3) } : { uTo709: ID3, uToP3: colMajor(s.toP3 || (s.p3 ? ID3 : SRGB_TO_P3)) }; }
  // frame geometry: output uv (0,0 = bottom left on the GPU) -> source uv (0,0 = first uploaded row = top)
  static map({ sw, sh, aspect, yup = false, rot = 0, flip = false, zoom = 1, cx = .5, cy = .5, tilt = 0 }) {
    const q = ((rot % 4) + 4) % 4, W = q & 1 ? sh : sw, H = q & 1 ? sw : sh;    // source as seen after rotation
    let w = 1, h = 1; if (W / H > aspect) w = aspect * H / W; else h = W / H / aspect;
    const cs = Math.cos(tilt), sn = Math.sin(tilt), ac = Math.abs(cs), as = Math.abs(sn);
    if (tilt) { const k = Math.min(1, W / (w * W * ac + h * H * as), H / (w * W * as + h * H * ac)); w *= k; h *= k; }   // a straightened frame never leaves the picture
    w /= zoom; h /= zoom;
    const bx = Math.min(.5, (w * W * ac + h * H * as) / W / 2), by = Math.min(.5, (w * W * as + h * H * ac) / H / 2), px = Math.min(Math.max(cx, bx), 1 - bx), py = Math.min(Math.max(cy, by), 1 - by);
    const fx = flip ? -1 : 1, f = (u, v) => {                                      // u,v in output, y up
      let x = (u - .5) * w * W * fx, y = (.5 - v) * h * H; [x, y] = [x * cs - y * sn, x * sn + y * cs];
      x = x / W + px; y = y / H + py;                                                // now in the rotated picture, y down
      return q === 0 ? [x, y] : q === 1 ? [y, 1 - x] : q === 2 ? [1 - x, 1 - y] : [1 - y, x];
    };
    const F = yup ? (u, v) => { const p = f(u, v); return [p[0], 1 - p[1]]; } : f, o = F(0, 0), a = F(1, 0), b = F(0, 1);
    return { m: [a[0] - o[0], a[1] - o[1], 0, b[0] - o[0], b[1] - o[1], 0, o[0], o[1], 1], pxW: w * W, pxH: h * H, w, h, px, py };
  }

  /* Renders one picture.
     L: look (see looks.js), G: geometry {rot,flip,zoom,cx,cy,tilt,aspect}, w,h: full output size
     o: {target, vp, region:[x,y,w,h] in output px for tiles, seed, frame, video, depth, spot, plain, max, quality} */
  render(L, G, w, h, o = {}) {
    const gl = this.gl, s = this.src, key = o.key || 'v', aspect = w / h, F = this.film;
    const g = Engine.map({ sw: s.w, sh: s.h, aspect, yup: s.yup, ...G, rot: (G.rot || 0) + (s.rot || 0) });
    const reg = o.region || [0, 0, w, h], mrg = o.region ? 12 : 0;
    const tw = reg[2] + mrg * 2, th = reg[3] + mrg * 2;
    const vid = !!o.video, fr = o.frame || 0, rnd = mulberry((o.seed || 1) * 7919 + (vid ? fr * 104729 : 0)), rg = o.gseed === undefined ? rnd : mulberry(o.gseed * 104729 + 17);
    const slow = t => Math.sin(t * 1.31 + (o.seed || 0)) * .5 + Math.sin(t * 2.17 + 1.7) * .3 + Math.sin(t * 5.03 + .4) * .2;
    const wv = vid ? L.weave * .0011 : 0, weave = [wv * (slow(fr / 24 * 1.9) + (rnd() - .5) * .55), wv * 1.25 * (slow(fr / 24 * 1.4 + 9) + (rnd() - .5) * .8)];
    const flick = vid ? L.flicker * .022 * ((rnd() - .5) * 1.2 + slow(fr / 24 * 6)) : 0;
    const distort = L.barrel * .085, ca = L.fringe * .0045, inset = (vid ? 1 + L.weave * .0045 : 1);
    const scan = {
      uSrc: s.tex, uMap: g.m, ...this.space(!s.raw), uSrcSize: [s.w, s.h], uAspect: aspect, uDistort: distort, uCA: ca,
      uHi: s.raw ? 0 : .80 * (L.latitude ?? 1), uK: s.raw ? 1 : 1.10, uLinear: s.linear ? 1 : 0, uGain: s.gain || 1, uZoom: inset, uWeave: weave, uNoCurve: s.raw ? 1 : 0,
    };
    // full resolution scan of this tile
    const a = this.rt(key + 'A', tw, th);
    this.use('SCAN'); this.set({ ...scan, uRegion: [(reg[0] - mrg) / w, (reg[1] - mrg) / h, w, h], uFoot: g.pxW / w }); this.draw(a);
    // motion blur: mix in the frame before this one, or a held in-between frame from a faster recording
    let A0 = a; const pk = key + 'P';
    if (vid && !o.region) {
      const prev = this.pool.get(pk), ok = prev && prev.w === tw && prev.h === th && (o.held || prev.fr === fr - 1);
      if (ok && o.blend > .005) { A0 = this.rt(key + 'M', tw, th); this.use('MIX2'); this.set({ uTex: a.t, uB: prev.t, uK: Math.min(.5, o.blend) }); this.draw(A0); }
      if (o.blend !== undefined) { const p = this.rt(pk, tw, th); this.use('ADD'); this.set({ uTex: a.t, uAmt: 1 }); this.draw(p); p.fr = fr; }
    }
    // whole picture at working size, for everything that spreads light
    let base = A0, gw = w, gh = h; const cap = o.max || 1400;
    if (o.region || Math.max(w, h) > cap) {
      const k = Math.min(1, cap / Math.max(w, h)); gw = Math.round(w * k); gh = Math.round(h * k); base = this.rt(key + 'G', gw, gh);
      if (!o.region || o.first !== false) { this.use('SCAN'); this.set({ ...scan, uRegion: [0, 0, gw, gh], uFoot: g.pxW / gw }); this.draw(base); }
    }
    let sharp = A0; const again = !o.region || o.first !== false;
    if (L.blur > .001 && !o.plain) {
      const hw = Math.max(2, gw >> 1), hh = Math.max(2, gh >> 1), bk = this.rt(key + 'B', hw, hh), dm = this.depth && o.depth !== false, R = Math.max(1.2, hh * .034 * (1 + L.blur * .55));
      if (again) {
        const half = this.rt(key + 'D', hw, hh), sp = o.spot || G.spot || [.5, .5, .24, .34]; this.use('DOWN'); this.set({ uTex: base.t, uPx: [1 / gw, 1 / gh], uFirst: 1, uBoost: .8 }); this.draw(half);
        gl.bindTexture(gl.TEXTURE_2D, half.t); if (!this.noMips) { if (!half.mips) { while (gl.getError()); } gl.generateMipmap(gl.TEXTURE_2D); if (!half.mips) { if (gl.getError()) this.noMips = true; else { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); half.mips = 1; } } }
        let dz = this.black; if (dm) { const z = this.rt(key + 'Z', hw, hh); this.use('DEPTHUP'); this.set({ uSrc: s.tex, uDepth: this.depth.t, uMap: g.m, uTx: [1 / this.depth.w, 1 / this.depth.h], uLinear: s.linear ? 1 : 0, uGain: s.gain || 1 }); this.draw(z); dz = z.t; }
        this.use('BOKEH'); this.set({ uTex: half.t, uDepth: dz, uMode: dm ? 1 : 0, uPx: [1 / hw, 1 / hh], uAperture: Math.min(1, L.blur * 1.1), uFocus: o.focus ?? G.focus ?? .8, uMaxR: R, uCount: o.quality ? 180 : 56, uCat: L.cateye ?? .5, uAspect: aspect, uLod: this.noMips ? 0 : Math.max(0, Math.log2(R * Math.sqrt(3.14 / (o.quality ? 180 : 56))) - .1), uSpot: [sp[0], 1 - sp[1], sp[2] * (L.focusr ?? 1), sp[3] * (L.focusr ?? 1)] }); this.draw(bk);
      }
      base = bk; sharp = this.rt(key + 'S', tw, th);
      this.use('MIXFOCUS'); this.set({ uTex: A0.t, uBlur: bk.t, uRegion: [(reg[0] - mrg) / w, (reg[1] - mrg) / h, w, h], uR: R }); this.draw(sharp);
    }
    // light pyramid and halos
    const wantHalo = !o.plain && (L.glow > 0 || L.halation > 0 || L.star > 0 || L.haze > 0);
    let halos = null;
    if (wantHalo) {
      halos = this.rt(key + 'H', gw >> 1, gh >> 1, { count: 2 });
      if (again) {
        const lv = [base]; let W = gw, H = gh; const from = base.w < gw ? 1 : 0;
        for (let i = 1; i <= 7; i++) {
          if (Math.min(W, H) < 4) { lv.push(lv[i - 1]); continue; }
          W = Math.max(2, W >> 1); H = Math.max(2, H >> 1); const r = this.rt(key + 'L' + i, W, H);
          this.use('DOWN'); this.set({ uTex: lv[i - 1].t, uPx: [(i === 1 && from ? .5 : 1) / lv[i - 1].w, (i === 1 && from ? .5 : 1) / lv[i - 1].h], uFirst: i === 1 ? 1 : 0, uBoost: 1.2 + 4 * (L.glowhot ?? .5) }); this.draw(r); lv.push(r);
        }
        let star = this.black;
        if (L.star > 0) star = this.star(key, lv[2], L, gh, lv[4]).t;
        const wt = (radius, spread) => { const c = Math.log2(Math.max(radius * gh / .95, 1.2)), v = [0]; let sum = 0; for (let i = 1; i <= 7; i++) { const x = Math.exp(-.5 * ((i - c) / spread) ** 2); v.push(x); sum += x; } return v.map(x => x / (sum || 1)); };
        this.use('HALOS'); this.set({ uL1: lv[1].t, uL2: lv[2].t, uL3: lv[3].t, uL4: lv[4].t, uL5: lv[5].t, uL6: lv[6].t, uL7: lv[7].t, uStar: star, uStarOn: L.star > 0 ? 1 : 0, uWG: wt(.012 + .075 * L.glowsize, 1.55), uWH: wt(.0045 + .012 * (L.halosize ?? .4), .95) }); this.draw(halos);
      }
    }
    // emulsion and lens softness, in micrometres on the film
    const mm = L.gauge, um = w / (mm * 1000), soft = .35 + L.soft * 1.9, sig = [7.6, 5.6, 5.9].map(v => Math.max(v * soft * um, .02));
    const b = this.rt(key + 'C', tw, th);
    this.use('SOFTH'); this.set({ uTex: sharp.t, uDir: [1 / tw, 0], uSig: o.plain ? [.02, .02, .02] : sig, uEdge: L.edge * 2.2, uRegion: [(reg[0] - mrg) / w, (reg[1] - mrg) / h, w, h], uAspect: aspect }); this.draw(b);
    // develop and print
    const N = F.negs[L.neg] || F.negs['5298'], K = L.dir, sep = [[1 + 2 * K, -K, -K], [-K, 1 + 2 * K, -K], [-K, -K, 1 + 2 * K]].flat();
    const cloud = L.grainsize, per = 1024 * .0025 * cloud, gs = [mm / per, mm / per / aspect];
    const wbK = L.warm * .13, tint = L.tint * .10;
    const tabT = this.tab(L.neg in F.negs ? L.neg : '5298'), lutT = this.lut(L.print in F.prints ? L.print : '5386'), plT = this.plate(1);
    const dust = new Float32Array(32), scr = new Float32Array(12); let hair = [0, 0, 0, 0];
    if (L.dust > 0 && !o.plain) {
      const n = vid ? Math.floor(rnd() * 3.2 * L.dust + rnd() * .5) : Math.round(L.dust * 7);
      for (let i = 0; i < Math.min(n, 8); i++) dust.set([rnd(), rnd(), (.0011 + .0042 * rnd() ** 3) * (vid ? 1.1 : .9), rnd() < .72 ? .5 + .6 * rnd() : -.75], i * 4);
      if (vid) { const seg = mulberry((o.seed || 1) * 31 + Math.floor(fr / 60)); if (seg() < L.dust * .55) { const x = seg(); scr.set([x + .003 * slow(fr / 24), seg(), .0007 + .0006 * seg(), .16 + .25 * L.dust * seg()], 0); } if (seg() < L.dust * .4) hair = [.12 + .76 * seg(), seg() < .5 ? .018 + .02 * seg() : .985 - .02 * seg(), seg() * 9, .85]; }
    }
    const stampOn = !!(L.stamp && this.stamp && !o.plain), sh2 = .036 * Math.min(1, 1.35 / Math.max(1, 1 / aspect)), sw2 = sh2 * (this.stampA || 6) / aspect;
    this.use('DEVELOP');
    this.set({
      uTex: b.t, uGlow: halos ? halos.all[0] : this.black, uHal: halos ? halos.all[1] : this.black, uTab: tabT, uLut: lutT, uPlate: plT, uStamp: this.stamp || this.black,
      uRect: [reg[0] / w, reg[1] / h, reg[2] / w, reg[3] / h], uTileOff: [mrg / tw, mrg / th, reg[2] / tw, reg[3] / th], uDir: [0, 1 / th], uSig: o.plain ? [.02, .02, .02] : sig, uEdge: L.edge * 2.2, uAspect: aspect,
      uM: colMajor(N.M), uK3: colMajor(sep), uR: colMajor(N.R), uC: colMajor(N.C || [0, 0, 0, 0, 0, 0, 0, 0, 0]), uE0: F.e0, uE1: F.e1, uX0: F.x0, uX1: F.x1, uN: F.n, uPmid: N.pmid,
      uWb: [wbK, -tint * .7, -wbK], uTiming: [L.light + (L.tr || 0) * .1, L.light + (L.tg || 0) * .1, L.light + (L.tb || 0) * .1], uHalCol: [1.0, .20, .02], uStarCol: [1.0, .93, .82],
      uLoTint: tintv(L.lowarm, .11), uHiTint: tintv(L.hiwarm, .075), uEv: L.ev * .30103, uContrast: L.contrast, uSat: L.sat, uXmas: L.xmas, uGlowAmt: o.plain ? 0 : L.glow * .42, uHalAmt: o.plain ? 0 : L.halation * .62, uStarAmt: o.plain ? 0 : L.star * 1.7, uFlare: o.plain ? 0 : L.haze * .22,
      uVig: o.plain ? 0 : L.vignette, uVigR: .9, uGrain: o.plain ? 0 : L.grain, uGrainCol: L.graincol, uLift: L.fade, uAmount: L.amount ?? 1, uToe: 0,
      uGrainScale: gs, uOff: [rg(), rg(), rg(), rg()], uFlick: flick, uP3out: (o.p3 ?? this.p3) ? 1 : 0, uGate: L.gate || 0, uGateBox: [1 - .012 / aspect, 1 - .012, .035, 0], uStampOn: stampOn ? 1 : 0, uStampRect: [1 - .055 / Math.max(1, aspect * .75) - sw2, .055, sw2, sh2],
      uMono: L.neg === '5222' ? 1 : 0, uLeak: L.leak || 0, uSeed: (o.seed || 1) % 97 + (vid ? .15 * slow(fr / 24) : 0), uDust: dust, uScratch: scr, uHair: hair, uFrameNo: fr, uCrisp: 0,
    });
    this.draw(o.target || null, o.vp || [0, 0, reg[2], reg[3]]);
  }
  // scan a frame and keep it for the next render's motion blend
  hold(G, w, h, key = 'v', L = {}) {
    const s = this.src, g = Engine.map({ sw: s.w, sh: s.h, aspect: w / h, yup: s.yup, ...G, rot: (G.rot || 0) + (s.rot || 0) }), p = this.rt(key + 'P', w, h);
    this.use('SCAN'); this.set({ uSrc: s.tex, uMap: g.m, ...this.space(true), uSrcSize: [s.w, s.h], uAspect: w / h, uDistort: 0, uCA: 0, uHi: .8 * (L.latitude ?? 1), uK: 1.1, uLinear: s.linear ? 1 : 0, uGain: 1, uZoom: 1, uWeave: [0, 0], uNoCurve: 0, uRegion: [0, 0, w, h], uFoot: g.pxW / w }); this.draw(p); p.fr = -9;
  }
  star(key, src, L, gh, wide) {
    const gl = this.gl, w = src.w, h = src.h, sum = this.rt(key + 'St', w, h); gl.bindFramebuffer(gl.FRAMEBUFFER, sum.fb); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    const n = L.starpts || 4, a0 = (L.starrot ?? .5) * Math.PI / 2; const t0 = this.rt(key + 'Sa', w, h), t1 = this.rt(key + 'Sb', w, h);
    for (let i = 0; i < n; i++) {
      const an = a0 + i / n * Math.PI * 2, d = [Math.cos(an) / w, Math.sin(an) / h]; let from = src, k = Math.max(.6, h / 260);
      for (let p = 0; p < 3; p++) { const to = p & 1 ? t1 : t0; this.use('STREAK'); this.set({ uTex: from.t, uDir: [d[0] * k, d[1] * k], uAtt: .885, uB: 4 ** p, uFirst: p === 0 ? 1 : 0, uThr: .9, uWide: wide.t }); this.draw(to); from = to; }
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); this.use('ADD'); this.set({ uTex: from.t, uAmt: 1 }); this.draw(sum); gl.disable(gl.BLEND);
    }
    return sum;
  }
  // the painted winter night, drawn into the picture source as real light
  scene(t, w, h, lit = 1, look = [0, 0]) {
    const r = this.rt('scene', w, h); this.use('NIGHT'); this.set({ uT: t, uAspect: w / h, uLit: lit, uLook: look }); this.draw(r);
    if (!this.camTex) this.camTex = this.src.tex; Object.assign(this.src, { tex: r.t, w, h, p3: true, linear: true, toP3: null, raw: true, gain: 1, yup: false, rot: 0 });   // painted top row first, like an uploaded picture
  }
  // the same scene, but seen through a phone camera: what the viewfinder gets when there is no camera
  practice(t, w, h, lit = 1, look = [0, 0]) {
    const r = this.rt('scene', w, h), q = this.rt('phone', w, h, { byte: true }); this.use('NIGHT'); this.set({ uT: t, uAspect: w / h, uLit: lit, uLook: look }); this.draw(r);
    this.use('PHONE'); this.set({ uTex: r.t, uGain: 1 }); this.draw(q);
    if (!this.camTex) this.camTex = this.src.tex; Object.assign(this.src, { tex: q.t, w, h, p3: true, linear: false, toP3: null, raw: false, gain: 1, yup: false, rot: 0 }); return q;
  }
  useCamera() { if (this.camTex) this.src.tex = this.camTex; }
  // a small copy of the current source in scene light, so many looks can be tried on it cheaply
  proxy(size, key = 'proxy') {
    const s = this.src, q = (s.rot || 0) & 1, sw = q ? s.h : s.w, sh = q ? s.w : s.h, k = Math.min(1, size / Math.min(sw, sh)), w = Math.max(8, Math.round(sw * k)), h = Math.max(8, Math.round(sh * k));
    const g = Engine.map({ sw: s.w, sh: s.h, aspect: w / h, yup: s.yup, rot: s.rot || 0 }), r = this.rt(key, w, h);
    this.use('SCAN'); this.set({ uSrc: s.tex, uMap: g.m, ...this.space(!s.raw), uSrcSize: [s.w, s.h], uAspect: w / h, uDistort: 0, uCA: 0, uHi: s.raw ? 0 : .8, uK: s.raw ? 1 : 1.1, uLinear: s.linear ? 1 : 0, uGain: s.gain || 1, uZoom: 1, uWeave: [0, 0], uNoCurve: s.raw ? 1 : 0, uRegion: [0, 0, w, h], uFoot: g.pxW / w }); this.draw(r);
    return { tex: r.t, w, h, p3: true, linear: true, toP3: null, raw: true, gain: 1, yup: true, rot: 0 };
  }
  with(src, fn) { const old = this.src; this.src = src; try { return fn(); } finally { this.src = old; } }
  // one frame at a time: true while the GPU is still busy with the last one, so work never piles up
  get behind() { const q = this.fence; if (!q) return false; const gl = this.gl, s = gl.clientWaitSync(q.f, 0, 0); if (s === gl.TIMEOUT_EXPIRED && performance.now() - q.t < 900) return true; gl.deleteSync(q.f); this.fence = null; return false; }
  sent() { const gl = this.gl; if (this.fence) gl.deleteSync(this.fence.f); this.fence = { f: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), t: performance.now() }; gl.flush(); }
  // reads a small target back without making the GPU wait
  later(r, cb) {
    const gl = this.gl, n = r.w * r.h * 4, b = gl.createBuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, r.fb); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b); gl.bufferData(gl.PIXEL_PACK_BUFFER, n, gl.STREAM_READ);
    gl.readPixels(0, 0, r.w, r.h, gl.RGBA, gl.UNSIGNED_BYTE, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); (this.wait ||= []).push({ b, f, n, cb, w: r.w, h: r.h, t: performance.now() });
  }
  poll() {
    if (!this.wait?.length) return; const gl = this.gl; this.wait = this.wait.filter(q => { const s = gl.clientWaitSync(q.f, 0, 0); if (s === gl.TIMEOUT_EXPIRED && performance.now() - q.t < 600) return true;
      const d = new Uint8Array(q.n); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, q.b); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, d); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.deleteBuffer(q.b); gl.deleteSync(q.f); q.cb(d, q.w, q.h); return false; });
  }
  // unprocessed view of the source, for "hold to compare"
  original(G, w, h, o = {}) {
    const s = this.src, aspect = w / h, g = Engine.map({ sw: s.w, sh: s.h, aspect, yup: s.yup, ...G, rot: (G.rot || 0) + (s.rot || 0) });
    const q = o.region || [0, 0, w, h], a = this.rt((o.key || 'v') + 'A', q[2], q[3]);
    this.use('SCAN'); this.set({ uSrc: s.tex, uMap: g.m, ...this.space(false), uSrcSize: [s.w, s.h], uAspect: aspect, uDistort: 0, uCA: 0, uHi: 0, uK: 1, uLinear: s.linear ? 1 : 0, uGain: s.raw ? (s.gain || 1) * 1.15 : 1, uZoom: 1, uWeave: [0, 0], uNoCurve: 1, uRegion: [q[0] / w, q[1] / h, w, h], uFoot: g.pxW / w }); this.draw(a);
    this.use('RAWVIEW'); this.set({ uTex: a.t, uP3out: (o.p3 ?? this.p3) ? 1 : 0 }); this.draw(o.target || null, o.vp || [0, 0, q[2], q[3]]);
  }
  blit(tex, vp, o = {}) { this.use('BLIT'); this.set({ uTex: tex, uSrcRect: o.rect || [0, 0, 1, 1], uSize: [vp[2], vp[3]], uRound: o.round || 0, uDim: o.dim ?? 1, uBg: o.bg || [0, 0, 0] }); this.draw(null, vp); }
  read(x, y, w, h, into) { const gl = this.gl, b = into || new Uint8Array(w * h * 4); gl.readPixels(x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b); return b; }
  clear(c) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.canvas.width, this.canvas.height); gl.clearColor(c[0], c[1], c[2], 1); gl.clear(gl.COLOR_BUFFER_BIT); }
  destroy() { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }
}
const tintv = (v = 0, k) => [v * k * -1, v * k * .05, v * k * 1.1];
export function mulberry(a) { a |= 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export { mul3, colMajor };
