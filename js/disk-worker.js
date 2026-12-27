// Writes films straight into the phone's private files, so long takes need no memory. One thing at a time, in order.
const open = new Map(); let dir = null, line = Promise.resolve();
const home = async () => dir ||= await (await navigator.storage.getDirectory()).getDirectoryHandle('emulsion', { create: true });
const handle = async name => { const h = await (await home()).getFileHandle(name, { create: true }); return h.createSyncAccessHandle(); };
const put = (f, u, at) => { let o = 0; while (o < u.length) { const n = f.a.write(u.subarray(o), { at: at + o }); if (!n) throw Object.assign(new Error('the phone has no room left'), { name: 'QuotaExceededError' }); o += n; } f.end = Math.max(f.end, at + u.length); };
const acts = {
  async probe() { return acts.note({ name: 'probe', text: 'emulsion' }); },
  async note({ name, text }) { const a = await handle(name); try { await a.truncate(0); a.write(new TextEncoder().encode(text), { at: 0 }); await a.flush(); } finally { await a.close(); } return true; },
  async open({ name }) { const o = open.get(name); if (o) { await o.a.close(); open.delete(name); } const a = await handle(name); await a.truncate(0); open.set(name, { a, end: 0 }); return true; },
  async write({ name, blob, buf, at, safe }) { const f = open.get(name); if (!f) throw new Error('this file is not open'); put(f, new Uint8Array(buf || await blob.arrayBuffer()), at ?? f.end); if (safe) await f.a.flush(); return f.end; },
  async close({ name }) { const f = open.get(name); if (!f) return 0; open.delete(name); await f.a.flush(); const n = await f.a.getSize(); await f.a.close(); return n; },
  async del({ name }) { const f = open.get(name); if (f) { open.delete(name); await f.a.close(); } await (await home()).removeEntry(name).catch(() => {}); return true; },
};
self.onmessage = ({ data: m }) => { line = line.then(async () => { try { postMessage({ id: m.id, r: await acts[m.do](m) }); } catch (e) { postMessage({ id: m.id, e: String(e?.message || e), name: e?.name }); } }); };
