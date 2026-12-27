// Emulsion's own copy of itself on this phone: it opens at once, works without a network and renews itself.
// The two lines between the marks are written by tools/stamp.py after every change. Never edit them by hand.
// stamp
const BUILD = '2.0-f181e24f', FILES = {"app.css":"031999cf20c8caad","film.json":"d1529caa9efce5e0","fonts/fraunces.woff2":"7e744849028e2219","fonts/instrument.woff2":"2ee17598a98d8a59","icons/icon-180.png":"f2f03e4b62ce5690","icons/icon-192.png":"af18d856899441b2","img/christmas-room.jpg":"921aecfe03b233e9","img/qr.svg":"40b57d4570186013","index.html":"297ae8d7c4c0f749","js/app.js":"3078be2bfb5346e5","js/awake.js":"2c945a28447f2226","js/camera.js":"1c56509537152b9a","js/core.js":"0be240ab70d103a2","js/dark.js":"d9cb5c41b5e97092","js/depth-worker.js":"a29a417d9e8db1ae","js/depth.js":"81ab730ab02964a8","js/disk-worker.js":"2e43c7815d93f91d","js/engine.js":"3e7c10bc4c14dec1","js/film.js":"3475ed45a885ff12","js/finder.js":"8fbda8f4a18de580","js/fresh.js":"aba7955e96264cde","js/intro.js":"6e8810b95bfc9f8e","js/jpeg.js":"a890163ae8000fc2","js/level.js":"ab7fc2298bd714cd","js/looks.js":"4da07fad341c9926","js/p3.js":"77c4edc94e0bef99","js/photo.js":"f1dd40973cfa357a","js/raw-worker.js":"89e2a6f3ccd21215","js/raw.js":"a23f53e85dab0771","js/roll.js":"b13bbb87cd7873b0","js/scene.js":"15df5ebdd4a5a7a8","js/settings.js":"878dbe4829af1d11","js/shaders.js":"53fe9e4442e80255","js/share.js":"5f73e05bcbffa4d9","js/sound.js":"cafd4e3b449daf88","js/stamp.js":"2a7cafc9f7c57d6d","js/store.js":"f22c4231d7f3810a","js/ui.js":"2c4255b8c133072d","js/version.js":"a6ce9f0888e5b36b","manifest.webmanifest":"8772e48809cc9087","vendor/mediabunny.js":"42d6f069c9a96836","vendor/ort/ort-wasm.js":"30ed0b5cd1182ede","vendor/ort/ort.js":"c21d9c326d453a4a"};
// end of stamp

// Only caches with this beginning belong to this file. The pictures live next door, in emulsion-items, emulsion-thumbs,
// emulsion-files and emulsion-kv. Those must never be touched here.
const KIND = 'emulsion-app-', BOX = KIND + BUILD, home = self.registration.scope, full = p => new URL(p === 'index.html' ? './' : p, home).href;
const sum = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].slice(0, 8).map(x => x.toString(16).padStart(2, '0')).join('');

// takes over every file that has not changed, fetches the others, and checks each one before it may stay
async function fill() {
  const box = await caches.open(BOX), old = await Promise.all((await caches.keys()).filter(k => k.startsWith(KIND) && k !== BOX).map(k => caches.open(k))), list = Object.entries(FILES);
  const one = async ([path, want]) => {
    const url = full(path), mine = r => r?.headers.get('x-sum') === want; if (mine(await box.match(url))) return;
    for (const o of old) { const r = await o.match(url); if (mine(r)) return box.put(url, r); }
    for (const [ask, cache] of [[url, 'default'], [url, 'reload'], [url + '?v=' + want, 'reload']]) { const r = await fetch(ask, { cache }); if (!r.ok) continue; const b = await r.arrayBuffer(); if (await sum(b) !== want) continue; return box.put(url, new Response(b, { headers: { 'content-type': r.headers.get('content-type') || 'application/octet-stream', 'x-sum': want } })); }
    throw new Error('not the expected file yet: ' + path);
  };
  await Promise.all(Array.from({ length: 6 }, async () => { while (list.length) await one(list.shift()); }));
}
self.addEventListener('install', e => e.waitUntil(fill()));
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith(KIND) && k !== BOX) await caches.delete(k); await self.clients.claim(); })()));
self.addEventListener('message', e => { if (e.data === 'go') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || !u.href.startsWith(home)) return; const path = u.href.slice(home.length).split(/[?#]/)[0] || 'index.html'; if (!(path in FILES)) return;
  e.respondWith((async () => await (await caches.open(BOX)).match(full(path)) || fetch(e.request))());
});
