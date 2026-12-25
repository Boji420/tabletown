// Turns map data into the physical model: slab, buildings, trees, lamps, cars.
import * as THREE from 'three';
import { SIZE, HALF, HALF as HALF_, K, DESK, DRIVE, inside, sampler } from './data.js';
import { paintGround, clipLine, along, rng } from './ground.js';
import { U, patch, GROW, depthMat } from './shade.js';
import { geo, tex as TX, assetMat, treeMaterials, instances } from './assets.js';

const shoe = r => { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
const clean = r => { const o = []; for (const p of r) { const q = o.at(-1); if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > .008) o.push(p); } while (o.length > 1 && Math.hypot(o[0][0] - o.at(-1)[0], o[0][1] - o.at(-1)[1]) < .008) o.pop(); return o; };
function clipPoly(r, H) {
  for (const [ax, s] of [[0, 1], [0, -1], [1, 1], [1, -1]]) { const o = [], d = p => H - s * p[ax];
    for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length], da = d(a), db = d(b); if (da >= 0) o.push(a); if ((da >= 0) !== (db >= 0)) { const t = da / (da - db); const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; p[ax] = s * H; o.push(p); } } r = o; }
  return r;
}
// r must have positive winding; returns null when the inset collapses
function inset(r, d) {
  const n = r.length, o = [];
  for (let i = 0; i < n; i++) { const a = r[(i + n - 1) % n], b = r[i], c = r[(i + 1) % n]; let ux = b[0] - a[0], uz = b[1] - a[1], vx = c[0] - b[0], vz = c[1] - b[1]; const l = Math.hypot(ux, uz), k = Math.hypot(vx, vz); ux /= l; uz /= l; vx /= k; vz /= k;
    const nx = -uz - vz, nz = ux + vx, q = 1 + ux * vx + uz * vz; if (q < .15) return null; o.push([b[0] + nx * d / q, b[1] + nz * d / q]); }
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; if ((o[j][0] - o[i][0]) * (r[j][0] - r[i][0]) + (o[j][1] - o[i][1]) * (r[j][1] - r[i][1]) <= 0) return null; }
  return shoe(o) > 0 ? o : null;
}
function obb(r) { let b = null; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L < .1) continue; const ux = (q[0] - p[0]) / L, uz = (q[1] - p[1]) / L; let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
  for (const v of r) { const s = v[0] * ux + v[1] * uz, t = -v[0] * uz + v[1] * ux; a0 = Math.min(a0, s); a1 = Math.max(a1, s); b0 = Math.min(b0, t); b1 = Math.max(b1, t); } const A = (a1 - a0) * (b1 - b0); if (!b || A < b.A * .999) b = { A, ux, uz, a0, a1, b0, b1 }; }
  if (b && b.a1 - b.a0 < b.b1 - b.b0) b = { A: b.A, ux: -b.uz, uz: b.ux, a0: b.b0, a1: b.b1, b0: -b.a1, b1: -b.a0 }; return b; }

const WALLS = ['#d9cdb4', '#cfb992', '#e3ddcf', '#c9a98a', '#b9b2a5', '#d8c3a5', '#c7b9a4', '#e8e2d5', '#a9745a', '#bfa58c', '#d2c8bb'], BRICK = ['#9a5c45', '#8c4f3d', '#a96d52', '#b58a70', '#c9b8a2', '#8b7a6b', '#d6cbb9'], MODERN = ['#c9c7c1', '#a7a9aa', '#8f9498', '#d8d5cd', '#b3aba0'];
const TILE = ['#a5563b', '#94482f', '#b0634a', '#8a4a38', '#9e5a44'], SLATE = ['#5b5f66', '#4d5157', '#6a6b6e', '#58504b', '#6b5a4f'], FLAT = ['#8d8a84', '#a19d95', '#77767a', '#b5b0a6'];
const css = (s, d) => { try { if (s && CSS.supports('color', s)) { const c = new THREE.Color(s), h = c.getHSL({}); return c.setHSL(h.h, Math.min(h.s, .3), Math.min(.78, Math.max(.16, h.l))); } } catch { } return new THREE.Color(d); };

