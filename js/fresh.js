// Keeps the app new. The next version is fetched quietly in the background by sw.js and put on at the next start,
// or when the app comes back after a long break. Never while somebody is shooting.
const nap = ms => new Promise(r => setTimeout(r, ms)), sw = navigator.serviceWorker, LONG = 36e5;
const memo = { get: k => { try { return +sessionStorage.getItem(k) || 0; } catch (e) { return 9; } }, set: (k, v) => { try { sessionStorage.setItem(k, v); } catch (e) { /* no memory */ } } };
export const Fresh = {
  reg: null, ready: false, on: null, busy: () => false, err: '', seen: 0, left: 0,
  // before anything is shown: a version that already waits goes on now
  async first() { if (!sw?.controller) return; try { this.reg = await Promise.race([sw.getRegistration(), nap(800)]) || null; if (this.reg?.waiting) await this.swap(); } catch (e) { this.err = String(e?.message || e); } },
  // changes to the waiting version and starts again; three times at most, so a broken one can never trap the phone in a loop
  async swap() {
    const w = this.reg?.waiting, n = memo.get('swaps'); if (!w || n > 2) return false; memo.set('swaps', n + 1);
    const changed = new Promise(r => sw.addEventListener('controllerchange', () => r(true), { once: true })); w.postMessage('go'); if (!await Promise.race([changed, nap(3000)])) return false; location.reload(); await nap(8000); return true;
  },
  async start() {
    if (!sw || !/^https:|^http:\/\/(localhost|127\.0\.0\.1)/.test(location.href)) return; setTimeout(() => memo.set('swaps', 0), 45000);
    document.addEventListener('visibilitychange', () => { const now = Date.now(); if (document.hidden) { this.left = now; return; } if (this.ready && this.left && now - this.left > LONG && !this.busy()) this.swap(); else if (now - this.seen > 6e5) this.look(); });
    try {
      const reg = this.reg = await sw.register('sw.js', { updateViaCache: 'none' }); this.seen = Date.now();
      const watch = w => { if (!w) return; const f = () => { if (w.state === 'installed' && sw.controller) { this.ready = true; this.on?.(); } }; f(); w.addEventListener('statechange', f); }; watch(reg.waiting); watch(reg.installing); reg.addEventListener('updatefound', () => watch(reg.installing)); setTimeout(() => this.look(), 2500);
    } catch (e) { this.err = String(e?.message || e); }
  },
  async look() { this.seen = Date.now(); try { await this.reg?.update(); } catch (e) { /* no network: next time */ } },
};
