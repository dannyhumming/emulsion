// The orange date the back of a 1990s compact burned into the negative. Red channel: lit segments, green: their glow.
const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
export function stampText(t) {
  const d = new Date(t), p = { year: '’' + String(d.getFullYear()).slice(2), month: String(d.getMonth() + 1).padStart(2, ' '), day: String(d.getDate()).padStart(2, ' ') };
  let order = ['day', 'month', 'year']; try { order = new Intl.DateTimeFormat(undefined).formatToParts(d).map(x => x.type).filter(x => p[x]); } catch (e) { /* default */ } return order.map(k => p[k]).join(' ');
}
export function drawStamp(t) {
  const txt = stampText(t), H = 96, cw = 50, gap = 15, sp = 34, pad = 26; let W = pad * 2; for (const c of txt) W += c === ' ' ? sp : c === '’' ? 26 : cw + gap;
  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; }, a = mk(), g = a.getContext('2d'); g.fillStyle = '#fff'; let x = pad; const y0 = 20, h = H - 40, w = cw - 8, s = 8.5, sk = -.10; g.setTransform(1, 0, sk, 1, -sk * H * .5, 0);
  const bar = (x1, y1, x2, y2) => { const vert = x1 === x2, r = s / 2; g.beginPath(); if (vert) { g.moveTo(x1, y1 + 1.5); g.lineTo(x1 + r, y1 + r + 1.5); g.lineTo(x1 + r, y2 - r - 1.5); g.lineTo(x1, y2 - 1.5); g.lineTo(x1 - r, y2 - r - 1.5); g.lineTo(x1 - r, y1 + r + 1.5); } else { g.moveTo(x1 + 1.5, y1); g.lineTo(x1 + r + 1.5, y1 - r); g.lineTo(x2 - r - 1.5, y1 - r); g.lineTo(x2 - 1.5, y1); g.lineTo(x2 - r - 1.5, y1 + r); g.lineTo(x1 + r + 1.5, y1 + r); } g.closePath(); g.fill(); };
  for (const c of txt) {
    if (c === ' ') { x += sp; continue; } if (c === '’') { bar(x + 8, y0 - 2, x + 8, y0 + 20); x += 26; continue; } const on = SEG[c] || '', m = y0 + h / 2, l = x + 4, r = x + 4 + w;
    if (on.includes('a')) bar(l, y0, r, y0); if (on.includes('g')) bar(l, m, r, m); if (on.includes('d')) bar(l, y0 + h, r, y0 + h); if (on.includes('f')) bar(l, y0, l, m); if (on.includes('b')) bar(r, y0, r, m); if (on.includes('e')) bar(l, m, l, y0 + h); if (on.includes('c')) bar(r, m, r, y0 + h); x += cw + gap;
  }
  // blur by hand: canvas filters are missing on some phones
  const small = document.createElement('canvas'); small.width = Math.ceil(W / 6); small.height = Math.ceil(H / 6); const sg = small.getContext('2d'); sg.imageSmoothingQuality = 'high'; sg.drawImage(a, 0, 0, small.width, small.height); const t2 = document.createElement('canvas'); t2.width = Math.ceil(small.width / 2); t2.height = Math.ceil(small.height / 2); const tg = t2.getContext('2d'); tg.drawImage(small, 0, 0, t2.width, t2.height);
  const o = mk(), og = o.getContext('2d'); og.fillStyle = '#000'; og.fillRect(0, 0, W, H); const im = og.getImageData(0, 0, W, H), A = g.getImageData(0, 0, W, H).data; const soft = mk(), so = soft.getContext('2d'); so.imageSmoothingQuality = 'high'; so.globalAlpha = .6; so.drawImage(small, 0, 0, W, H); so.globalAlpha = .7; so.drawImage(t2, 0, 0, W, H); const B = so.getImageData(0, 0, W, H).data;
  for (let i = 0; i < A.length; i += 4) { im.data[i] = A[i + 3]; im.data[i + 1] = B[i + 3]; im.data[i + 3] = 255; } og.putImageData(im, 0, 0); return o;
}