const run = g => { let r; do r = g.next(); while (!r.done); return r.value; };
export const buildBuildings = (...a) => run(buildingSteps(...a));
export function* buildingSteps(map, at, ctx, onHeight, opt = {}) { // yields now and then, so a big city never blocks the page
  const SLAB = HALF_, HALF = opt.half || SLAB, lite = !!opt.half, hole = opt.hole || 0;
  const props = [], prop = (n, x, y, z, a = 0, s = 1, c) => Math.abs(x) < HALF - .3 && Math.abs(z) < HALF - .3 && props.push({ n, x, y, z, a, s, c }), usa = ctx.lon < -50 && ctx.lat > 23;
  const pos = [], nor = [], colr = [], F = [], D = [], R0 = rng(99);
  let cur = {};
  const vert = (x, y, z, n, c, u, v, type, len, h) => { pos.push(x, y, z); nor.push(...n); colr.push(c.r, c.g, c.b); F.push(u, v, cur.seed, type); D.push(len, h, cur.base, cur.dist); };
  const tri = (a, b, c, col, type, up) => { const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; let n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; if (up && n[1] < 0) { [b, c] = [c, b]; n = n.map(v => -v); } const L = Math.hypot(...n) || 1; n = n.map(v => v / L); const hx = Math.hypot(n[0], n[2]) || 1;
    for (const p of [a, b, c]) vert(...p, n, col, (p[0] * n[2] - p[2] * n[0]) / hx * 10, p[1] * 10, type, 50, 50); };
  const quad = (a, b, c, d, col, type, up) => { tri(a, b, c, col, type, up); tri(a, c, d, col, type, up); };
  const cap = (outer, holes, y, col, type) => { const V = (r) => r.map(p => new THREE.Vector2(p[0], p[1])); let t; try { t = THREE.ShapeUtils.triangulateShape(V(outer), holes.map(V)); } catch { return; } const all = [outer, ...holes].flat(); for (const f of t) tri(...f.map(i => [all[i][0], y, all[i][1]]), col, type, true); };
  const wall = (r, y0, y1, col, type) => { for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < .004) continue; const n = [(b[1] - a[1]) / L, 0, -(b[0] - a[0]) / L];
    const shop = type >= 10 && cur.shop ? .25 : 0; const cut = type >= 10 && ((Math.abs(a[0]) > HALF - .012 && Math.abs(a[0] - b[0]) < .001) || (Math.abs(a[1]) > HALF - .012 && Math.abs(a[1] - b[1]) < .001)), T = cut ? 3 : type + shop, h = (y1 - y0) * 10, l = L * 10, v = [[a, y0, 0, 0], [a, y1, 0, h], [b, y1, l, h], [b, y0, l, 0]]; if (!lite && !cut && (type === 17 || type === 13 || type === 16 || type === 10 || type === 11) && l > 1.6) { const st = type - 10, cwT = st === 0 ? 2.8 : st === 1 ? 2.95 : st === 6 ? 2.9 : 3.2, nc = Math.max(1, Math.floor(l / cwT + .25)), cw = l / nc, nf = Math.max(1, Math.floor((h - .2) / 3 + .2)), chh = h / nf, sd = cur.seed; for (let cx = 0; cx < nc; cx++) for (let cy = 1; cy < nf; cy++) { if (roleOf(st, sd, cx, nc, cy) !== 1) continue; const hk = h21(cx * 1.3 + Math.floor(sd * 571) + 11, cy * 1.3 + Math.floor(sd * 571) + 11), u = (cx + .5) * cw / l, kind = st === 3 ? (hk < .4 || hk >= .75 ? 'balcony_rail' : 'balcony_open') : hk < .26 ? 'balcony_open' : hk < .5 ? 'balcony_rail' : 'balcony_glass'; prop(kind, a[0] + (b[0] - a[0]) * u, y0 + cy * chh * .1 + .008, a[1] + (b[1] - a[1]) * u, Math.atan2(n[0], n[2]), Math.min(1.04, cw / 3.1), hk > .78 ? ['#8b9a86', '#b9ab8d', '#a8b4bb'][hk * 100 % 3 | 0] : '#' + col.getHexString()); } } for (const k of [0, 1, 2, 0, 2, 3]) vert(v[k][0][0], v[k][1], v[k][0][1], n, col, v[k][2], v[k][3], T, l, h); } };
  const box = (x, z, y0, y1, w, d, a, col, type = 6) => { const c = Math.cos(a), s = Math.sin(a), r = [[-w, -d], [w, -d], [w, d], [-w, d]].map(([p, q]) => [x + p * c - q * s, z + p * s + q * c]); wall(r, y0, y1, col, type); cap(r, [], y1, col, 4); };

  // far more buildings than we can draw in a big city: the nearest and the largest win
  if (lite && map.buildings.length > opt.max) { const w = b => { const p = b.outer[0]; return Math.hypot(p[0], p[1]) - Math.min(60, Math.abs(shoe(b.outer)) * 5) - (b.h > 30 ? 60 : 0); }; map = { ...map, buildings: map.buildings.map(b => [w(b), b]).sort((p, q) => p[0] - q[0]).slice(0, opt.max * 1.3 | 0).map(p => p[1]) }; }
  const naves = map.buildings.filter(b => !b.part && /church|cathedral|chapel|basilica|mosque|temple/.test(b.kind)), parts = map.buildings.filter(b => b.part), bb = r => r.reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [1e9, 1e9, -1e9, -1e9]);
  const pc = parts.map(b => { const o = bb(b.outer); return [(o[0] + o[2]) / 2, (o[1] + o[3]) / 2]; }), pg = new Map(); for (const p of pc) { const k = Math.floor(p[0] / 3) * 4096 + Math.floor(p[1] / 3); pg.has(k) ? pg.get(k).push(p) : pg.set(k, [p]); }
  const partIn = (B, r) => { for (let i = Math.floor(B[0] / 3); i <= Math.floor(B[2] / 3); i++) for (let j = Math.floor(B[1] / 3); j <= Math.floor(B[3] / 3); j++) for (const p of pg.get(i * 4096 + j) || []) if (p[0] > B[0] && p[0] < B[2] && p[1] > B[1] && p[1] < B[3] && inside(p, r)) return true; return false; };
  const known = map.buildings.filter(b => b.h > 8 && b.kind === 'apartments').map(b => [b.outer[0][0], b.outer[0][1], b.h]), east = ctx.lon > 11.5 && ctx.lon < 42 && ctx.lat > 35 && ctx.lat < 60;
  // most maps lack heights: read the block type from its footprint, then lean on blocks nearby whose height is known
  const blockHeight = (x, z, m2, r, seed) => { const o = obb(r), a = Math.min(o.a1 - o.a0, o.b1 - o.b0) * 10, L = Math.max(o.a1 - o.a0, o.b1 - o.b0) * 10; let f = m2 < 170 ? 3 + seed * 1.5 : m2 < 300 ? 4.5 + seed * 2.5 : L / a < 1.7 && m2 < 620 ? 8 + seed * 5 : 5.5 + seed * 3; if (!east) f *= ctx.urban ? 1 : .7; let w = 1, s = f * 3; for (const k of known) { const d = Math.hypot(k[0] - x, k[1] - z); if (d < 14) { const q = 1.6 / (1 + d * d * .06); w += q; s += Math.min(k[2], m2 < 300 ? 21 : 45) * q; } } return s / w; };
  const shops = {}; for (const p of map.pois) if (p.kind) (shops[Math.round(p.p[0] / 2) + ',' + Math.round(p.p[1] / 2)] ??= []).push(p.p); const hasShop = (B, r) => { for (let i = Math.round(B[0] / 2) - 1; i <= Math.round(B[2] / 2) + 1; i++) for (let j = Math.round(B[1] / 2) - 1; j <= Math.round(B[3] / 2) + 1; j++) for (const p of shops[i + ',' + j] || []) if (inside(p, r) || r.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < .7)) return true; return false; };
  const size = r => Math.abs(shoe(r)) * 100, mid = (lo, hi, d) => { const v = map.buildings.filter(b => b.h > 3 && !b.part && b.kind !== 'apartments').filter(b => { const s = size(b.outer); return s >= lo && s < hi; }).map(b => b.h).sort((a, b) => a - b); return v.length > 14 ? v[v.length >> 1] : d; }, medS = mid(45, 230, ctx.urban && !east ? 10 : 6.6), medM = mid(230, 700, ctx.urban && !east ? 15 : 10.5), medL = mid(700, 1e9, 13);
  const lvls = map.buildings.map(b => b.h).filter(h => h > 4).sort((a, b) => a - b), med = lvls.length > 12 ? lvls[lvls.length >> 1] : ctx.urban ? 14 : 7.5;
  const europe = ctx.lon > -12 && ctx.lon < 42 && ctx.lat > 35, live = map.source === 'overture', done = []; let count = 0;
  for (const b of map.buildings) {
    let outer = clean(b.outer); if (outer.length < 3) continue; if (shoe(outer) < 0) outer.reverse();
    const B = bb(outer); if (B[2] < -HALF || B[0] > HALF || B[3] < -HALF || B[1] > HALF) continue; if (hole && B[0] > -hole && B[2] < hole && B[1] > -hole && B[3] < hole) continue; if (lite && (Math.abs(shoe(outer)) < .28 || count >= opt.max)) continue;
    if (!b.part && pc.length && partIn(B, outer)) { done.push({ ...b, B, outline: true, cx: (B[0] + B[2]) / 2, cz: (B[1] + B[3]) / 2 }); continue; }
    const sat = ctx.satAt?.((B[0] + B[2]) / 2, (B[1] + B[3]) / 2), red = sat ? sat[0] / (sat[2] + 1) : 0; const sliced = b.split || B[0] < -HALF || B[2] > HALF || B[1] < -HALF || B[3] > HALF;
    if (sliced) { outer = clean(clipPoly(outer, HALF)); if (outer.length < 3 || shoe(outer) < .03) continue; }
    const holes = b.holes.map(h => clean(sliced ? clipPoly(h, HALF) : h)).filter(h => h.length > 2 && Math.abs(shoe(h)) > .02).map(h => shoe(h) > 0 ? h.slice().reverse() : h);
    const area = shoe(outer), cx = (B[0] + B[2]) / 2, cz = (B[1] + B[3]) / 2, seed = Math.abs(Math.sin(b.outer[0][0] * 127.1 + b.outer[0][1] * 311.7) * 43758.5453) % 1, R = rng(seed * 1e9 | 0), pick = a => a[R() * a.length | 0], m2 = area * 100;
    const k = (b.part && naves.find(q => Math.abs(q.outer[0][0] - cx) < 16 && Math.abs(q.outer[0][1] - cz) < 16 && inside([cx, cz], q.outer))?.kind) || b.kind || 'yes', shed = /garage|shed|carport|hut|roof|kiosk|service|greenhouse/.test(k), houseK = /house|detached|semi|terrace|bungalow|farm|cabin|villa/.test(k), holy = /church|cathedral|chapel|mosque|temple|basilica/.test(k), work = /industrial|warehouse|retail|commercial|hangar|supermarket/.test(k);
    let h = b.h; const flats = k === 'apartments' || k === 'dormitory'; if (!(h > 1) && flats) h = blockHeight(cx, cz, m2, outer, seed); if (!(h > 1)) h = shed || m2 < 28 ? 2.8 : houseK || (k === 'residential' && m2 < 260) ? 6 + R() * 2.5 : /school|university|hospital|kindergarten|civic|college/.test(k) ? (m2 > 500 ? 12 : 8) + R() * 3 : holy ? 16 : work ? 7 + R() * 3 : m2 < 45 ? 3 : (m2 < 230 ? medS : m2 < 700 ? medM : medL) * (.8 + R() * .4);
    const gs = outer.map(p => at(p[0], p[1])), lo = Math.min(...gs), mean = gs.reduce((a, v) => a + v, 0) / gs.length, y0 = b.minH ? mean + b.minH * .1 : lo - .03, y1 = Math.max(mean + h * .1, y0 + .08);
    cur = { shop: live ? hasShop(B, outer) : seed * 31 % 1 > .5, seed, base: at(cx, cz), dist: lite ? 0 : Math.hypot(cx, cz) }; count++; if (lite && count % 220 === 0) yield;
    const small = h < 22 && m2 < 900, wcol = css(b.col, holy || (ctx.cc === 'fr' && ctx.urban && R() < .9) ? pick(['#cdbf9f', '#c3b494', '#b9ae98', '#d2c7ac', '#c8bda6']) : h > 45 ? pick(MODERN) : europe ? pick(WALLS) : R() < .55 ? pick(BRICK) : pick(WALLS)); if (!b.col) wcol.offsetHSL(0, 0, (R() - .5) * .05);
    const fra = ctx.cc === 'fr' && ctx.urban; let shape = b.shape; if (!shape && fra && !holy && !sliced && !holes.length && h > 11 && h < 34 && m2 > 60 && !b.part) shape = 'mansard'; if (!shape) shape = shed || work || sliced || holes.length || !small ? 'flat' : holy || houseK ? 'gabled' : flats && east && h > 13 ? 'flat' : sat && europe && m2 > 60 && m2 < 1100 && h < 17 && red > 1.32 ? 'hipped' : (europe ? h < 20 && m2 < (sat && red < 1.12 ? 130 : 600) : ctx.lat > 25 && h < 10 && m2 < 350) && R() < .85 ? 'gabled' : 'flat';
    if (sliced && shape !== 'flat') shape = 'flat';
    const q = R(); // facade tile: 10 stucco, 11 shutters, 12 brick, 13 balcony, 14 office band, 15 curtain wall, 17 panel block
    let type = (shed && m2 < 60) || (holy && b.part) || (b.part && h - b.minH < 2.5) ? 6 : h > 70 ? (q < .55 ? 15 : q < .85 ? 14 : 12) : h > 32 ? (q < .3 ? 14 : q < .5 ? 15 : q < .75 ? 13 : east ? 17 : 12) : work ? 14 : holy ? 10 : houseK || h < 10 ? (europe ? (q < (east ? .38 : .2) ? 16 : q < (east ? .84 : .5) ? 10 : q < (east ? .94 : .75) ? 11 : 12) : q < .55 ? 12 : 10) : europe ? (east && h > 13 && flats && q < .8 ? 17 : east ? (q < .34 ? 16 : q < .62 ? 10 : q < .7 ? 11 : q < .92 ? 13 : 12) : ctx.lat < 49.5 && q < .55 ? 11 : q < .8 ? 10 : q < .9 ? 13 : 12) : q < .4 ? 12 : q < .65 ? 13 : q < .85 ? 14 : 10;
    if (fra && type > 9 && type < 14 && !b.col && type !== 13) type = q < .62 ? 10 : 11; const BR = ['#9a5140', '#8a4738', '#a8644c', '#7d4a3c', '#b07a5e', '#c2a78a']; if (!b.col && type === 12 && !holy) wcol.set(pick(BR));
    const tiled = sat && europe ? red > 1.16 || (m2 < 90 && R() < .6) : europe && ctx.lat < 53 ? R() < .82 : R() > .75, RT = tiled ? 5 : 8; const o = obb(outer), roofc = css(b.roofCol, pick(tiled ? TILE : SLATE)), flatc = css(b.roofCol, pick(FLAT));
    let top = y1, built = false; if (sat && m2 > 90 && !b.roofCol) { const s = new THREE.Color().setRGB(...sat.map(v => Math.min(1, v * 1.35 / 255)), THREE.SRGBColorSpace), hs = s.getHSL({}); s.setHSL(hs.h, Math.min(hs.h < .09 && red > 1.3 ? .42 : hs.h > .53 && hs.h < .68 && hs.s > .35 ? .5 : .1, hs.s), Math.min(.44, hs.l * .72)); roofc.lerp(s, Math.min(.6, m2 / 700)); flatc.lerp(s, .45); }
    if (/dome|onion|pyramidal|cone|round/.test(shape) && o) {
      const rad = Math.min(o.a1 - o.a0, o.b1 - o.b0) / 2, rh = b.roofH ? b.roofH * .1 : /dome|onion/.test(shape) ? rad : Math.min(rad * .8, (y1 - y0) * .5), e = Math.max(y1 - rh, y0 + .02), gx = outer.reduce((a, p) => a + p[0], 0) / outer.length, gz = outer.reduce((a, p) => a + p[1], 0) / outer.length, n = /pyr|cone/.test(shape) ? 1 : 7;
      wall(outer, y0, e, wcol, type); let pr = outer, py = e; for (let i = 1; i <= n; i++) { const t = i / n * Math.PI / 2, s = n === 1 ? 0 : Math.cos(t), y = e + (y1 - e) * (n === 1 ? 1 : Math.sin(t)), nr = outer.map(p => [gx + (p[0] - gx) * s, gz + (p[1] - gz) * s]); for (let j = 0; j < outer.length; j++) { const q = (j + 1) % outer.length, A = [pr[j][0], py, pr[j][1]], C = [pr[q][0], py, pr[q][1]]; if (s < .01) tri(A, [gx, y, gz], C, roofc, 4, true); else quad(A, [nr[j][0], y, nr[j][1]], [nr[q][0], y, nr[q][1]], C, roofc, 4, true); } pr = nr; py = y; }
      built = true;
    } else if (shape !== 'flat' && o && !holes.length) {
      const wd = o.b1 - o.b0, tagged = b.h !== undefined, rh = b.roofH ? b.roofH * .1 : Math.min(wd * (holy ? .55 : .32), holy ? 1.2 : .5), e = Math.max(tagged ? y1 - rh * .7 : y1, y0 + .15), W = (s, t, y) => [s * o.ux - t * o.uz, y, s * o.uz + t * o.ux];
      if (area / o.A > .86 && !/hipped|mansard/.test(shape)) {
        wall(outer, y0, e, wcol, type); const ov = .04, m = (o.b0 + o.b1) / 2, ye = e - ov * rh / (wd / 2), a = o.a0 - ov, z = o.a1 + ov, p = o.b0 - ov, q = o.b1 + ov;
        quad(W(a, p, ye), W(a, m, e + rh), W(z, m, e + rh), W(z, p, ye), roofc, RT, true); quad(W(a, q, ye), W(a, m, e + rh), W(z, m, e + rh), W(z, q, ye), roofc, RT, true);
        for (const [s, d] of [[o.a0, 0], [o.a1, 1]]) { const t = [W(s, o.b0, e), W(s, m, e + rh), W(s, o.b1, e)]; if (d) t.reverse(); tri(...t, wcol, 6); }
        // eaves need an underside so the overhang is not see-through
        top = e + rh; built = true; const an = -Math.atan2(o.uz, o.ux), L = o.a1 - o.a0, cs = Math.min(1, .45 + wd * .4);
        if (!holy && R() < .85) for (const f of L > 1.6 && R() < .5 ? [.18, .82] : [.2 + R() * .6]) { const c = W(o.a0 + L * f, m + wd * .1, 0); prop('chimney', c[0], e + rh * .55, c[2], an, cs * .9); }
        if (R() < .3) { const c = W(o.a0 + L * (.3 + R() * .4), m, 0); prop('antenna', c[0], e + rh - .02, c[2], R() * 6, .6); }
        if (!holy && !shed && rh > .2 && wd > .85 && R() < .45) { const n = Math.max(1, Math.floor(L / .42)); for (const sd of [-1, 1]) for (let i = 0; i < n; i++) { const c = W(o.a0 + L * (i + .5) / n, m + sd * wd * .3, 0); prop('dormer', c[0], e + rh * .22, c[2], an + (sd < 0 ? Math.PI : 0), Math.min(.95, rh * 3.2), '#' + wcol.getHexString()); } }
        else if (R() < .14) { const c = W(o.a0 + L * .5, m + wd * .26, 0); prop('solar', c[0], e + rh * .5, c[2], an, .8); }
      } else {
        const man = shape === 'mansard'; if (man) roofc.set(pick(['#5c636b', '#535a61', '#666c72'])); let d = man ? .16 : wd * .495, r = null; while (d > .08 && !(r = inset(outer, d))) d *= .93; const eo = !lite && inset(outer, -.045) || outer; if (eo !== outer) cap(eo, [], e - .012, wcol, 6);
        if (r) { const rh2 = man ? .3 : Math.min(rh * 1.25, d * .75); wall(outer, y0, e, wcol, type); for (let i = 0; i < outer.length; i++) { const j = (i + 1) % outer.length; quad([eo[i][0], e - .012, eo[i][1]], [r[i][0], e + rh2, r[i][1]], [r[j][0], e + rh2, r[j][1]], [eo[j][0], e - .012, eo[j][1]], roofc, RT, true); } cap(r, [], e + rh2, roofc, 4); top = e + rh2; built = true; }
      }
    }
    if (!built) {
      wall(outer, y0, y1, wcol, type); for (const q of holes) wall(q, y0, y1, wcol, type);
      const fc = flatc, lip = !lite && h > 5 && !holes.length && inset(outer, .035);
      if (lip) { const yr = y1 - .07, co = h < 32 && cur.seed > .3 && inset(outer, -.035); if (co) { wall(co, y1 - .035, y1 + .004, wcol, 6); for (let i = 0; i < outer.length; i++) { const j = (i + 1) % outer.length; quad([co[i][0], y1 + .004, co[i][1]], [co[j][0], y1 + .004, co[j][1]], [outer[j][0], y1 + .004, outer[j][1]], [outer[i][0], y1 + .004, outer[i][1]], wcol, 6, true); quad([co[i][0], y1 - .035, co[i][1]], [co[j][0], y1 - .035, co[j][1]], [outer[j][0], y1 - .035, outer[j][1]], [outer[i][0], y1 - .035, outer[i][1]], wcol, 6); } } for (let i = 0; i < outer.length; i++) { const j = (i + 1) % outer.length; quad([outer[i][0], y1, outer[i][1]], [outer[j][0], y1, outer[j][1]], [lip[j][0], y1, lip[j][1]], [lip[i][0], y1, lip[i][1]], wcol, 4, true); } wall(lip.slice().reverse(), yr, y1, wcol, 6); cap(lip, [], yr, fc, 4); } else cap(outer, holes, y1, fc, 4);
      if (!lite && m2 > 110 && o && h > 5) { const n = Math.min(8, 1 + m2 / 260 | 0), an = -Math.atan2(o.uz, o.ux), yr = y1 - (h > 5 && !holes.length ? .07 : 0); for (let i = 0; i < n; i++) { const s = o.a0 + (o.a1 - o.a0) * (.15 + R() * .7), t = o.b0 + (o.b1 - o.b0) * (.2 + R() * .6), x = s * o.ux - t * o.uz, z = s * o.uz + t * o.ux; if (!inside([x, z], outer) || holes.some(q => inside([x, z], q))) continue; const k = R(); prop(!i && h > 9 ? 'bulkhead' : usa && h > 18 && h < 90 && k < .35 ? 'watertank' : k < .72 ? 'hvac' : k < .86 ? 'antenna' : 'solar', x, yr, z, an + (k > .5 ? Math.PI / 2 : 0), .8 + R() * .35); } }
    }
    onHeight(outer, B, top); done.push({ ...b, B, cx, cz, top });
  }
  const g = new THREE.BufferGeometry(); const add = (n, a, s) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s)); add('position', pos, 3); add('normal', nor, 3); add('color', colr, 3); add('aF', F, 4); add('aD', D, 4);
  return { geo: g, count, list: done, props };
}

