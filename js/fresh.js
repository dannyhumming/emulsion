// Keeps the app new. sw.js fetches the next version quietly in the background and takes over as soon as it is complete.
// What is on the screen stays as it is until the next start, or until the app comes back after a long break.
const sw = navigator.serviceWorker, LONG = 36e5;
export const Fresh = {
  reg: null, ready: false, on: null, busy: () => false, err: '', seen: 0, left: 0, had: !!sw?.controller,
  restart() { location.reload(); },
  async start() {
    if (!sw || !/^https:|^http:\/\/(localhost|127\.0\.0\.1)/.test(location.href)) return;
    document.addEventListener('visibilitychange', () => { const now = Date.now(); if (document.hidden) { this.left = now; return; } if (this.ready && this.left && now - this.left > LONG && !this.busy()) this.restart(); else if (now - this.seen > 6e5) this.look(); });
    try {
      const reg = this.reg = await sw.register('sw.js', { updateViaCache: 'none' }); this.seen = Date.now(); reg.waiting?.postMessage('go');
      setTimeout(() => this.look(), 2500); setTimeout(() => reg.active?.postMessage('tidy'), 20000);
    } catch (e) { this.err = String(e?.message || e); }
  },
  async look() { this.seen = Date.now(); try { await this.reg?.update(); } catch (e) { /* no network: next time */ } },
};
// the first change on a new phone is only the app settling in, every later one is a newer version
sw?.addEventListener('controllerchange', () => { if (Fresh.had) { Fresh.ready = true; Fresh.on?.(); } Fresh.had = true; });
