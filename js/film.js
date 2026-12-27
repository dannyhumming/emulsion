// Moving pictures: records the clean camera stream, then develops it frame by frame when it is saved.
import { Engine } from './engine.js';
import { shape, geoOf } from './photo.js';
import { Store } from './store.js';
const TYPES = ['video/mp4;codecs=hvc1.1.6.L153.B0,mp4a.40.2', 'video/mp4;codecs=hvc1,mp4a.40.2', 'video/mp4;codecs=avc1.640033,mp4a.40.2', 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'];
let mute = []; Store.quiet = async () => { mute = await Store.get('mute', []); };      // encoders that promised to work and then stayed silent
export const recTypes = () => { const l = window.MediaRecorder ? TYPES.filter(t => MediaRecorder.isTypeSupported(t)) : [], ok = l.filter(t => !mute.includes(t)); return ok.length ? ok : l; };
export const recType = () => recTypes()[0] || null;
// Every second of film goes into the phone's private files at once, so a crash loses a moment, not the take.
export class Recorder {
  constructor(stream, px, id) { this.stream = stream; this.px = px; this.id = id + '~rec'; this.n = 0; this.line = Promise.resolve(); this.limit = px > 5e6 ? 120 : 300; this.types = recTypes(); if (!window.MediaRecorder) throw new Error('no recorder here'); this.make(0); }
  make(i) {
    const type = this.types[i], hevc = /hvc1/.test(type || ''), big = this.px > 5e6; this.i = i; this.bits = big ? (hevc ? 42e6 : 62e6) : this.px > 1.5e6 ? (hevc ? 18e6 : 26e6) : 12e6;
    const m = this.rec = new MediaRecorder(this.stream, { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: this.bits, audioBitsPerSecond: 256000 }); this.type = (m.mimeType || type || 'video/mp4').split(';')[0];
    m.ondataavailable = e => { if (m !== this.rec || !e.data?.size) return; this.n++; this.line = this.line.then(() => this.failed ? null : this.sink.add(e.data)).catch(x => { this.failed = x; }); };
    this.done = new Promise((ok, no) => { m.onstop = () => ok(); m.onerror = e => { if (m === this.rec) this.failed = e.error || new Error('recording failed'); no(e.error || new Error('recording failed')); }; }); this.done.catch(() => {});
  }
  // if an encoder stays silent for six seconds, the next kind takes over, now and from then on
  // and filming starts at once: what comes before the file is open waits in line
  start() { if (!this.open) { this.open = Store.sink(this.id, this.type).then(s => { this.sink = s; }); this.line = this.open.catch(x => { this.failed = x; }); } this.t0 = performance.now(); this.rec.start(1000); const m = this.rec; setTimeout(() => { if (m !== this.rec || m.state !== 'recording' || this.n || !this.types[this.i + 1]) return; const old = this.rec, k = /hvc1/.test(this.types[this.i]) ? Math.max(this.i + 1, this.types.findIndex(t => !/hvc1/.test(t))) : this.i + 1; mute.push(...this.types.slice(this.i, k)); Store.set('mute', mute); try { this.make(k); old.stop(); this.start(); } catch (e) { this.failed = e; } }, 6000); }
  get secs() { return (performance.now() - this.t0) / 1000; }
  async stop() { if (this.rec.state !== 'inactive') this.rec.stop(); await Promise.race([this.done, new Promise(r => setTimeout(r, 20000))]).catch(() => {}); await this.line; if (!this.sink) throw this.failed; this.sink.type = this.type; await this.sink.close(); return Store.blob(this.id); }
}
let MB; const lib = async () => MB ||= await import('../vendor/mediabunny.js');
const into = (m, sink) => new m.StreamTarget(new WritableStream({ write: ({ data, position }) => sink.write(data, position) }), { chunked: true, chunkSize: 4 << 20 });

// A browser records film in loose fragments. This puts the same packets, untouched, into an ordinary MP4 that Photos and every player understand.
async function tidy(raw, id) {
  const m = await lib(), inp = new m.Input({ source: new m.BlobSource(raw), formats: m.ALL_FORMATS }), s = await Store.sink(id, 'video/mp4');
  try {
    const out = new m.Output({ format: new m.Mp4OutputFormat({ fastStart: false }), target: into(m, s) }), c = await m.Conversion.init({ input: inp, output: out, showWarnings: false }); if (!c.isValid) throw new Error('nothing to copy'); await c.execute(); await s.close(); return await inp.computeDuration();
  } catch (e) { await s.close().catch(() => {}); await Store.delBlob(id).catch(() => {}); throw e; } finally { inp.dispose?.(); }
}
// the last step of every take, also of one that was cut off: put in order if possible, otherwise kept as it came
export async function finish(it, raw, secs, plain) {
  const from = it.id + '~rec'; try { if (plain) throw new Error('kept as recorded'); const d = await tidy(raw, it.id), b = await Store.blob(it.id); if (!b || b.size < raw.size * .8) throw new Error('the film came out short'); it.dur = d > .1 ? d : secs; } catch (e) { it.odd = String(e?.message || e); it.dur = secs; await Store.move(from, it.id); if (!secs) it.dur = (await probe(await Store.blob(it.id)).catch(() => null))?.dur || 0; }
  const b = await Store.blob(it.id); Object.assign(it, { size: b.size, type: b.type, in: 0, out: 0 }); return b;
}
// the sound of an optical track: narrower, gently driven, with a breath of hiss
export async function filmSound(buf, amt) {
  if (amt < .01) return buf; const n = buf.length, sr = buf.sampleRate, ctx = new OfflineAudioContext(buf.numberOfChannels, n, sr), s = ctx.createBufferSource(); s.buffer = buf;
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 45 + 75 * amt; const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.min(sr * .45, 15500 - 8000 * amt); lp.Q.value = .5; const pk = ctx.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 2300; pk.Q.value = .8; pk.gain.value = 2.6 * amt;
  const sh = ctx.createWaveShaper(), cv = new Float32Array(1025), k = 1 + 2.4 * amt; for (let i = 0; i < 1025; i++) { const x = i / 512 - 1; cv[i] = Math.tanh(x * k) / Math.tanh(k); } sh.curve = cv; sh.oversample = '2x';
  const co = ctx.createDynamicsCompressor(); co.threshold.value = -20 - 6 * amt; co.ratio.value = 2 + 1.5 * amt; co.attack.value = .012; co.release.value = .22; const d = ctx.createDelay(.05), dl = ctx.createOscillator(), dg = ctx.createGain(); d.delayTime.value = .012; dl.frequency.value = .9; dg.gain.value = .00022 * amt; dl.connect(dg).connect(d.delayTime); dl.start();   // slow wow of the transport
  s.connect(hp).connect(pk).connect(sh).connect(co).connect(lp).connect(d).connect(ctx.destination);
  const nb = ctx.createBuffer(1, Math.min(n, sr * 7), sr), a = nb.getChannelData(0); let b0 = 0, b1 = 0; for (let i = 0; i < a.length; i++) { const w = Math.random() * 2 - 1; b0 = .985 * b0 + w * .11; b1 = .72 * b1 + w * .28; a[i] = b0 * .35 + b1 * .5; if (Math.random() < .000012 * amt) a[i] += (Math.random() - .5) * 3; }
  const ns = ctx.createBufferSource(); ns.buffer = nb; ns.loop = true; const ng = ctx.createGain(); ng.gain.value = .0042 * amt; ns.connect(ng).connect(ctx.destination); ns.start(); s.start(); return ctx.startRendering();
}
export async function probe(blob) { const m = await lib(), inp = new m.Input({ source: new m.BlobSource(blob), formats: m.ALL_FORMATS }); try { const v = await inp.getPrimaryVideoTrack(), st = await v.computePacketStats?.(60).catch(() => null); return { w: v.displayWidth, h: v.displayHeight, dur: await inp.computeDuration(), fps: st?.averagePacketRate || 24, can: await v.canDecode() }; } finally { inp.dispose?.(); } }

export async function bakeFilm(film, item, look, blob, { height = 1080, progress, signal, depthOf, stamp } = {}) {
  const m = await lib(); if (!('VideoEncoder' in window)) throw new Error('no-encoder');
  const inp = new m.Input({ source: new m.BlobSource(blob), formats: m.ALL_FORMATS }), vt = await inp.getPrimaryVideoTrack(), at = await inp.getPrimaryAudioTrack().catch(() => null), dur = await inp.computeDuration();
  const a = shape(look, item.geo), sw = vt.displayWidth, sh = vt.displayHeight, G = geoOf(item), geo = Engine.map({ sw, sh, aspect: a, ...G }), k = Math.min(1.35, height / Math.min(geo.pxW, geo.pxH)); let w = Math.round(geo.pxW * k / 2) * 2, h = Math.round(geo.pxH * k / 2) * 2;
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const eng = new Engine(cv, film, { p3: false, preserve: true });
  if (stamp) eng.setStamp(stamp); const sink = await Store.warm() ? await Store.sink('~out', 'video/mp4') : null, target = sink ? into(m, sink) : new m.BufferTarget(), out = new m.Output({ format: new m.Mp4OutputFormat({ fastStart: sink ? false : 'in-memory' }), target }); const px = w * h, br = Math.round(Math.min(90e6, Math.max(12e6, px * 24 * .55 * (1 + .5 * Math.min(2, look.grain)))));
  const codec = await m.getFirstEncodableVideoCodec(['hevc', 'avc', 'vp9'], { width: w, height: h, bitrate: br }).catch(() => null) || 'avc'; const vs = new m.VideoSampleSource({ codec, bitrate: br, keyFrameInterval: 2, latencyMode: 'quality' }); out.addVideoTrack(vs, { frameRate: 24 });
  let as = null, pcm = null, pass = null; const t0 = item.in || 0, t1 = Math.min(item.out || dur, dur), N = Math.max(1, Math.round((t1 - t0) * 24));
  if (at) {
    const enc = await m.canEncodeAudio?.('aac', { numberOfChannels: at.numberOfChannels, sampleRate: at.sampleRate, bitrate: 192000 }).catch(() => false);
    if (enc && await at.canDecode().catch(() => false)) try {
      const parts = []; for await (const { buffer, timestamp } of new m.AudioBufferSink(at).buffers(t0, t1)) parts.push([buffer, timestamp]);
      if (parts.length) { const sr = parts[0][0].sampleRate, ch = parts[0][0].numberOfChannels, L = Math.round((t1 - t0) * sr), b = new AudioBuffer({ length: L, numberOfChannels: ch, sampleRate: sr }); for (const [p, ts] of parts) for (let c = 0; c < ch; c++) { let o = Math.round((ts - t0) * sr), d = p.getChannelData(c); if (o < 0) { d = d.subarray(-o); o = 0; } if (o < L) b.getChannelData(c).set(d.subarray(0, L - o), o); } pcm = await filmSound(b, look.sound); }
    } catch (e) { pcm = null; }                       // sound that cannot be opened is copied as it is
    if (pcm) { as = new m.AudioBufferSource({ codec: 'aac', bitrate: 192000 }); out.addAudioTrack(as); } else if (at.codec) { pass = new m.EncodedAudioPacketSource(at.codec); out.addAudioTrack(pass); }
  }
  const tags = { title: item.title || 'Emulsion', date: new Date(item.t), comment: 'Developed in Emulsion' }; try { out.setMetadataTags(tags); } catch (e) { /* optional */ }
  await out.start(); if (as) { await as.add(pcm); as.close(); } if (pass) { const sink = new m.EncodedPacketSink(at), dc = await at.getDecoderConfig(); let p = await sink.getPacket(t0) || await sink.getFirstPacket(), first = true; while (p && p.timestamp < t1) { await pass.add(p.clone({ timestamp: Math.max(0, p.timestamp - t0) }), first ? { decoderConfig: dc } : undefined); first = false; p = await sink.getNextPacket(p); } pass.close(); }
  try {
    const it = new m.VideoSampleSink(vt).samples(Math.max(0, t0 - .05), t1 + .05)[Symbol.asyncIterator](); let cur = null, nxt = (await it.next()).value; const fast = (item.fps || 24) > 40, put = s => { const f = s.toVideoFrame(); eng.upload(f, f.displayWidth, f.displayHeight, { p3: false }); f.close(); };
    for (let i = 0; i < N; i++) {
      if (signal?.aborted) throw new Error('cancelled'); const t = t0 + i / 24; let changed = false, mid = null;
      while (nxt && (!cur || nxt.timestamp <= t + 1 / 96)) { if (cur && cur !== mid) { if (fast && !mid && changed) mid = cur; else cur.close(); } cur = nxt; changed = true; nxt = (await it.next()).value; }
      if (mid) { put(mid); eng.hold(G, w, h, 'v', look); mid.close(); } if (cur && (changed || i === 0)) put(cur); let fo = item.geo.focus; if (depthOf) fo = await depthOf(eng, i);
      eng.render(look, G, w, h, { seed: item.seed, frame: i, video: true, p3: false, quality: 1, max: 1920, blend: mid ? .5 : i ? (look.shutter || 0) * .34 : 0, held: !!mid, depth: !!depthOf, focus: fo, spot: item.geo.spot }); eng.gl.flush();
      const s = new m.VideoSample(cv, { timestamp: i / 24, duration: 1 / 24 }); await vs.add(s); s.close(); progress?.((i + 1) / N); if (i % 6 === 0) await new Promise(r => setTimeout(r));
    }
    cur?.close(); nxt?.close(); await it.return?.(); vs.close(); await out.finalize(); if (sink) await sink.close(); return { blob: sink ? await Store.blob('~out') : new Blob([target.buffer], { type: 'video/mp4' }), w, h, codec };
  } catch (e) { try { await out.cancel(); } catch (x) { /* closing */ } if (sink) { await sink.close().catch(() => {}); await Store.delBlob('~out').catch(() => {}); } throw e; } finally { inp.dispose?.(); eng.destroy(); }
}
