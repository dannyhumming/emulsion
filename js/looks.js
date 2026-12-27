// Every adjustable setting, and the shooting profiles the app ships with.
export const PARAMS = [
  // id, label, group, min, max, default, step, unit formatter
  ['ev', 'Exposure', 'Light', -3, 3, 0, .05, 'ev'],
  ['light', 'Print light', 'Light', -.4, .4, 0, .01, 'pm'],
  ['contrast', 'Contrast', 'Light', .5, 1.4, .88, .01, 'x'],
  ['latitude', 'Highlight range', 'Light', 0, 1.15, 1, .01, 'pc'],
  ['fade', 'Milky blacks', 'Light', -.6, 1, 0, .01, 'pc'],
  ['warm', 'Warmth', 'Colour', -1, 1, 0, .01, 'pc'],
  ['tint', 'Tint', 'Colour', -1, 1, 0, .01, 'pc'],
  ['sat', 'Dye density', 'Colour', 0, 1.8, 1, .01, 'pc'],
  ['dir', 'Colour separation', 'Colour', 0, .45, .14, .005, 'sep'],
  ['xmas', 'Reds and greens', 'Colour', -.5, 1, 0, .01, 'pc'],
  ['lowarm', 'Shadow warmth', 'Colour', -1, 1, 0, .01, 'pc'],
  ['hiwarm', 'Highlight warmth', 'Colour', -1, 1, 0, .01, 'pc'],
  ['grain', 'Grain', 'Grain', 0, 2.5, 1, .01, 'pc'],
  ['grainsize', 'Grain size', 'Grain', .5, 2.4, 1, .01, 'x'],
  ['graincol', 'Grain colour', 'Grain', 0, 1, .7, .01, 'pc'],
  ['glow', 'Glow', 'Glow', 0, 1, .2, .01, 'pc'],
  ['glowsize', 'Glow spread', 'Glow', 0, 1, .4, .01, 'pc'],
  ['halation', 'Red halo', 'Glow', 0, 1, .2, .01, 'pc'],
  ['haze', 'Haze', 'Glow', 0, 1, 0, .01, 'pc'],
  ['star', 'Star filter', 'Glow', 0, 1, 0, .01, 'pc'],
  ['starrot', 'Star angle', 'Glow', 0, 1, .5, .01, 'deg'],
  ['blur', 'Background blur', 'Lens', 0, 1, 0, .01, 'stop'],
  ['focusr', 'Sharp area', 'Lens', .3, 2.5, 1, .01, 'x'],
  ['soft', 'Softness', 'Lens', 0, 2, .5, .01, 'pc'],
  ['edge', 'Soft edges', 'Lens', 0, 1, .2, .01, 'pc'],
  ['vignette', 'Vignette', 'Lens', 0, 1, .3, .01, 'pc'],
  ['fringe', 'Colour fringing', 'Lens', 0, 1, .1, .01, 'pc'],
  ['barrel', 'Wide-lens bend', 'Lens', 0, 1, 0, .01, 'pc'],
  ['weave', 'Gate weave', 'Projector', 0, 1, .35, .01, 'pc'],
  ['flicker', 'Flicker', 'Projector', 0, 1, .25, .01, 'pc'],
  ['dust', 'Dust and scratches', 'Projector', 0, 1, 0, .01, 'pc'],
  ['leak', 'Light leak', 'Projector', 0, 1, 0, .01, 'pc'],
  ['shutter', 'Motion blur', 'Projector', 0, 1, .5, .01, 'sh'],
  ['sound', 'Film sound', 'Projector', 0, 1, .35, .01, 'pc'],
  ['amount', 'Whole effect', 'Light', 0, 1, 1, .01, 'pc'],
];
export const BASE = Object.assign({ neg: '5298', print: '5386', gauge: 21, aspect: '3:2', stamp: 0, gate: 0, cateye: .5, tr: 0, tg: 0, tb: 0, starpts: 4, glowhot: .5, halosize: .4 }, Object.fromEntries(PARAMS.map(p => [p[0], p[5]])));

