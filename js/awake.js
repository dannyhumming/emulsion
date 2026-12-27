// Keeps the screen from locking itself while something is framed, filmed or developed.
const why = new Set(); let lock = null, busy = false;
async function see() {
  if (busy || !navigator.wakeLock) return; busy = true; let ok = true;
  try { if (why.size && !lock && !document.hidden) { const l = lock = await navigator.wakeLock.request('screen'); l.addEventListener('release', () => { if (lock === l) lock = null; }); } else if (!why.size && lock) { const l = lock; lock = null; await l.release(); } } catch (e) { lock = null; ok = false; }
  busy = false; if (ok && !document.hidden && !!why.size !== !!lock) see();
}
document.addEventListener('visibilitychange', see);
export const Awake = { hold(w) { why.add(w); see(); }, free(w) { why.delete(w); see(); }, get on() { return !!lock; } };