const MATS = `const float MS[16]=float[16](2.,1.3,3.2,1.6,2.7,1.4,3.,2.,2.5,1.7,1.7,20.,2.,30.,1.8,2.4);
  vec3 matC(float l,vec2 m){return pow(texture(uMat,vec3(m.x/MS[int(l)],-m.y/MS[int(l)],l)).rgb,vec3(2.2))*4.;}
  vec2 matN(float l,vec2 m){return texture(uMan,vec3(m.x/MS[int(l)],-m.y/MS[int(l)],l)).rg*2.-1.;}`;
const fr = x => x - Math.floor(x), h21 = (x, y) => { x = fr(x * 123.34); y = fr(y * 456.21); const d = x * (x + 45.32) + y * (y + 45.32); return fr((x + d) * (y + d)); };
const roleOf = (st, sd, i, n, fy) => { if (st === 7) { const p = fr(sd * 13) * 4 | 0; i += fr(sd * 57) * 5 | 0; if (p === 0) return [1, 0, 0, 2, 0, 0, 1][i % 7]; if (p === 1) return [0, 1, 1, 0][i % 4]; if (p === 2) return [1, 0, 2, 0, 1][i % 5]; return +(i % 3 === 2); } if (st === 3) return fr(sd * 13) < .5 ? +(i % 3 !== 1) : i % 2; return +((st < 2 || st === 6) && fr(sd * 29) > .62 && n > 1 && i === (n / 2 | 0) && fy > 0); };
const VH = 'attribute vec4 aF,aD;varying vec4 vF,vD;varying vec3 vN;', VB = `vF=aF;vD=aD;vN=normal;{float dist=aD.w;${GROW}transformed.y=aD.z+(transformed.y-aD.z)*gk-(1.-gt)*.05;}`;
export const buildingMat = () => patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85, side: THREE.DoubleSide }), {
  uniforms: { uFac: { value: TX.fac }, uFan: { value: TX.fan }, uMat: { value: TX.mat }, uMan: { value: TX.man } }, vHead: VH, vBody: VB, fHead: `precision highp sampler2DArray;uniform sampler2DArray uFac,uFan,uMat,uMan;${MATS}
  int role(float st,float sd,int i,int n,float fy){ // 0 window, 1 balcony, 2 stairs. The same rule places the real balconies, see roleOf()
    if(st>6.5){int p=int(fract(sd*13.)*4.);i+=int(fract(sd*57.)*5.);if(p==0){int k=i%7;return k==0||k==6?1:k==3?2:0;}if(p==1){int k=i%4;return k==1||k==2?1:0;}if(p==2){int k=i%5;return k==0||k==4?1:k==2?2:0;}return i%3==2?1:0;}
    if(st>2.5&&st<3.5)return fract(sd*13.)<.5?(i%3==1?0:1):(i%2);if((st<1.5||st>5.5)&&fract(sd*29.)>.62&&n>1&&i==n/2&&fy>.5)return 1;return 0;}varying vec4 vF,vD;varying vec3 vN;float wG=0.,wM=0.;vec3 wS=vec3(0);vec3 wE=vec3(0),wN=vec3(0,0,1),wT=vec3(1,0,0),wB=vec3(0,1,0);
  // a small furnished room behind every pane, traced from the view ray
  vec3 room(vec2 p,vec2 sz,vec3 d,float s1,float s2,out float lum){float D=3.6;vec3 t=vec3((d.x>0.?sz.x-p.x:-p.x)/(abs(d.x)<1e-3?1e-3:d.x),(d.y>0.?sz.y-p.y:-p.y)/(abs(d.y)<1e-3?1e-3:d.y),D/max(d.z,.05));float m=min(t.x,min(t.y,t.z));vec3 q=vec3(p,0.)+d*m;vec3 w=mix(vec3(.78,.7,.58),vec3(.55,.62,.66),step(.5,s2));w=mix(w,vec3(.72,.45,.35),step(.86,s1));vec3 c=w;
    if(m==t.z){float pic=step(abs(q.x-sz.x*(.3+.4*s2)),.42)*step(abs(q.y-1.75),.3);c=mix(w*.95,vec3(.25,.2,.2)+.3*vec3(s1,s2,.4),pic);c=mix(c,w*.38,step(q.y,.75+.5*s1)*step(abs(q.x-sz.x*(.75-.5*s2)),.75));}else if(m==t.y)c=d.y>0.?vec3(.9,.88,.84):vec3(.36,.24,.16);else c=w*.8;
    vec3 lp=vec3(sz.x*.5,sz.y-.55,1.7);lum=.35+1.25/(1.+1.1*dot(q-lp,q-lp));return c;}`, color: `
  float ty=floor(vF.w+.5),sd=vF.z;vec2 uv=vF.xy;float px=max(fwidth(uv.x),fwidth(uv.y));float far_=smoothstep(.25,1.1,px);
  float grime=fbm(vP.xz*.9+vP.y)*.24;
  if(ty>9.5){
    float st=ty-10.;float cwT=st<.5?2.8:st<1.5?2.95:st<2.5?2.7:st>5.5&&st<6.5?2.9:3.2;float n=max(1.,floor(vD.x/cwT+.25)),cw=vD.x/n,ofc=step(3.5,st)*step(st,5.5),fl=max(1.,floor((vD.y-.2)/(ofc>.5?3.5:3.)+.2)),ch=vD.y/fl;vec2 cs=vec2(cw,ch),g=uv/cs,c=floor(g),f=fract(g);
    float blank=1.-step(1.5,vD.x),shp=step(.1,vF.w-ty)*step(4.5,vD.y)*step(c.y,.5),colh=h21(vec2(c.x*1.7+floor(sd*911.),7.)),hh=h21(c+floor(sd*977.)),hc=h21(c.yx+floor(sd*353.)+3.),hk=h21(c*1.3+floor(sd*571.)+11.);
    int ro=role(st,sd,int(c.x),int(n),c.y);float ly;bool pvcs=st>5.5||(st<2.5&&fract(sd*17.)>.62);
    float win=colh<.36?4.:hk<.52?3.:hk<.76?5.:6.;if(st<2.5&&!pvcs)win=hk>.9?5.:st;if(st>2.5&&st<3.5)win=colh<.5?4.:3.;
    if(ofc>.5)ly=st<4.5?12.:13.;else if(ro==1)ly=st>2.5&&st<3.5?(hk<.4?19.:hk<.75?8.:9.):hk<.26?8.:hk<.5?9.:hk<.78?10.:11.;else ly=ro==2?7.:win;
    if(c.y<.5&&ofc<.5){if(ro==1)ly=3.;if(ro==2||(st<6.5&&st!=3.&&n>1.&&int(c.x)==int(fract(sd*41.)*n)))ly=17.;}if(shp>.5)ly=colh<.36?14.:colh<.74?15.:16.;
    vec2 gx=dFdx(uv)/cs,gy=dFdy(uv)/cs;float mir=(ly==6.||ly>13.5&&ly<17.5||ly==11.)&&colh>.5?-1.:1.;if(ly==15.)mir=1.;vec3 k=vec3(mir<0.?1.-f.x:f.x,1.-f.y,ly);gx.x*=mir;gy.x*=mir;vec4 a=textureGrad(uFac,k,gx,gy),b=textureGrad(uFan,k,gx,gy);if(blank>.5){a=vec4(1.,1.,1.,0.);b=vec4(.5,.5,1.,0.);}
    // the wall: photographed render, brick or concrete, tinted, patched flat by flat, then weathered
    float ml=st==7.?4.:st==2.?(fract(sd*23.)<.55?5.:6.):fract(sd*23.)<.42?0.:fract(sd*23.)<.84?2.:3.;vec3 tint=diffuseColor.rgb;
    if(st==7.||st==3.){float pq=h21(vec2(floor((c.x+floor(sd*7.))/(2.+floor(fract(sd*5.)*2.))),c.y)+floor(sd*197.));if(pq<.4*step(.22,fract(sd*7.))&&c.y>.5){float w=h21(vec2(pq*91.,sd*13.));tint=w<.24?vec3(.72,.62,.38):w<.42?vec3(.52,.6,.42):w<.6?vec3(.7,.45,.32):w<.8?vec3(.74,.72,.66):vec3(.45,.55,.64);ml=2.;}}
    vec3 mt=matC(ml,uv+vec2(sd*17.,0.));vec2 mn=matN(ml,uv+vec2(sd*17.,0.));float old=fract(sd*37.);
    vec3 wc=tint*mix(vec3(1.),mt,.85);wc*=1.-grime*(.5+.7*old);float drip=vn(vec2(uv.x*2.3+sd*50.,uv.y*.09))*vn(vec2(uv.x*7.,uv.y*.2));wc*=1.-(.18+.4*old)*smoothstep(.22,.62,drip)*smoothstep(-6.,2.,uv.y-vD.y+5.);wc*=mix(vec3(.55,.52,.48),vec3(1.),smoothstep(0.,1.3+1.4*vn(vec2(uv.x*1.1,sd*9.)),uv.y));wc*=1.-.3*old*smoothstep(.45,.0,f.y)*smoothstep(.55,.8,vn(vec2(uv.x*5.,c.y*3.)));if(st==7.)wc*=1.-.35*smoothstep(.05+px,.02,min(min(f.x,1.-f.x)*cw,f.y*ch));
    wT=vec3(-vN.z,0.,vN.x);wN=vec3(((b.rg*2.-1.)*vec2(mir,1.)+mn*.8*b.b)*(1.-far_*.6),0.);wN.z=sqrt(max(.05,1.-min(.95,dot(wN.xy,wN.xy))));
    vec3 ac=pow(a.rgb,vec3(2.2));diffuseColor.rgb=ac*mix(vec3(.85),wc*.9,b.b)*(1.-.15*grime*old);wG=a.a;
    float lit=uLit*(shp>.5?1.8:1.),hg=h21(vec2(floor(c.x/(4.+floor(sd*5.))),c.y)+floor(sd*613.));float on=mix(mix(step(hh,lit),step(hg,lit*.62)*step(hh,.86),ofc),min(1.,lit),far_);vec3 lc=mix(vec3(1.,.6,.27),vec3(1.,.8,.54),hc);lc=mix(lc,mix(vec3(1.,.76,.5),vec3(.88,.94,1.),step(.45,fract(sd*71.)))*(.8+.25*hc),ofc);
    if(wG>.01){vec3 V=normalize(vP-cameraPosition);vec3 d=vec3(dot(V,wT),V.y,-dot(V,vN));float lum;vec3 rm=room(f*cs,cs,d,hh,hc,lum);rm=mix(rm*lum,vec3(.62),far_);
      float cur=step(.3,fract(hh*17.))*max(smoothstep(.0,.03,abs(f.x-.5)-(.05+.17*hc)),step(.72,fract(hh*31.))*.92);rm=mix(rm,vec3(.85,.78,.66)*(.75+.2*sin(f.x*cw*42.)),cur*.8*(1.-ofc));
      float gv=h21(c*2.1+floor(sd*83.)),cv=cur*(1.-ofc)*step(.12,gv);wM=wG*mix(.72,.85,ofc)*(1.-cv*.75);vec3 gls=mix(vec3(.17,.2,.22)*(.45+1.1*gv),vec3(.3,.37,.41)*(.75+.5*fract(sd*19.)),ofc)+rm*lum*.05;diffuseColor.rgb=mix(diffuseColor.rgb,mix(gls,vec3(.5,.48,.43)*(.7+.5*hc)*(.86+.14*sin(f.x*cw*42.)),cv*.7)*mix(1.,.25,(1.-smoothstep(.0,.16,ac.b))*.25),wG);wS=wG*(1.-cv)*vec3(.15,.2,.26)*(.3+1.*gv)*(.55+.45*f.y)*(1.-uNight);wE+=wG*on*lc*mix(rm,vec3(.62),ofc*.5)*mix(1.1+hc*.9,.3+.42*h21(c+5.+floor(sd*77.)),ofc);}
  }else if(ty>2.5&&ty<3.5){
    float fh=3.1;vec2 c=vec2(floor(uv.x/4.2),floor(uv.y/fh)),f=vec2(fract(uv.x/4.2)*4.2,fract(uv.y/fh)*fh);float slab=max(smoothstep(.34+px,.34,f.y),smoothstep(.2+px,.2,f.x));slab=max(slab,step(vD.y-.4,uv.y));slab=mix(slab,.2,far_);
    float a=h21(c+floor(sd*91.)),b=h21(c.yx+5.+floor(sd*37.));vec3 rm=mix(vec3(.72,.62,.47),vec3(.5,.56,.58),b);rm=mix(rm,vec3(.66,.36,.28),step(.8,a));float fur=step(f.y,.34+.7+a)*step(.5+b,f.x)*step(f.x,2.2+a*1.5);rm=mix(rm,rm*.4,fur*(1.-far_));rm*=.55+.45*smoothstep(0.,2.2,f.y);
    diffuseColor.rgb=mix(rm,vec3(.6,.57,.52),slab)*.8;wE+=(1.-slab)*rm*vec3(1.,.74,.45)*step(a,uLit*1.4)*1.1;
  }else if(ty<4.5){vec2 q=vP.xz*10.;vec3 mt=matC(fract(sd*11.)<.7?11.:14.,q+sd*40.);diffuseColor.rgb*=mix(vec3(1.),mt,.8)*(.78+.3*fbm(vP.xz*5.)-.25*smoothstep(.4,.62,fbm(vP.xz*.9+sd*7.)));}
  else if(ty<5.5||ty>7.5){float sl=sqrt(max(.02,1.-vN.y*vN.y));vec2 g=vec2(uv.x,uv.y/sl);float ml=ty<5.5?(fract(sd*11.)<.5?8.:9.):(fract(sd*11.)<.72?10.:12.);vec3 a=matC(ml,g);vec2 b=matN(ml,g);wT=normalize(vec3(vN.z,0.,-vN.x)+1e-5);wB=normalize(vec3(0.,1.,0.)-vN*vN.y+1e-5);wN=vec3(b*(1.-far_*.7),0.);wN.z=sqrt(max(.05,1.-min(.95,dot(b,b))));
    float moss=smoothstep(.5,.75,fbm(vP.xz*1.6+sd*20.))*fract(sd*43.);diffuseColor.rgb*=a*(.72+.5*fbm(vP.xz*2.3+sd*9.));diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.62,.68,.5),moss*.8);diffuseColor.rgb*=.8+.4*h21(floor(g*vec2(3.3,2.9))+floor(sd*99.));}
  else{diffuseColor.rgb*=mix(vec3(1.),matC(fract(sd*3.)<.5?0.:2.,uv),.8)*(1.-grime);}
  if(ty>2.5&&ty<3.5||ty>9.5)wE+=diffuseColor.rgb*(1.-wG)*vec3(1.,.6,.28)*uNight*.5*exp(-uv.y*.16);
  float sn=smoothstep(.45,.8,vN.y)*uSnow*smoothstep(.2,.5,fbm(vP.xz*1.7)+uSnow*.45);sn=max(sn,uSnow*.8*smoothstep(.35,.8,wN.y)*step(9.5,ty));diffuseColor.rgb=mix(diffuseColor.rgb*(1.-.3*uWet*(1.-wG)),vec3(.88,.91,.96),sn);`,
  rough: 'roughnessFactor=mix(mix(.88,.5,uWet*.7*(1.-sn)),.06,wG*(1.-far_*.5));', normal: 'metalnessFactor=wM;normal=normalize((viewMatrix*vec4(wT*wN.x+wB*wN.y+vN*wN.z,0.)).xyz)*(ty<4.5&&ty>3.5&&!gl_FrontFacing?-1.:1.);', emit: 'totalEmissiveRadiance+=wE*uNight*2.1+wS;',
}, 'bld3');

