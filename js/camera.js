// The iPhone camera as a web page can reach it, set up to take the least processed picture it will give.
export class Camera extends EventTarget {
  constructor() {
    super(); this.video = document.createElement('video'); Object.assign(this.video, { muted: true, playsInline: true, autoplay: true }); this.video.setAttribute('playsinline', ''); this.video.setAttribute('muted', '');
    this.video.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none;z-index:-1'; document.body.append(this.video);
    this.facing = 'environment'; this.zoom = 1; this.torchOn = false; this.devices = []; this.deviceId = null; this.busy = null;
  }
  get live() { return !!this.track && this.track.readyState === 'live'; }
  static get possible() { return !!navigator.mediaDevices?.getUserMedia; }
  constraints(mode, res) {
    const v = this.deviceId ? { deviceId: { exact: this.deviceId } } : { facingMode: { ideal: this.facing } };
    if (mode === 'film') { const [w, h] = res === '1080' ? [1920, 1080] : [3840, 2160]; Object.assign(v, { width: { ideal: w }, height: { ideal: h }, frameRate: { ideal: this.fps || 24 } }); }
    else Object.assign(v, { width: { ideal: 4032 }, height: { ideal: 3024 }, frameRate: { ideal: 24 } });     // the whole sensor, not a 16:9 slice; 24 a second lets in more light than 30
    return v;
  }
  async start({ mode = 'photo', res = '4k', audio = false } = {}) {
    if (!Camera.possible) throw Object.assign(new Error('no camera here'), { name: 'NotFoundError' });
    try { if (navigator.audioSession) navigator.audioSession.type = audio ? 'play-and-record' : 'ambient'; } catch (e) { /* older system */ }
    this.mode = mode; const video = this.constraints(mode, res), sound = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
    let s;
    if (this.stream && this.live && !audio && this.lastDev === (this.deviceId || this.facing)) { try { await this.track.applyConstraints(video); s = this.stream; } catch (e) { s = null; } }
    if (!s) {
      this.stop(); this.noMic = false;
      try { s = await navigator.mediaDevices.getUserMedia({ video, audio: audio ? sound : false }); }
      catch (e) {
        if (audio && /NotAllowed|NotFound|NotReadable/.test(e.name)) { s = await navigator.mediaDevices.getUserMedia({ video, audio: false }); this.noMic = true; }
        else if (/Overconstrained/.test(e.name) && this.deviceId) { this.deviceId = null; s = await navigator.mediaDevices.getUserMedia({ video: this.constraints(mode, res), audio: false }); }
        else throw e;
      }
    }
    if (!audio) for (const t of s.getAudioTracks()) { t.stop(); s.removeTrack(t); }      // no microphone while taking pictures
    this.stream = s; this.track = s.getVideoTracks()[0]; this.audio = s.getAudioTracks()[0] || null; if (this.audio) this.noMic = false; this.lastDev = this.deviceId || this.facing;
    this.track.onended = () => this.dispatchEvent(new Event('ended')); this.track.onmute = () => this.dispatchEvent(new Event('mute')); this.track.onunmute = () => this.dispatchEvent(new Event('unmute'));
    if (this.video.srcObject !== s) this.video.srcObject = s;
    try { await this.video.play(); } catch (e) { /* plays once visible */ }
    await new Promise(r => { if (this.video.videoWidth) return r(); const f = () => { r(); }; this.video.addEventListener('loadedmetadata', f, { once: true }); setTimeout(f, 2500); });
    try { this.caps = this.track.getCapabilities?.() || {}; } catch (e) { this.caps = {}; }
    try { const d = (await navigator.mediaDevices.enumerateDevices()).filter(x => x.kind === 'videoinput'); if (d.length) this.devices = d; } catch (e) { /* keep */ }
    this.torchOn = false; const zc = this.caps.zoom; if (zc && zc.max > 1.01) { const z = Math.min(zc.max, Math.max(zc.min || 1, this.zoom)); if (Math.abs(z - 1) > .01) await this.setZoom(z); } 
    return this.info();
  }
  // back from another app: the phone un-mutes the camera by itself, but a paused player stays paused
  async wake() { try { await this.video.play(); } catch (e) { /* the finder opens it anew if nothing comes */ } }
  info() { const s = this.track?.getSettings?.() || {}; return { w: this.video.videoWidth || s.width, h: this.video.videoHeight || s.height, fps: s.frameRate, label: this.track?.label || '', facing: s.facingMode || this.facing, zoom: s.zoom }; }
  stop() { try { this.stream?.getTracks().forEach(t => { t.onended = null; t.stop(); }); } catch (e) { /* gone */ } this.stream = this.track = this.audio = null; }
  // lenses: a single virtual camera with zoom when the phone offers it, otherwise the separate back cameras
  lenses() {
    if (this.facing === 'user') return [{ label: '1', zoom: 1 }];
    const z = this.caps?.zoom, back = this.devices.filter(d => !/front|frontal|vorder|user|selfie|truedepth/i.test(d.label));
    const find = re => back.find(d => re.test(d.label)); const uw = find(/ultra/i), tele = find(/tele/i);
    if (z && z.min < .9 && z.max >= 2) return [.5, 1, 2, 3].filter(v => v >= z.min - .01 && v <= z.max).map(v => ({ label: v === .5 ? '.5' : String(v), zoom: v }));
    const out = []; if (uw) out.push({ label: '.5', device: uw.deviceId, zoom: 1 }); const wide = back.find(d => !/ultra|tele|triple|dreifach|dual|doppel|desk/i.test(d.label)) || back[0]; out.push({ label: '1', device: wide?.deviceId, zoom: 1 }, { label: '2', device: wide?.deviceId, zoom: 2 }); if (tele) out.push({ label: '3', device: tele.deviceId, zoom: 1 });
    return out;
  }
  // returns the part of the zoom the camera could not do, for the engine to crop
  async setZoom(z) {
    this.zoom = z; const c = this.caps?.zoom; if (!c || !this.live) return this.digital = z;
    const v = Math.min(c.max, Math.max(c.min || 1, z)); try { await this.track.applyConstraints({ advanced: [{ zoom: v }] }); const got = this.track.getSettings?.().zoom; this.digital = got ? Math.max(1, z / got) : (v === z ? 1 : z / v); } catch (e) { this.digital = Math.max(1, z); }
    return this.digital;
  }
  get hasTorch() { return !!this.caps?.torch; }
  async torch(on) { if (!this.hasTorch) return false; try { await this.track.applyConstraints({ advanced: [{ torch: !!on }] }); this.torchOn = !!on; } catch (e) { this.torchOn = false; } return this.torchOn; }
  async lockWhite(on) { const m = this.caps?.whiteBalanceMode; if (!m || !m.includes?.(on ? 'manual' : 'continuous')) return false; try { await this.track.applyConstraints({ advanced: [{ whiteBalanceMode: on ? 'manual' : 'continuous' }] }); return true; } catch (e) { return false; } }
  // Apple's own still pipeline: more pixels when the phone allows it, but noise-reduced and sharpened
  async fullStill() {
    if (!('ImageCapture' in window) || !this.live) return null; const ic = new ImageCapture(this.track); let best = null;
    for (const s of [{ imageWidth: 8064, imageHeight: 6048 }, {}]) { try { best = await ic.takePhoto(s); if (best?.size) return best; } catch (e) { this.lastErr = e; } }
    return best;
  }
}
