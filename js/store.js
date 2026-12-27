// What the app keeps on this phone: untouched originals, the settings beside them, the profiles.
// Records and pictures live in the browser's cache storage, films in private files, because both take files of any size
// without copying them through memory. The database is only used where there is no cache, plain memory where there is nothing.
const SPACES = ['items', 'thumbs', 'files', 'kv'], BIG = 24 << 20, PAGE = 4 << 20;
const wait = (p, ms, what) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(what + ' did not answer')), ms))]);
const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error || new Error('the database failed')); });

class CacheBox {
  kind = 'cache'; c = {};
  static async open() { if (!window.caches) throw new Error('no cache here'); const b = new CacheBox(); await Promise.all(SPACES.map(async s => { b.c[s] = await caches.open('emulsion-' + s); })); const v = 'v' + Math.random(); await b.put('kv', '~probe', v); if (await b.get('kv', '~probe') !== v) throw new Error('the cache does not remember'); return b; }
  at(s, k) { return `${location.origin}/~kept/${s}/${encodeURIComponent(k)}`; }
  async put(s, k, v) { const f = v instanceof Blob; await this.c[s].put(this.at(s, k), new Response(f ? v : JSON.stringify(v), { headers: { 'content-type': f ? v.type || 'application/octet-stream' : 'application/json', 'x-kept': f ? 'file' : 'json' } })); }
  read(r) { return r.headers.get('x-kept') === 'json' ? r.json() : r.blob(); }
  async get(s, k) { const r = await this.c[s].match(this.at(s, k)); return r ? this.read(r) : undefined; }
  async del(s, k) { await this.c[s].delete(this.at(s, k)); }
  async all(s) { return Promise.all((await this.c[s].matchAll()).map(r => this.read(r))); }
}
class BaseBox {
  kind = 'database';
  static async open() { const b = new BaseBox(), o = indexedDB.open('emulsion-2', 1); o.onupgradeneeded = () => SPACES.forEach(s => o.result.createObjectStore(s)); b.db = await req(o); b.db.onversionchange = () => b.db.close(); return b; }
  async put(s, k, v) { const x = v instanceof Blob ? { __file: await v.arrayBuffer(), type: v.type } : v, t = this.db.transaction(s, 'readwrite'); t.objectStore(s).put(x, k); return new Promise((ok, no) => { t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error || new Error('the database failed')); }); }
  read(v) { return v?.__file ? new Blob([v.__file], { type: v.type }) : v; }
  async get(s, k) { return this.read(await req(this.db.transaction(s).objectStore(s).get(k))); }
  async del(s, k) { const t = this.db.transaction(s, 'readwrite'); t.objectStore(s).delete(k); return new Promise((ok, no) => { t.oncomplete = () => ok(); t.onerror = () => no(t.error); }); }
  async all(s) { return (await req(this.db.transaction(s).objectStore(s).getAll())).map(this.read); }
}
class MemoBox {
  kind = 'memory'; m = Object.fromEntries(SPACES.map(s => [s, new Map()]));
  async put(s, k, v) { this.m[s].set(k, v instanceof Blob ? v : JSON.parse(JSON.stringify(v))); } async get(s, k) { return this.m[s].get(k); } async del(s, k) { this.m[s].delete(k); } async all(s) { return [...this.m[s].values()]; }
}

// private files, written by a helper off the main thread
const Disk = {
  n: 0, jobs: new Map(), err: '',
  ready() { return this.p ||= (async () => { try { if (!navigator.storage?.getDirectory) throw new Error('no private files here'); this.w = new Worker(new URL('./disk-worker.js', import.meta.url), { type: 'module' }); this.w.onmessage = ({ data: m }) => { const j = this.jobs.get(m.id); this.jobs.delete(m.id); if (!j) return; if (m.e) j.no(Object.assign(new Error(m.e), { name: m.name || 'Error' })); else j.ok(m.r); }; this.w.onerror = e => { for (const j of this.jobs.values()) j.no(new Error(e.message || 'the file helper stopped')); this.jobs.clear(); }; await wait(this.do('probe'), 5000, 'the file helper'); const f = await this.file('probe', 'text/plain'); if (await f.text() !== 'emulsion') throw new Error('private files do not remember'); return true; } catch (e) { this.err = String(e?.message || e); this.w?.terminate(); this.w = null; return false; } })(); },
  do(what, o = {}, move) { const id = ++this.n; return new Promise((ok, no) => { this.jobs.set(id, { ok, no }); this.w.postMessage({ id, do: what, ...o }, move || []); }); },
  async file(name, type) { const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('emulsion'), f = await (await d.getFileHandle(name)).getFile(); return f.slice(0, f.size, type); },
};
const nameOf = id => id.replace(/[^\w-]/g, '_');