export const groundMat = g => patch(new THREE.MeshStandardMaterial({ map: g.col, roughness: .95 }), {
  uniforms: { uM: { value: g.msk }, uL: { value: g.lit }, uInk: { value: g.ink }, uMat: { value: TX.mat }, uMan: { value: TX.man } }, fHead: 'precision highp sampler2DArray;uniform sampler2DArray uMat,uMan;' + MATS + 'uniform sampler2D uM,uL,uInk;vec3 mk;float wtr,snw,pud;', color: `
  vec4 ik=texture2D(uInk,vMapUv);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.75),ik.a*(1.-uReal));mk=texture2D(uM,vMapUv).rgb;wtr=smoothstep(.35,.65,mk.r);float gr=mk.b*(1.-wtr);float pxg=fwidth(vP.x)*10.;
  float n1=fbm(vP.xz*3.),n2=fbm(vP.xz*17.);diffuseColor.rgb*=1.+((n1-.47)*.5+(n2-.47)*.7*smoothstep(1.5,.3,pxg))*mix(.35,1.,gr);
  {vec2 q=vP.xz*10.;float nf=smoothstep(4.,.5,pxg);diffuseColor.rgb*=mix(vec3(1.),matC(mk.g>.5?13.:gr>.5?15.:14.,q),nf*.85);}
  pud=uWet*mk.g*smoothstep(.42,.6,n1+uWet*.12);diffuseColor.rgb*=1.-.42*uWet*(1.-wtr);
  snw=uSnow*(1.-wtr)*smoothstep(.25,.6,n1*.7+uSnow*.55-mk.g*.55);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.9,.96),snw*.95);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.018,.05,.062)+.03*n1,wtr*.85);`,
  rough: 'roughnessFactor=mix(mix(.95,.42,uWet*(1.-gr*.6)),.05+.3*clamp((fwidth(vP.x)+fwidth(vP.z))*1.6,0.,1.),max(wtr,pud));roughnessFactor=mix(roughnessFactor,.8,snw);',
  normal: `{vec2 p=vP.xz;float dpx=fwidth(vP.x)+fwidth(vP.z);float a=max(wtr*(1.+length(uWind)*.6),pud*uRain*.6)/(1.+dpx*7.);vec2 t=vec2(uTime*.35,uTime*.27);vec2 d=vec2(vn(p*3.2+t)-vn(p*3.2+t+vec2(.35,0.)),vn(p*3.2-t.yx)-vn(p*3.2-t.yx+vec2(0.,.35)))+.6*vec2(vn(p*8.-t*2.)-vn(p*8.-t*2.+vec2(.3,0.)),vn(p*8.+t*2.)-vn(p*8.+t*2.+vec2(0.,.3)));
  vec2 c=floor(p*2.6),f=fract(p*2.6)-.5;float ph=fract(uTime*1.3+h21(c)*7.);vec2 o=(vec2(h21(c+9.),h21(c+4.))-.5)*.5;float r=length(f-o);d+=uRain*step(.35,h21(c+floor(uTime*1.3+h21(c)*7.)))*normalize(f-o+1e-4)*sin((r-ph*.45)*50.)*smoothstep(.07,.0,abs(r-ph*.45))*(1.-ph)*.9*max(wtr,pud);
  normal=normalize(normal+(viewMatrix*vec4(d.x,0.,d.y,0.)).xyz*a*.55);}`,
  emit: 'float li=texture2D(uL,vMapUv).r;totalEmissiveRadiance+=(diffuseColor.rgb+.015)*vec3(1.,.62,.3)*li*uNight*3.4;',
}, 'gnd2');