export const NEGS = [['5296', '500T', 'Home Alone, 1990'], ['5298', '500T', '34th Street, 1994'], ['5293', '200T', '34th Street, 1994'], ['5248', '100T', '1989, fine grain'], ['5245', '50D', '1989, daylight'], ['vv54', 'Eastman Color', '1954'], ['strip', 'Three-strip', 'Technicolor camera'], ['5222', 'Double-X', 'black and white']];
export const PRINTS = [['5384', 'Print 1982', 'soft blacks'], ['5386', 'Print 1993', 'balanced'], ['2383', 'Print 1998', 'deep, punchy'], ['ib', 'Dye transfer', 'Technicolor']];
export const GAUGES = [[12.5, 'Super 16'], [21, '35 mm'], [36, '35 mm stills'], [37.7, 'VistaVision'], [52.6, '65 mm']];
export const ASPECTS = ['1.85', '3:2', '4:3', '1:1', '2.39', '16:9'];
export const ratio = a => ({ '1.85': 1.85, '3:2': 1.5, '4:3': 4 / 3, '1:1': 1, '2.39': 2.39, '16:9': 16 / 9 }[a] || 1.5);

const L = (id, name, note, o) => ({ id, name, note, built: true, look: { ...BASE, ...o } });
export const PROFILES = [
  L('ha', 'Home Alone', 'The house at Christmas, 1990', { neg: '5296', print: '5384', aspect: '1.85', ev: 0.45, contrast: 0.92, warm: 0.14, dir: .18, sat: 1.05, xmas: 0.42, hiwarm: 0.18, lowarm: 0.05, grain: 1.0, glow: .22, glowsize: .38, halation: .26, haze: .05, soft: .62, edge: .30, vignette: .34, fade: 0.1, blur: .0 }),
  L('hanight', 'Blue Night', 'Moonlit snow, lit windows', { neg: '5296', print: '5384', aspect: '1.85', ev: 0.3, contrast: 0.92, warm: -.38, tint: -.04, dir: .19, sat: 1.06, xmas: 0.2, hiwarm: .55, lowarm: -.35, grain: 1.18, glow: .34, glowsize: .5, halation: .42, haze: .05, soft: .62, edge: .32, vignette: .46, fade: .06 }),
  L('m34', '34th Street', 'Golden, diffused, 1994', { neg: '5293', print: '5386', aspect: '1.85', ev: 0.5, contrast: 0.88, warm: 0.24, dir: .17, sat: 1, xmas: 0.24, hiwarm: 0.36, lowarm: 0.1, grain: .95, glow: .44, glowsize: .55, halation: .22, haze: .10, soft: .78, edge: .34, vignette: .36, fade: .12 }),
  L('parade', 'Parade Day', 'Crisp winter daylight', { neg: '5245', print: '5386', aspect: '1.85', ev: 0.34, contrast: 0.93, warm: 0.06, dir: .17, sat: 1.03, xmas: 0.28, hiwarm: .10, lowarm: -.06, grain: 1.1, glow: .14, glowsize: .35, halation: .12, soft: .52, vignette: .26, fade: .04 }),
  L('wc', 'White Christmas', 'Technicolor, VistaVision, 1954', { neg: 'vv54', print: 'ib', gauge: 37.7, aspect: '1.85', ev: 0.28, contrast: 0.88, warm: .10, dir: .17, sat: 1.06, xmas: 0.35, hiwarm: .12, lowarm: .06, grain: .85, glow: .16, glowsize: .42, halation: .06, soft: .75, edge: .22, vignette: .24, fade: -.05 }),
  L('strip3', 'Three-Strip', 'Technicolor at full power, 1939', { neg: 'strip', print: 'ib', aspect: '4:3', ev: 0.24, contrast: .92, warm: .14, dir: .23, sat: 1, xmas: 0.35, hiwarm: .16, grain: 1.0, glow: .22, glowsize: .5, halation: .04, soft: 1.0, edge: .28, vignette: .32, fade: -.08 }),
  L('closeup', 'Close-Up', 'Lens wide open, starry lights', { neg: '5298', print: '5386', aspect: '3:2', ev: 0.48, contrast: 0.89, warm: .18, dir: .17, sat: 1.03, xmas: 0.3, hiwarm: .30, lowarm: .06, grain: .95, glow: .30, glowsize: .5, halation: .24, haze: .04, star: .18, starpts: 6, starrot: .33, blur: 0.5, soft: .62, edge: .30, vignette: .34, fade: .08 }),
  L('photo93', 'One-Hour Photo', 'Compact camera with date stamp', { neg: '5293', print: '2383', gauge: 36, aspect: '3:2', ev: 0.45, contrast: 0.88, warm: .16, tint: .10, dir: .20, sat: 1.04, xmas: 0.1, hiwarm: .14, lowarm: -.10, grain: 1.35, grainsize: 1.25, glow: .08, halation: .16, soft: .8, edge: .5, vignette: .5, fade: .22, fringe: .3, stamp: 1 }),
  L('s16', 'Super 16', 'Small negative, big grain', { neg: '5298', print: '5386', gauge: 12.5, aspect: '1.85', ev: 0.36, contrast: 0.9, warm: .12, dir: .13, xmas: 0.12, grain: 1.0, glow: .2, halation: .3, soft: .55, edge: .4, vignette: .4, fade: .14, dust: .12 , sat: 1}),
  L('bw47', 'Black and White', 'Double-X, like the 1947 original', { neg: '5222', print: '5386', aspect: '4:3', ev: 0.3, contrast: 0.96, sat: 0, dir: 0, grain: 1.15, graincol: 0, glow: .3, glowsize: .5, halation: 0, soft: .7, vignette: .4, fade: .08, lowarm: .1 }),
  L('clean', 'Clean Negative', 'Film colour, nothing else', { neg: '5248', print: '5386', aspect: '3:2', ev: 0.34, contrast: 0.9, dir: .14, grain: .5, glow: 0, halation: 0, soft: .15, edge: 0, vignette: 0, fringe: 0, weave: 0, flicker: 0 }),
];
export const clone = o => JSON.parse(JSON.stringify(o));
// older saved looks may lack settings that were added later
export const complete = l => ({ ...BASE, ...(l || {}) });