// a film while it is being shot or put in order: add to the end, or write anywhere
class DiskSink {
  constructor(id, type) { this.id = id; this.type = type; this.name = nameOf(id); }
  async open() { await Disk.do('open', { name: this.name }); await Store.box.put('files', this.id, { disk: this.name, type: this.type }); return this; }
  add(blob) { return Disk.do('write', { name: this.name, blob, safe: 1 }); }
  write(u, at) { const c = u.slice(); return Disk.do('write', { name: this.name, buf: c.buffer, at }, [c.buffer]); }
  async close() { const n = await Disk.do('close', { name: this.name }); await Store.box.put('files', this.id, { disk: this.name, type: this.type, size: n }); }
}
class PartSink {
  constructor(id, type) { this.id = id; this.type = type; this.n = 0; this.end = 0; this.pages = new Map(); this.kept = new Set(); }
  async open() { return this; }
  note() { return Store.box.put('files', this.id, { parts: this.n, type: this.type, size: this.end }); }
  async add(blob) { await Store.box.put('files', `${this.id}#${this.n}`, blob); this.n++; this.end += blob.size; await this.note(); }
  async page(i) { let u = this.pages.get(i); if (!u) { u = new Uint8Array(PAGE); if (this.kept.has(i)) u.set(new Uint8Array(await (await Store.box.get('files', `${this.id}#${i}`)).arrayBuffer())); this.pages.set(i, u); } return u; }
  async drop(i, n = PAGE) { await Store.box.put('files', `${this.id}#${i}`, new Blob([this.pages.get(i).subarray(0, n)])); this.kept.add(i); this.pages.delete(i); }
  async write(u, at) { this.paged = true; for (let o = 0; o < u.length;) { const p = at + o, i = Math.floor(p / PAGE), q = p - i * PAGE, n = Math.min(u.length - o, PAGE - q); (await this.page(i)).set(u.subarray(o, o + n), q); o += n; } this.end = Math.max(this.end, at + u.length); const last = Math.floor(this.end / PAGE); for (const i of [...this.pages.keys()]) if (i < last) await this.drop(i); }
  async close() { if (this.paged) { this.n = Math.ceil(this.end / PAGE); for (const i of [...this.pages.keys()].sort((a, b) => a - b)) if (i < this.n) await this.drop(i, Math.min(PAGE, this.end - i * PAGE)); } await this.note(); }
}

const prints = new Map();      // which small print of each picture is already kept
export const Store = {
  box: null, persistent: false, safe: null, errors: [],
  async init() {
    for (const B of [CacheBox, BaseBox]) { try { this.box = await wait(B.open(), 5000, 'the storage'); break; } catch (e) { this.errors.push(String(e?.message || e)); } }
    this.box ||= new MemoBox(); this.persistent = this.box.kind !== 'memory'; if (this.persistent) navigator.storage?.persist?.().then(ok => { this.safe = ok; }, () => {});       // asks the phone never to clear this by itself
    return this.persistent;
  },
  get error() { return this.errors.join('; ') || undefined; },
  // records
  async items() { return (await this.box.all('items')).filter(i => i?.id).sort((x, y) => y.t - x.t); },
  async putItem(i) { const { thumb, ...rest } = i; await this.box.put('items', i.id, rest); if (thumb && prints.get(i.id) !== thumb) { await this.box.put('thumbs', i.id, thumb); prints.set(i.id, thumb); } },
  async thumb(i) { if (!i.thumb) { const b = await this.box.get('thumbs', i.id).catch(() => null); if (b && !i.thumb) { i.thumb = b; prints.set(i.id, b); } } return i.thumb || null; },
  // files of any size
  async putBlob(id, blob) {
    if (blob.size > BIG && this.box.kind !== 'memory') { const s = await this.sink(id, blob.type); try { for (let o = 0; o < blob.size; o += PAGE) await s.add(blob.slice(o, Math.min(blob.size, o + PAGE))); } catch (e) { await s.close().catch(() => {}); await this.delBlob(id).catch(() => {}); throw e; } return s.close(); }
    await this.box.put('files', id, blob);
  },
  async blob(id) {
    const v = await this.box.get('files', id); if (!v) return null; if (v instanceof Blob) return v; if (v.disk) { if (!await Disk.ready()) return null; try { return await Disk.file(v.disk, v.type); } catch (e) { return null; } }
    const l = await Promise.all(Array.from({ length: v.parts }, (_, i) => this.box.get('files', `${id}#${i}`))); return l.includes(undefined) ? null : new Blob(l, { type: v.type });
  },
  async delBlob(id) { const v = await this.box.get('files', id); if (!v) return; if (v.disk && await Disk.ready()) await Disk.do('del', { name: v.disk }).catch(() => {}); for (let i = 0; i < (v.parts || 0); i++) await this.box.del('files', `${id}#${i}`); await this.box.del('files', id); },
  async sink(id, type) { await this.delBlob(id); return new (await Disk.ready() ? DiskSink : PartSink)(id, type).open(); },
  // gives a kept file another name without touching its bytes
  async move(from, to) { const v = await this.box.get('files', from); if (!v) return; if (v.disk) { await this.box.put('files', to, v); await this.box.del('files', from); return; } const b = await this.blob(from); await this.putBlob(to, b); await this.delBlob(from); },
  async remove(id) { for (const k of [id, id + '~d', id + '~rec']) await this.delBlob(k); await this.box.del('thumbs', id); await this.box.del('items', id); prints.delete(id); },
  // small values
  get(k, d) { return this.box.get('kv', k).then(v => v === undefined ? d : v, () => d); }, set(k, v) { return this.box.put('kv', k, v ?? null).catch(() => {}); },
  async usage() { try { const e = await navigator.storage.estimate(); return { used: e.usage || 0, quota: e.quota || 0 }; } catch (e) { return { used: 0, quota: 0 }; } },
  warm() { return Disk.ready(); }, get films() { return Disk.w ? 'files' : Disk.err || 'not asked yet'; },
};
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