function slab(at, tex) {
  const n = 256, g = new THREE.BufferGeometry(), p = [], uv = [], ix = [], W = n + 1;
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const x = (i / n - .5) * SIZE, z = (j / n - .5) * SIZE; p.push(x, at(x, z), z); uv.push(i / n, j / n); }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * W + i; ix.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals();
  const top = new THREE.Mesh(g, groundMat(tex)); top.receiveShadow = true;
  const s = [], d = [], si = []; const edge = (f) => { const b = s.length / 3; for (let i = 0; i <= n; i++) { const [x, z] = f((i / n - .5) * SIZE), y = at(x, z); s.push(x, y, z, x, -3 * K, z); d.push(0, (y + 3 * K) / K); if (i < n) { const a = b + i * 2; si.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } } };
  edge(t => [t, HALF]); edge(t => [-t, -HALF]); edge(t => [HALF, -t]); edge(t => [-HALF, t]);
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(s, 3)); sg.setAttribute('aDep', new THREE.Float32BufferAttribute(d, 1)); sg.setIndex(si); sg.computeVertexNormals();
  const side = new THREE.Mesh(sg, patch(new THREE.MeshStandardMaterial({ roughness: .95 }), { vHead: 'attribute float aDep;varying float vDep;', vBody: 'vDep=aDep;', fHead: 'varying float vDep;', color: `
    float q=vP.x+vP.z,dd=vDep+(fbm(vec2(q*.5,vP.y*.6))-.45)*.6;vec3 a=vec3(.13,.085,.05),b=vec3(.32,.2,.11),c=vec3(.42,.34,.25),e=vec3(.24,.23,.22);
    vec3 k=mix(a,b,smoothstep(.35,.5,dd));k=mix(k,c,smoothstep(1.2,1.35,dd));k=mix(k,e,smoothstep(2.3,2.45,dd));float st=vn(vec2(q*4.,vP.y*7.));k*=.75+.5*fbm(vec2(q*3.,vP.y*5.));k=mix(k,k*1.7+.03,step(.86,st)*step(.4,dd));k=mix(vec3(.3,.29,.27),k,smoothstep(.03,.06,vDep));diffuseColor.rgb=k;` }, 'side')); side.receiveShadow = true;
  return [top, side];
}