// a look as one line of text, to send to a friend or to bring along: only what differs from the closest built-in look
const b64 = s => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), un64 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
export function lookCode(name, look) {
  const a = complete(look); let best = null; for (const p of PROFILES) { const d = {}; for (const k in a) if (k in BASE && a[k] !== p.look[k]) d[k] = typeof a[k] === 'number' ? +a[k].toFixed(4) : a[k]; if (!best || Object.keys(d).length < Object.keys(best[1]).length) best = [p.id, d]; } return 'emulsion:' + b64(JSON.stringify([name, ...best]));
}
// null when the text holds no look; every value is checked, because the text may come from anybody
export function readLook(text) {
  try {
    const m = /emulsion:([\w-]+)/.exec(text || ''), [name, id, d] = JSON.parse(un64(m[1])), p = PROFILES.find(x => x.id === id), look = { ...(p || PROFILES[0]).look }, pick = { neg: NEGS, print: PRINTS, gauge: GAUGES };
    for (const k in d) { const v = d[k], q = PARAMS.find(x => x[0] === k); if (q) { if (Number.isFinite(v)) look[k] = Math.min(q[4], Math.max(q[3], v)); } else if (pick[k]) { if (pick[k].some(x => x[0] === v)) look[k] = v; } else if (k === 'aspect') { if (ASPECTS.includes(v)) look[k] = v; } else if (['stamp', 'gate'].includes(k)) look[k] = v ? 1 : 0; else if (k === 'starpts') { if ([4, 6, 8].includes(v)) look[k] = v; } else if (['tr', 'tg', 'tb', 'glowhot', 'halosize', 'cateye'].includes(k) && Number.isFinite(v)) look[k] = Math.min(1, Math.max(-1, v)); }
    return { name: String(name || 'New look').slice(0, 28), look };
  } catch (e) { return null; }
}
