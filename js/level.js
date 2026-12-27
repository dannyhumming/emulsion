// Which way is up: a horizon line, and pictures that come out upright even when the phone's rotation lock is on.
// An iPhone shares its movement only after a question, once for every start of the app, and it only asks after a tap.
const TAPS = ['touchend', 'click'];
export const Level = {
  on: false, cw: 0, turn: 0, seen: false, cb: null, refused: null, answer: '',
  // resolves true once the phone really reports movement; without a tap behind it, it waits for the next one
  async start() {
    if (this.on) return true;
    if (typeof window.DeviceMotionEvent?.requestPermission === 'function') { try { this.answer = await DeviceMotionEvent.requestPermission(); } catch (e) { this.answer = String(e?.message || e); if (!/NotAllowed/.test(e?.name) && !/gesture/i.test(this.answer)) return false; this.arm(); return true; } if (this.answer !== 'granted') return false; }
    this.seen = false; addEventListener('devicemotion', this.f ||= e => this.read(e)); for (let i = 0; i < 12 && !this.seen; i++) await new Promise(r => setTimeout(r, 100)); this.on = this.seen; if (!this.on) removeEventListener('devicemotion', this.f); this.cb?.(); return this.on;
  },
  arm() { if (this.wait) return; const f = this.wait = async () => { this.disarm(); if (!await this.start() && !this.wait) this.refused?.(); }; for (const k of TAPS) addEventListener(k, f, true); },
  disarm() { if (this.wait) for (const k of TAPS) removeEventListener(k, this.wait, true); this.wait = null; },
  stop() { this.disarm(); removeEventListener('devicemotion', this.f); this.on = false; this.turn = 0; this.cb?.(); },
  read(e) {
    const a = e.accelerationIncludingGravity; if (!a || a.x === null) return; this.seen = true; const s = /iPhone|iPad|CriOS|Mac OS/.test(navigator.userAgent) ? -1 : 1, x = a.x * s, y = a.y * s; if (Math.hypot(x, y) < 3.5) return;                 // lying flat: keep the last answer
    const page = (screen.orientation?.angle ?? window.orientation ?? 0), raw = Math.atan2(-x, y) * 180 / Math.PI; let c = ((raw + page + 540) % 360) - 180; let d = c - (this.sm ?? c); d = ((d + 540) % 360) - 180; this.sm = (((this.sm ?? c) + d * .25 + 540) % 360) - 180; this.cw = this.sm;
    const q = Math.round(this.cw / 90), off = Math.abs(this.cw - q * 90); if (off < 32) { const t = ((q % 4) + 4) % 4; if (t !== this.turn) { this.turn = t; this.cb?.(); } } this.tilt = this.cw - q * 90;
  },
};