// which species grows here, and what colour it is this month
export function foliage(ctx) {
  const mo = (new Date(ctx.now).getUTCMonth() + (ctx.lat >= 0 ? 0 : 6)) % 12, ab = Math.abs(ctx.lat), winter = ab > 34 && (mo === 11 || mo < 2 || (ab > 45 && mo === 2)), fall = ab > 34 && (mo === 9 || mo === 10), spring = ab > 34 && (mo === 3 || mo === 4), med = ab > 30 && ab < (ctx.lon > -10 && ctx.lon < 16 ? 44 : 40), bare = winter ? '_bare' : '', c = new THREE.Color();
  return (r, v) => { const kind = ab < 26 ? (r < .4 ? 'tree_palm' : r < .75 ? 'tree_round' : 'tree_tall') : med ? (r < .1 ? 'tree_cypress' : r < .24 ? 'tree_fir' : r < .65 ? 'tree_round' + bare : 'tree_tall' + bare) : r < (ab > 55 ? .55 : .1) ? 'tree_fir' : r < .62 ? 'tree_round' + bare : 'tree_tall' + bare;
    const color = kind === 'tree_fir' ? c.setHSL(.26 + v * .04, .36, .1 + v * .05) : kind === 'tree_cypress' ? c.setHSL(.27 + v * .04, .36, .15 + v * .05) : /bare/.test(kind) ? c.setHSL(.07, .2, .1 + v * .05) : fall ? c.setHSL(.04 + v * .11, .55, .27 + v * .06) : c.setHSL((spring ? .22 : .24) + v * .05, .42, (spring ? .26 : .19) + v * .08); return { kind, color }; };
}
function plantTrees(map, tex, at, hg, ctx) {
  const pts = [], R = rng(21), max = ctx.small ? 1100 : 2300, free = (x, z) => Math.abs(x) < HALF - .25 && Math.abs(z) < HALF - .25 && hg(x, z) < 0 && !'wrx'.includes(tex.maskAt(x, z));
  const put = (x, z, s, w = 0) => { if (pts.length < max && free(x, z)) pts.push([x, z, s * (.75 + R() * .5), w]); };
  const real = ctx.nature?.trees; if (real) for (let i = 0; i < real.length && pts.length < (ctx.small ? 1700 : 4600); i += 3) { const x = real[i] / 100, z = real[i + 1] / 100, h = real[i + 2] / 100; if (Math.abs(x) < HALF - .15 && Math.abs(z) < HALF - .15 && hg(x, z) < 0 && tex.maskAt(x, z) !== 'w') pts.push([x, z, Math.min(2.4, Math.max(.42, h * 1.12)), 0, 1]); }
  if (!real || pts.length < 30) { for (const p of map.trees) if (Math.abs(p[0]) < HALF - .1 && Math.abs(p[1]) < HALF - .1 && hg(...p) < 0 && pts.length < max) pts.push([p[0], p[1], .75 + R() * .5, 0]);
  for (const r of map.rows) along(r, .75, (x, z) => put(x, z, 1));
  const have = pts.length, dens = { wood: 1.15, park: .3, scrub: .4, farm: .02, grass: .06, yard: .1 }, jobs = [];
  for (const a of map.areas) { const d = dens[a.cls]; if (!d) continue; for (const p of a.polys) { let x0 = HALF, z0 = HALF, x1 = -HALF, z1 = -HALF; for (const v of p.outer) { x0 = Math.min(x0, v[0]); x1 = Math.max(x1, v[0]); z0 = Math.min(z0, v[1]); z1 = Math.max(z1, v[1]); } x0 = Math.max(x0, -HALF); z0 = Math.max(z0, -HALF); x1 = Math.min(x1, HALF); z1 = Math.min(z1, HALF); if (x1 > x0 && z1 > z0) jobs.push({ p, x0, z0, x1, z1, n: (x1 - x0) * (z1 - z0) * d, wood: a.cls === 'wood' }); } }
  const tot = jobs.reduce((a, j) => a + j.n, 0), k = Math.min(1, (max - have) * .85 / (tot || 1));
  for (const j of jobs) for (let i = 0; i < j.n * k; i++) { const x = j.x0 + R() * (j.x1 - j.x0), z = j.z0 + R() * (j.z1 - j.z0); if (inside([x, z], j.p.outer) && !j.p.holes.some(h => inside([x, z], h))) put(x, z, j.wood ? 1.15 : .95, j.wood ? 1 : 0); }
  if (!tex.urban) for (let i = 0; i < 700 * (tot ? .5 : 1); i++) put((R() - .5) * SIZE, (R() - .5) * SIZE, .8);
  if (tex.urban && have < 60) for (const r of map.roads) if (/residential|tertiary|secondary|primary/.test(r.cls) && R() < .55) for (const s of [-1, 1]) along(r.pts, 1.1, (x, z, ux, uz) => put(x - uz * (r.w / 2 + .17) * s, z + ux * (r.w / 2 + .17) * s, .6), .5);
  }
  const north = ctx.lat >= 0, mo = (new Date(ctx.now).getUTCMonth() + (north ? 0 : 6)) % 12, ab = Math.abs(ctx.lat), winter = ab > 34 && (mo === 11 || mo < 2 || (ab > 45 && mo === 2)), fall = ab > 34 && (mo === 9 || mo === 10), spring = ab > 34 && (mo === 3 || mo === 4);
  const leafy = (kind, v) => { const c = new THREE.Color(); if (kind === 'tree_fir') return c.setHSL(.26 + v * .04, .38, .1 + v * .05); if (kind === 'tree_cypress') return c.setHSL(.27 + v * .04, .36, .16 + v * .05); if (kind === 'tree_palm') return c.setHSL(.24 + v * .05, .42, .3 + v * .06); if (/bare/.test(kind)) return c.setHSL(.07, .22, .075 + v * .04); if (fall) return c.setHSL(.03 + v * .12, .68, .4 + v * .06); return c.setHSL((spring ? .21 : .235) + v * .06, .46, (spring ? .37 : .29) + v * .09); };
  const med = ab > 30 && ab < (ctx.lon > -10 && ctx.lon < 16 ? 44 : 40), trop = ab < 26, bare = winter ? '_bare' : '', by = {};
  for (const p of pts) { const r = R(), k = trop ? (r < .4 ? 'tree_palm' : r < .75 ? 'tree_round' : 'tree_tall') : med ? (r < .1 ? 'tree_cypress' : r < (ab < 38 ? .16 : .11) ? 'tree_palm' : r < .24 ? 'tree_fir' : r < .65 ? 'tree_round' + bare : 'tree_tall' + bare) : r < (ab > 55 ? .55 : p[3] ? .35 : .12) ? 'tree_fir' : r < .62 ? 'tree_round' + bare : 'tree_tall' + bare; (by[k] ??= []).push({ x: p[0], y: at(p[0], p[1]) - .02, z: p[1], a: R() * 6.3, s: p[4] ? p[2] / geo[k].boundingBox.max.y * (.9 + R() * .3) : p[2] * (k === 'tree_fir' ? .85 : .95), sy: p[4] ? p[2] / geo[k].boundingBox.max.y : p[2] * (.85 + R() * .3), c: leafy(k, R()) }); }
  const T = treeMaterials(); return Object.entries(by).map(([k, l]) => instances(k, l, T.m, T.d));
}

