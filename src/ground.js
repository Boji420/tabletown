// Paints the slab: colour map, material mask, street-light map and the blueprint sheet under the model.
import * as THREE from 'three';
import { SIZE as SLAB, HALF as SLABH, DRIVE } from './data.js';
export const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

// split a polyline into the runs that lie on the slab
export function clipLine(pts, H = SLABH) {
  const out = []; let run = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    let [x0, z0] = pts[i], [x1, z1] = pts[i + 1], t0 = 0, t1 = 1; const dx = x1 - x0, dz = z1 - z0; let ok = true;
    for (const [p, q] of [[-dx, x0 + H], [dx, H - x0], [-dz, z0 + H], [dz, H - z0]]) {
      if (p === 0) { if (q < 0) ok = false; } else { const r = q / p; if (p < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r); }
    }
    if (!ok || t0 >= t1) { if (run.length > 1) out.push(run); run = []; continue; }
    const a = [x0 + dx * t0, z0 + dz * t0], b = [x0 + dx * t1, z0 + dz * t1];
    if (!run.length || t0 > 0) { if (run.length > 1) out.push(run); run = [a]; }
    run.push(b); if (t1 < 1) { out.push(run); run = []; }
  }
  if (run.length > 1) out.push(run); return out;
}
export const along = (pts, step, f, off = 0) => { let d = off; for (let i = 0; i + 1 < pts.length; i++) { const [a, b] = [pts[i], pts[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!L) continue; const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L; while (d < L) { f(a[0] + ux * d, a[1] + uz * d, ux, uz); d += step; } d -= L; } };
const canvas = n => { const c = document.createElement('canvas'); c.width = c.height = n; return c; };
const COL = { yard: '#8a8f6c', paved: '#99958c', grass: '#71853f', park: '#647c3b', wood: '#4c6032', farm: '#978f59', scrub: '#75803f', pitch: '#5b8c3f', court: '#a5634a', sand: '#d3c094', rock: '#8d8a83', parking: '#5a5a5b', plaza: '#b3a998', pool: '#3f93a8', water: '#28505c' };
const GREEN = /yard|grass|park|wood|farm|scrub|pitch/;

export function paintGround(map, small, sat, o = {}) {
  const SIZE = o.size || SLAB, HALF = SIZE / 2, lite = !!o.lite; const N = lite ? (small ? 3072 : 4096) : small ? 3072 : (navigator.deviceMemory || 8) >= 8 ? 6144 : 4096, NM = 2048, NL = 1536, R = rng(7);
  const col = canvas(N), msk = canvas(NM), lit = canvas(NL), c = col.getContext('2d'), m = msk.getContext('2d', { willReadFrequently: true }), l = lit.getContext('2d');
  for (const [g, n] of [[c, N], [m, NM], [l, NL]]) { g.setTransform(n / SIZE, 0, 0, n / SIZE, n / 2, n / 2); g.lineJoin = g.lineCap = 'round'; }
  const path = polys => { const p = new Path2D(); for (const q of polys) for (const r of [q.outer, ...q.holes]) { r.forEach((v, i) => i ? p.lineTo(v[0], v[1]) : p.moveTo(v[0], v[1])); p.closePath(); } return p; };
  const line = pts => { const p = new Path2D(); pts.forEach((v, i) => i ? p.lineTo(v[0], v[1]) : p.moveTo(v[0], v[1])); return p; };
  const fill = (g, p, s) => { g.fillStyle = s; g.fill(p, 'evenodd'); }, stroke = (g, p, w, s) => { g.lineWidth = w; g.strokeStyle = s; g.stroke(p); };
  const all = g => g.fillRect(-HALF - 1, -HALF - 1, SIZE + 2, SIZE + 2);
  const area = r => Math.abs(r.reduce((a, p, i) => { const q = r[(i + 1) % r.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);

  const built = map.buildings.reduce((a, b) => a + (b.part ? 0 : Math.min(area(b.outer), 300)), 0) / (SIZE * SIZE), urban = built > .22;
  c.fillStyle = urban ? COL.paved : built > .02 ? COL.yard : COL.grass; all(c); m.fillStyle = urban ? '#000' : '#00f'; all(m);

  // satellite colour decides what is green and what is paved, down to single gardens
  const veg = i => { const r = sat.d[i * 3], g = sat.d[i * 3 + 1], b = sat.d[i * 3 + 2]; return Math.min(1, Math.max(0, ((2 * g - r - b) / (r + g + b + 1) - .015) * 9 + Math.max(0, 70 - (r + g + b) / 3) * .006)); };
  if (sat) { // sharpen the 10 m pixels into believable edges: interpolate, add grain, then threshold
    const n = Math.min(1500, SIZE * 10), sn = sat.n, vv = new Float32Array(sn * sn), lv = new Float32Array(sn * sn); for (let i = 0; i < sn * sn; i++) { vv[i] = veg(i); lv[i] = Math.min(1.2, Math.max(.7, (sat.d[i * 3] + sat.d[i * 3 + 1] + sat.d[i * 3 + 2]) / 3 / 95)); }
    const gr = Array.from({ length: 2 }, (_, k) => { const m = [SIZE / 2, SIZE * 2][k] | 0, a = new Float32Array((m + 1) ** 2).map(() => R()); return (x, y) => { x *= m; y *= m; const i = x | 0, j = y | 0, u = x - i, v = y - j, w = m + 1; return (a[j * w + i] * (1 - u) + a[j * w + i + 1] * u) * (1 - v) + (a[(j + 1) * w + i] * (1 - u) + a[(j + 1) * w + i + 1] * u) * v; }; });
    const bi = (a, x, y) => { x = Math.min(sn - 1.001, Math.max(0, x * sn - .5)); y = Math.min(sn - 1.001, Math.max(0, y * sn - .5)); const i = x | 0, j = y | 0, u = x - i, v = y - j; return (a[j * sn + i] * (1 - u) + a[j * sn + i + 1] * u) * (1 - v) + (a[(j + 1) * sn + i] * (1 - u) + a[(j + 1) * sn + i + 1] * u) * v; };
    const cv = canvas(n), x = cv.getContext('2d'), im = x.createImageData(n, n), mv = canvas(n), y = mv.getContext('2d'), mm = y.createImageData(n, n), mix = (a, b, t) => a + (b - a) * t;
    for (let i = 0; i < n * n; i++) { const X = (i % n + .5) / n, Y = ((i / n | 0) + .5) / n, L = bi(lv, X, Y), q = gr[0](X, Y) * .5 + gr[1](X, Y) * .5, e = bi(vv, X, Y) + (q - .5) * .75, v = Math.min(1, Math.max(0, (e - .3) / .1)), d = .8 + .4 * q, o = i * 4; im.data[o] = mix(138 * L, 100 * d, v); im.data[o + 1] = mix(132 * L, 114 * d, v); im.data[o + 2] = mix(121 * L, 62 * d, v); im.data[o + 3] = 255; mm.data[o + 2] = v > .5 ? 255 : 0; mm.data[o + 3] = 255; }
    x.putImageData(im, 0, 0); y.putImageData(mm, 0, 0); c.imageSmoothingQuality = 'high'; c.drawImage(cv, -HALF, -HALF, SIZE, SIZE); m.drawImage(mv, -HALF, -HALF, SIZE, SIZE); }
  // open sea: flood from the right-hand side of the coastline
  if (map.coast.length) {
    const n = 512, s = n / SIZE, g = new Uint8Array(n * n), q = [], put = (x, z, v) => { const i = Math.floor((x + HALF) * s), j = Math.floor((z + HALF) * s); if (i >= 0 && j >= 0 && i < n && j < n && !g[j * n + i]) { g[j * n + i] = v; if (v < 3) q.push(j * n + i); } };
    for (const w of map.coast) for (const r of clipLine(w, HALF)) along(r, .4 / s, (x, z) => put(x, z, 3));
    for (const w of map.coast) for (const r of clipLine(w, HALF)) along(r, 1 / s, (x, z, ux, uz) => { for (const d of [2, 3]) { put(x - uz * d / s, z + ux * d / s, 1); put(x + uz * d / s, z - ux * d / s, 2); } });
    for (let k = 0; k < q.length; k++) { const p = q[k], v = g[p], i = p % n, j = p / n | 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = i + a, y = j + b; if (x >= 0 && y >= 0 && x < n && y < n && !g[y * n + x]) { g[y * n + x] = v; q.push(y * n + x); } } }
    for (const [ctx, r, gg, b] of [[c, 40, 80, 92], [m, 255, 0, 0]]) { const t = canvas(n), tc = t.getContext('2d'), im = tc.createImageData(n, n); for (let i = 0; i < n * n; i++) if (g[i] === 1 || g[i] === 3) im.data.set([r, gg, b, 255], i * 4); tc.putImageData(im, 0, 0); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(t, -HALF, -HALF, SIZE, SIZE); }
  }
  const areas = map.areas.map(a => ({ ...a, s: a.polys.reduce((t, p) => t + area(p.outer), 0) })).sort((a, b) => b.s - a.s), wet = a => a.cls === 'water' || a.cls === 'pool';
  for (const a of [...areas.filter(a => !wet(a)), ...areas.filter(wet)]) {
    if ((a.cls === 'yard' || a.cls === 'paved') && (urban || sat)) continue; const soft = sat && /grass|park|wood|scrub|farm/.test(a.cls); if (soft) c.globalAlpha = .62;
    const p = path(a.polys); fill(c, p, COL[a.cls]); c.globalAlpha = 1; fill(m, p, wet(a) ? '#f00' : GREEN.test(a.cls) ? '#00f' : '#000');
    if (wet(a)) { stroke(c, p, .06, '#b7b0a2'); }
    if (a.cls === 'pitch') { c.save(); c.clip(p, 'evenodd'); const o = longest(a.polys[0].outer); c.translate(o.x, o.z); c.rotate(o.a); c.fillStyle = 'rgba(255,255,255,.07)'; for (let i = -20; i < 20; i += 2) c.fillRect(i * .6, -20, .6, 40); c.restore(); stroke(c, p, .05, 'rgba(255,255,255,.8)'); }
    if (a.cls === 'farm') { c.save(); c.clip(p, 'evenodd'); const o = longest(a.polys[0].outer); c.translate(o.x, o.z); c.rotate(o.a); c.fillStyle = 'rgba(70,62,25,.22)'; for (let i = -100; i < 100; i++) c.fillRect(-90, i * .35, 180, .13); c.restore(); }
  }
  for (const s of map.streams) { const p = line(s.pts); stroke(c, p, s.w + .1, '#8d8a72'); stroke(c, p, s.w, COL.water); stroke(m, p, s.w, '#f00'); }
  // soft mottling so nothing reads as a flat fill
  for (let i = 0; i < (lite ? 3000 : 6500); i++) { const x = (R() - .5) * SIZE, z = (R() - .5) * SIZE, r = .3 + R() * 2.2, g = c.createRadialGradient(x, z, 0, x, z, r), k = R() > .5 ? '255,250,225' : '30,32,15'; g.addColorStop(0, `rgba(${k},.055)`); g.addColorStop(1, `rgba(${k},0)`); c.fillStyle = g; c.fillRect(x - r, z - r, 2 * r, 2 * r); }

  // roads
  const roads = map.roads.filter(r => r.w > 0), big = roads.filter(r => DRIVE.test(r.cls)), serv = roads.filter(r => /service|track|construction/.test(r.cls)), foot = roads.filter(r => !big.includes(r) && !serv.includes(r));
  const P = new Map(roads.map(r => [r, line(r.pts)]));
  for (const r of foot) { stroke(c, P.get(r), r.w, r.cls === 'cycleway' ? '#a06a58' : r.cls === 'pedestrian' ? '#b8ae9d' : '#b3a68d'); stroke(m, P.get(r), r.w, '#000'); }
  for (const r of serv) { stroke(c, P.get(r), r.w + .06, '#8f8b82'); stroke(c, P.get(r), r.w, r.cls === 'track' ? '#8d7f5f' : '#626160'); stroke(m, P.get(r), r.w, '#0f0'); }
  for (const r of big) { stroke(c, P.get(r), r.w + .5, '#aaa59b'); stroke(m, P.get(r), r.w + .5, '#000'); }
  for (const r of big) { stroke(c, P.get(r), r.w + .07, '#807c75'); }
  for (const r of big) { stroke(c, P.get(r), r.w, '#474849'); stroke(m, P.get(r), r.w, '#0f0'); }
  for (const r of big) if (r.w > .62) { c.setLineDash([.3, .45]); c.lineCap = 'butt'; stroke(c, P.get(r), .022, 'rgba(255,255,255,.75)'); if (r.w > 1.2) { c.setLineDash([]); for (const s of [-1, 1]) stroke(c, line(offset(r.pts, s * (r.w / 2 - .06))), .018, 'rgba(255,255,255,.55)'); } c.setLineDash([]); c.lineCap = 'round'; }
  for (const q of lite ? [] : map.crossings || []) { let b = null; for (const r of big) for (let i = 0; i + 1 < r.pts.length; i++) { const [p, e] = [r.pts[i], r.pts[i + 1]], dx = e[0] - p[0], dz = e[1] - p[1], L2 = dx * dx + dz * dz || 1, t = Math.min(1, Math.max(0, ((q[0] - p[0]) * dx + (q[1] - p[1]) * dz) / L2)), d = Math.hypot(p[0] + dx * t - q[0], p[1] + dz * t - q[1]); if (d < .5 && (!b || d < b.d)) b = { d, w: r.w, a: Math.atan2(dz, dx) }; }
    if (b) { c.save(); c.translate(q[0], q[1]); c.rotate(b.a); c.fillStyle = 'rgba(240,238,230,.92)'; for (let y = -b.w / 2 + .05; y < b.w / 2 - .05; y += .1) c.fillRect(-.17, y, .34, .05); c.restore(); } }
  for (const r of map.rails) { const p = line(r.pts); if (!r.tram) { stroke(c, p, .42, '#7b7166'); stroke(m, p, .42, '#000'); c.setLineDash([.03, .04]); c.lineCap = 'butt'; stroke(c, p, .26, '#54463a'); c.setLineDash([]); c.lineCap = 'round'; } for (const s of [-1, 1]) stroke(c, line(offset(r.pts, s * .075)), .018, '#b9b6b0'); }

  // contact shade around buildings
  const bp = path(map.buildings.filter(b => !b.minH)); c.save(); c.shadowColor = 'rgba(20,18,15,.75)'; c.shadowBlur = N / SIZE * .55; fill(c, bp, '#5b564e'); c.restore(); fill(m, bp, '#000');

  // street names live on their own sheet, so they can vanish when the model turns real
  const ink = canvas(lite ? 4 : small ? 2048 : 4096), C0 = c; if (!lite) { const c = ink.getContext('2d'); c.setTransform(ink.width / SIZE, 0, 0, ink.width / SIZE, ink.width / 2, ink.width / 2);
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = 'rgba(255,255,255,.82)'; const used = {};
  for (const r of map.roads) if (r.name && (r.cls === 'label' || r.w >= .35)) {
    let best = null; for (const run of clipLine(r.pts, HALF - .6)) for (let i = 0; i + 1 < run.length; i++) { const [a, b] = [run[i], run[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!best || L > best.L) best = { a, b, L }; }
    if (!best) continue; const fs = Math.min(.5, Math.max(.3, (r.w || .7) * .58)), x = (best.a[0] + best.b[0]) / 2, z = (best.a[1] + best.b[1]) / 2;
    c.save(); c.translate(x, z); let an = Math.atan2(best.b[1] - best.a[1], best.b[0] - best.a[0]); if (an > Math.PI / 2 || an <= -Math.PI / 2) an += Math.PI; c.rotate(an); c.scale(.01, .01); c.font = `600 ${fs * 100}px "Familjen Grotesk", sans-serif`; const w = c.measureText(r.name).width / 100;
    if (w < best.L * 1.12 && !(used[r.name] || []).some(p => Math.hypot(p[0] - x, p[1] - z) < 18)) { (used[r.name] ??= []).push([x, z]); c.fillText(r.name, 0, 0); } c.restore();
  } }

  // pools of lamp light
  const lamps = []; l.fillStyle = '#000'; all(l); l.globalCompositeOperation = 'lighter';
  const lampAt = (x, z, s) => { if (Math.abs(x) > HALF || Math.abs(z) > HALF) return; const r = 1.5 * s, g = l.createRadialGradient(x, z, 0, x, z, r); g.addColorStop(0, `rgba(255,255,255,${.42 * s})`); g.addColorStop(.4, `rgba(255,255,255,${.13 * s})`); g.addColorStop(1, 'rgba(255,255,255,0)'); l.fillStyle = g; l.fillRect(x - r, z - r, 2 * r, 2 * r); };
  const near = {}; for (const r of [...big, ...foot.filter(r => r.cls === 'pedestrian')]) { let s = 1; along(r.pts, 2.6, (x, z, ux, uz) => { s = -s; const o = r.w / 2 + .12, X = x - uz * o * s, Z = z + ux * o * s, k = Math.round(X / 1.6) + ',' + Math.round(Z / 1.6); if (near[k] || Math.abs(X) > HALF - .1 || Math.abs(Z) > HALF - .1) return; near[k] = 1; lamps.push([X, Z, uz * s, -ux * s, r.w]); lampAt(X + uz * s * .25, Z - ux * s * .25, 1); }, .8); }
  l.globalCompositeOperation = 'source-over';

  const mask = m.getImageData(0, 0, NM, NM).data, tex = (cv, srgb) => { const t = new THREE.CanvasTexture(cv); t.flipY = false; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  const maskAt = (x, z) => { const i = ((x + HALF) / SIZE * NM) | 0, j = ((z + HALF) / SIZE * NM) | 0; if (i < 0 || j < 0 || i >= NM || j >= NM) return 'x'; const o = (j * NM + i) * 4; return mask[o] > 100 ? 'w' : mask[o + 1] > 100 ? 'r' : mask[o + 2] > 100 ? 'g' : 'p'; };
  const satAt = sat && ((x, z) => { const i = Math.floor((x / SIZE + .5) * sat.n), j = Math.floor((z / SIZE + .5) * sat.n); if (i < 0 || j < 0 || i >= sat.n || j >= sat.n) return null; const o = (j * sat.n + i) * 3; return [sat.d[o], sat.d[o + 1], sat.d[o + 2]]; });
  return { satAt, ink: tex(ink), col: tex(col, true), msk: tex(msk), lit: tex(lit), maskAt, lamps, urban, built };
}
function longest(r) { let b = { L: 0, a: 0 }; for (let i = 0; i + 1 < r.length; i++) { const L = Math.hypot(r[i + 1][0] - r[i][0], r[i + 1][1] - r[i][1]); if (L > b.L) b = { L, a: Math.atan2(r[i + 1][1] - r[i][1], r[i + 1][0] - r[i][0]), x: r[i][0], z: r[i][1] }; } return b; }
export function offset(pts, d) { return pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [p[0] - (b[1] - a[1]) / L * d, p[1] + (b[0] - a[0]) / L * d]; }); }

export function paintBlueprint(map, title, sub, coords) {
  const W = 2048, cv = document.createElement('canvas'); cv.width = W; cv.height = 1536; const c = cv.getContext('2d');
  c.fillStyle = '#e9e1cd'; c.fillRect(0, 0, W, 1536); const R = rng(3); for (let i = 0; i < 900; i++) { c.fillStyle = `rgba(${R() > .5 ? '255,255,250' : '120,95,50'},.03)`; c.beginPath(); c.arc(R() * W, R() * 1536, R() * 90, 0, 7); c.fill(); }
  c.strokeStyle = 'rgba(40,60,95,.75)'; c.lineWidth = 3; c.strokeRect(40, 40, W - 80, 1456); c.lineWidth = 1; c.strokeRect(54, 54, W - 108, 1428);
  c.save(); c.beginPath(); c.rect(54, 54, W - 108, 1428); c.clip(); c.translate(W / 2, 768); c.scale(29 * 70 / SLAB, 29 * 70 / SLAB); c.lineWidth = .07;
  c.strokeStyle = 'rgba(40,60,95,.55)'; for (const b of map.buildings) { c.beginPath(); b.outer.forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p)); c.stroke(); }
  c.strokeStyle = 'rgba(40,60,95,.4)'; for (const r of map.roads) if (r.w) for (const s of [-1, 1]) { c.beginPath(); offset(r.pts, s * r.w / 2).forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p)); c.stroke(); } c.restore();
  c.fillStyle = '#e9e1cd'; c.fillRect(W - 700, 1310, 646, 172); c.strokeRect(W - 700, 1310, 646, 172); c.fillStyle = '#28405f'; c.font = '44px Marcellus, serif'; c.fillText(title.slice(0, 26), W - 672, 1372); c.font = '24px "Familjen Grotesk", sans-serif'; c.fillText(sub.slice(0, 46), W - 672, 1412); c.fillText(`Scale 1:1000    ${coords}`, W - 672, 1450);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