const PAINT = ['#e8e8e6', '#1c1d20', '#8d9196', '#5d6268', '#b3271e', '#25446e', '#d9d4c7', '#3a3d40', '#c9ccd0', '#2f5a4a', '#caa03a'];
const LEFT = /^(gb|ie|au|nz|jp|in|za|th|my|sg|hk|id|ke|cy|mt|lk|pk|bd|np|jm|tz|ug|zw|zm|bw|na|mz|mo)$/;
function traffic(map, at, hg, tex, ctx) {
  const R = rng(5), side = LEFT.test(ctx.cc || '') ? -1 : 1, runs = []; const ends = new Map(), key = p => Math.round(p[0] * 40) + ',' + Math.round(p[1] * 40);
  for (const r of map.roads) if (DRIVE.test(r.cls)) for (const pts of clipLine(r.pts)) { let L = 0; const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); if (L < .5) continue; const q = { pts, cum, L, r }; runs.push(q); pts.forEach((p, i) => { const k = key(p); ends.has(k) || ends.set(k, []); ends.get(k).push([q, cum[i]]); }); }
  const total = runs.reduce((a, r) => a + r.L, 0), n = Math.min(ctx.small ? 80 : 230, total / 8 | 0), dm = new THREE.Object3D(), mat = assetMat('car', { snow: .5 }), taxi = { us: '#e0a21a', gb: '#15161a', jp: '#1d2b22', in: '#d9b21e', de: '#e3dcc4', es: '#f0f0ee' }[ctx.cc];
  // parked
  const park = []; for (const r of map.roads) if (/residential|living|unclassified|tertiary/.test(r.cls) && r.w >= .55) for (const s of [-1, 1]) along(r.pts, .62, (x, z, ux, uz) => { const o = r.w / 2 - .13, X = x - uz * o * s, Z = z + ux * o * s; if (R() < .42 && park.length < (ctx.small ? 320 : 850) && Math.abs(X) < HALF - .3 && Math.abs(Z) < HALF - .3 && hg(X, Z) < 0) park.push([X, Z, Math.atan2(ux, uz) + (R() < .5 ? Math.PI : 0)]); }, .9);
  for (const a of map.areas) if (a.cls === 'parking') for (const p of a.polys) { const e = p.outer, o = obb(e); if (!o) continue; for (let t = o.b0 + .28, k = 0; t < o.b1 - .2; t += k++ % 2 ? .55 : 1.15) for (let s = o.a0 + .15; s < o.a1 - .1; s += .27) { const x = s * o.ux - t * o.uz, z = s * o.uz + t * o.ux; if (R() < .55 && park.length < (ctx.small ? 450 : 1250) && inside([x, z], e) && Math.abs(x) < HALF - .3 && Math.abs(z) < HALF - .3 && hg(x, z) < 0) park.push([x, z, Math.atan2(-o.uz, o.ux)]); } }
  const kinds = ['car_sedan', 'car_hatch', 'car_suv', 'car_van'], pickCar = r => r < .34 ? 0 : r < .67 ? 1 : r < .92 ? 2 : 3, stand = [[], [], [], []];
  for (const p of park) { const k = pickCar(R()); stand[k].push({ x: p[0], y: at(p[0], p[1]), z: p[1], a: p[2], c: PAINT[R() * PAINT.length | 0] }); }
  const pm = assetMat('park', { grow: 'rise', body: '#define PARKED\n', emit: 'if(ptl>2.5&&ptl<4.5)totalEmissiveRadiance*=.0;' }), still = stand.map((l, i) => instances(kinds[i], l, pm)).filter(Boolean);
  const names = [...kinds, 'bus', 'truck'], fleet = names.map(() => []), kindOf = Array.from({ length: n }, () => { const r = R(); return r < .07 ? 4 : r < .13 ? 5 : pickCar(R()); });
  const slot = kindOf.map(k => fleet[k].push({ x: 0, y: -99, z: 0, c: k === 4 ? ['#b3261c', '#e9e7e0', '#1f5f8f', '#2f7a4c'][R() * 4 | 0] : taxi && R() < .22 ? taxi : PAINT[R() * PAINT.length | 0] }) - 1), mv = fleet.map((l, i) => instances(names[i], l, mat));
  const seat = (x, z, a, i, s) => { dm.position.set(x, at(x, z), z); dm.rotation.set(0, a, 0); dm.scale.setScalar(s); dm.updateMatrix(); mv[kindOf[i]].setMatrixAt(slot[i], dm.matrix); };
  const spawn = c => { let t = Math.random() * total; c.q = runs.find(r => (t -= r.L) <= 0) || runs[0]; c.d = Math.random() * c.q.L; c.dir = c.q.r.oneway || Math.random() < .5 ? 1 : -1; c.s = 0; return c; };
  const cars = Array.from({ length: n }, (_, i) => spawn({ v: (kindOf[i] > 3 ? .55 : .7) + R() * .4 }));
  const update = dt => { if (!n) return; for (let i = 0; i < n; i++) { const c = cars[i]; c.s = Math.min(1, c.s + dt * 2); const sp = c.v * (/primary|trunk|motorway/.test(c.q.r.cls) ? 1.5 : 1); c.d += c.dir * sp * dt;
      if (c.d <= 0 || c.d >= c.q.L) { const p = c.d <= 0 ? c.q.pts[0] : c.q.pts.at(-1), op = (ends.get(key(p)) || []).filter(e => e[0] !== c.q); if (op.length && Math.abs(p[0]) < HALF - .05 && Math.abs(p[1]) < HALF - .05) { const [q, d] = op[Math.random() * op.length | 0]; c.q = q; c.d = Math.min(q.L - .001, Math.max(.001, d)); c.dir = q.r.oneway ? 1 : d <= .01 ? 1 : d >= q.L - .01 ? -1 : Math.random() < .5 ? 1 : -1; if (q.r.oneway && d >= q.L - .01) spawn(c); } else spawn(c); }
      const { pts, cum } = c.q; let k = 1; while (k < cum.length - 1 && cum[k] < c.d) k++; const a = pts[k - 1], b = pts[k], L = cum[k] - cum[k - 1] || 1, f = Math.min(1, Math.max(0, (c.d - cum[k - 1]) / L)), ux = (b[0] - a[0]) / L * c.dir, uz = (b[1] - a[1]) / L * c.dir, o = c.q.r.oneway ? 0 : c.q.r.w * .22 * side;
      const an = Math.atan2(ux, uz); let da = an - (c.a ?? an); da = Math.atan2(Math.sin(da), Math.cos(da)); c.a = (c.a ?? an) + da * Math.min(1, dt * 7); const tx = a[0] + (b[0] - a[0]) * f - uz * o, tz = a[1] + (b[1] - a[1]) * f + ux * o, k2 = c.s < .1 ? 1 : Math.min(1, dt * 9); c.x = (c.x ?? tx) + (tx - (c.x ?? tx)) * k2; c.z = (c.z ?? tz) + (tz - (c.z ?? tz)) * k2; seat(c.x, c.z, c.a, i, c.s * U.uGrow.value); } for (const m of mv) if (m) m.instanceMatrix.needsUpdate = true; };
  return { meshes: [...mv.filter(Boolean), ...still], update };
}

function moor(map, tex, hg, ctx) { // boats wherever there is open water
  const R = rng(77), out = { sailboat: [], motorboat: [], barge: [] }, clear = (x, z, r) => { for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; if (tex.maskAt(x + Math.cos(a) * r, z + Math.sin(a) * r) !== 'w') return false; } return tex.maskAt(x, z) === 'w' && hg(x, z) < 0; }, all = [];
  for (let i = 0; i < 4000 && all.length < 40; i++) { const x = (R() - .5) * (SIZE - 4), z = (R() - .5) * (SIZE - 4), big = clear(x, z, 2.3), k = big && !map.coast.length && all.length < 3 ? 'barge' : R() < .5 && clear(x, z, .9) ? 'sailboat' : 'motorboat'; if (!clear(x, z, k === 'barge' ? 2.3 : .6) || all.some(p => Math.hypot(p[0] - x, p[1] - z) < (k === 'barge' ? 7 : 1.8))) continue;
    let a = R() * 6.3; if (k === 'barge') { let best = 0; for (let j = 0; j < 12; j++) { const t = j * Math.PI / 12; let L = 0; for (const s of [-1, 1]) for (let d = .5; d < 9; d += .5) { if (tex.maskAt(x + Math.sin(t) * d * s, z + Math.cos(t) * d * s) !== 'w') break; L++; } if (L > best) { best = L; a = t; } } }
    all.push([x, z]); out[k].push({ x, z, a, s: k === 'barge' ? .85 : 1, c: k === 'barge' ? ['#28384a', '#5b2a22', '#24473c'][R() * 3 | 0] : ['#f4f3ef', '#f4f3ef', '#1f3a5a', '#7d2a22'][R() * 4 | 0] }); }
  return out;
}

export function buildCity(map, terrain, ctx) {
  const at = sampler(terrain), tex = paintGround(map, ctx.small, ctx.nature?.sat), group = new THREE.Group(), G = 1200, H = new Float32Array(G * G).fill(-1), s = G / SIZE;
  const hg = (x, z) => { const i = (x + HALF) * s | 0, j = (z + HALF) * s | 0; return x < -HALF || z < -HALF || i >= G || j >= G ? -1 : H[j * G + i]; };
  const b = buildBuildings(map, at, { ...ctx, urban: tex.urban, satAt: tex.satAt }, (r, B, top) => { const i0 = Math.max(0, (B[0] + HALF) * s | 0), i1 = Math.min(G - 1, (B[2] + HALF) * s | 0), j0 = Math.max(0, (B[1] + HALF) * s | 0), j1 = Math.min(G - 1, (B[3] + HALF) * s | 0); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * G + i; if (H[k] < top && inside([(i + .5) / s - HALF, (j + .5) / s - HALF], r)) H[k] = top; } });
  const mesh = new THREE.Mesh(b.geo, buildingMat()); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.customDepthMaterial = depthMat(VH, VB, 'bd'); mesh.customDepthMaterial.side = THREE.DoubleSide;
  const cars = traffic(map, at, hg, tex, ctx), trees = plantTrees(map, tex, at, hg, ctx);
  const [ground, side] = slab(at, tex); group.add(ground, side, mesh, ...trees, ...cars.meshes);
  const lamps = [[], []], old = tex.urban && ctx.lon > -12 && ctx.lon < 42 && ctx.lat > 35; tex.lamps.forEach(([x, z, dx, dz, w], i) => lamps[old && w < .75 ? 1 : 0].push({ x, y: at(x, z), z, a: Math.atan2(dx, dz) }));
  const lm = assetMat('lamp', { grow: 'rise' }), pm = assetMat('roof', { grow: 'late', emit: 'if(ptl>1.5&&ptl<2.5){vec2 pc=floor(vP.xz*2.7)+floor(vP.y*3.3);float q=h21(pc),pane=h21(pc+floor((vO.x+vO.z)*13.7));totalEmissiveRadiance+=vec3(.16,.21,.27)*(.25+.9*pane)*(1.-uNight)+step(.45,pane)*step(.4,q)*vec3(.3,.28,.24)*(1.-uNight)+step(q,uLit*.8)*vec3(1.5,1.,.55)*uNight;}' }), by = {}; for (const p of b.props) (by[p.n] ??= []).push(p); if (ctx.small) for (const k in by) by[k] = by[k].slice(0, 260);
  const boats = moor(map, tex, hg, ctx), bm = assetMat('boat', { grow: 'rise', body: 'transformed.y+=.012*sin(uTime*1.4+instanceMatrix[3].x*3.)+.03*position.z*sin(uTime*1.1+instanceMatrix[3].z*2.);' });
  for (const m of [instances('lamppost', lamps[0], lm), instances('lantern', lamps[1], lm), ...Object.entries(by).map(([k, l]) => instances(k, l.slice(0, /^balc/.test(k) ? (ctx.small ? 900 : 3600) : 2600), pm)), ...Object.entries(boats).map(([k, l]) => instances(k, l.map(q => ({ ...q, y: at(q.x, q.z) - .02 })), bm))]) if (m) group.add(m);
  const top = (x, z) => Math.max(Math.abs(x) <= HALF && Math.abs(z) <= HALF ? at(x, z) : DESK, hg(x, z));
  return { group, side, at, top, count: b.count, list: b.list, lighten() { group.traverse(o => { if (o.isInstancedMesh && !o.customDepthMaterial) o.castShadow = false; }); }, trees: trees.reduce((a, t) => a + t.count, 0), update: cars.update, relief: terrain.max,
    dispose() { group.traverse(o => { if (o.isMesh) { if (!o.isInstancedMesh) o.geometry.dispose(); o.material.dispose(); o.dispose?.(); } }); tex.col.dispose(); tex.msk.dispose(); tex.lit.dispose(); tex.ink.dispose(); } };
}
