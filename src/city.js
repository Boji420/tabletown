// Turns map data into the physical model: slab, buildings, trees, lamps, cars.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SIZE, HALF, DRIVE, inside, sampler } from './data.js';
import { paintGround, clipLine, along, rng } from './ground.js';
import { U, patch, GROW, depthMat } from './shade.js';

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
const css = (s, d) => { try { if (s && CSS.supports('color', s)) return new THREE.Color(s); } catch { } return new THREE.Color(d); };

function buildBuildings(map, at, ctx, onHeight) {
  const pos = [], nor = [], colr = [], F = [], D = [], R0 = rng(99);
  let cur = {};
  const vert = (x, y, z, n, c, u, v, type, len, h) => { pos.push(x, y, z); nor.push(...n); colr.push(c.r, c.g, c.b); F.push(u, v, cur.seed, type); D.push(len, h, cur.base, cur.dist); };
  const tri = (a, b, c, col, type, up) => { const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; let n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; if (up && n[1] < 0) { [b, c] = [c, b]; n = n.map(v => -v); } const L = Math.hypot(...n) || 1; n = n.map(v => v / L); const hx = Math.hypot(n[0], n[2]) || 1;
    for (const p of [a, b, c]) vert(...p, n, col, (p[0] * n[2] - p[2] * n[0]) / hx * 10, p[1] * 10, type, 50, 50); };
  const quad = (a, b, c, d, col, type, up) => { tri(a, b, c, col, type, up); tri(a, c, d, col, type, up); };
  const cap = (outer, holes, y, col, type) => { const V = (r) => r.map(p => new THREE.Vector2(p[0], p[1])); let t; try { t = THREE.ShapeUtils.triangulateShape(V(outer), holes.map(V)); } catch { return; } const all = [outer, ...holes].flat(); for (const f of t) tri(...f.map(i => [all[i][0], y, all[i][1]]), col, type, true); };
  const wall = (r, y0, y1, col, type) => { for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < .004) continue; const n = [(b[1] - a[1]) / L, 0, -(b[0] - a[0]) / L];
    const cut = type < 4 && ((Math.abs(a[0]) > HALF - .012 && Math.abs(a[0] - b[0]) < .001) || (Math.abs(a[1]) > HALF - .012 && Math.abs(a[1] - b[1]) < .001)), T = cut ? 3 : type, h = (y1 - y0) * 10, l = L * 10, v = [[a, y0, 0, 0], [a, y1, 0, h], [b, y1, l, h], [b, y0, l, 0]]; for (const k of [0, 1, 2, 0, 2, 3]) vert(v[k][0][0], v[k][1], v[k][0][1], n, col, v[k][2], v[k][3], T, l, h); } };
  const box = (x, z, y0, y1, w, d, a, col, type = 6) => { const c = Math.cos(a), s = Math.sin(a), r = [[-w, -d], [w, -d], [w, d], [-w, d]].map(([p, q]) => [x + p * c - q * s, z + p * s + q * c]); wall(r, y0, y1, col, type); cap(r, [], y1, col, 4); };

  const parts = map.buildings.filter(b => b.part), bb = r => r.reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [1e9, 1e9, -1e9, -1e9]);
  const pc = parts.map(b => { const o = bb(b.outer); return [(o[0] + o[2]) / 2, (o[1] + o[3]) / 2]; });
  const lvls = map.buildings.map(b => b.h).filter(h => h > 4).sort((a, b) => a - b), med = lvls.length > 12 ? lvls[lvls.length >> 1] : ctx.urban ? 14 : 7.5;
  const europe = ctx.lon > -12 && ctx.lon < 42 && ctx.lat > 35, done = []; let count = 0;
  for (const b of map.buildings) {
    let outer = clean(b.outer); if (outer.length < 3) continue; if (shoe(outer) < 0) outer.reverse();
    const B = bb(outer); if (B[2] < -HALF || B[0] > HALF || B[3] < -HALF || B[1] > HALF) continue;
    if (!b.part && pc.some(p => p[0] > B[0] && p[0] < B[2] && p[1] > B[1] && p[1] < B[3] && inside(p, outer))) { done.push({ ...b, B, outline: true, cx: (B[0] + B[2]) / 2, cz: (B[1] + B[3]) / 2 }); continue; }
    const sliced = B[0] < -HALF || B[2] > HALF || B[1] < -HALF || B[3] > HALF;
    if (sliced) { outer = clean(clipPoly(outer, HALF)); if (outer.length < 3 || shoe(outer) < .03) continue; }
    const holes = b.holes.map(h => clean(sliced ? clipPoly(h, HALF) : h)).filter(h => h.length > 2 && Math.abs(shoe(h)) > .02).map(h => shoe(h) > 0 ? h.slice().reverse() : h);
    const area = shoe(outer), cx = (B[0] + B[2]) / 2, cz = (B[1] + B[3]) / 2, seed = Math.abs(Math.sin(b.outer[0][0] * 127.1 + b.outer[0][1] * 311.7) * 43758.5453) % 1, R = rng(seed * 1e9 | 0), pick = a => a[R() * a.length | 0], m2 = area * 100;
    const k = b.kind || 'yes', shed = /garage|shed|carport|hut|roof|kiosk|service|greenhouse/.test(k), houseK = /house|detached|semi|terrace|bungalow|farm|cabin|villa/.test(k), holy = /church|cathedral|chapel|mosque|temple|basilica/.test(k), work = /industrial|warehouse|retail|commercial|hangar|supermarket/.test(k);
    let h = b.h; if (!(h > 1)) h = shed || m2 < 28 ? 2.8 : houseK ? 6 + R() * 2.5 : holy ? 16 : work ? 7 + R() * 3 : m2 < 130 ? Math.min(med, 7) * (.85 + R() * .3) : med * (.75 + R() * .45);
    const gs = outer.map(p => at(p[0], p[1])), lo = Math.min(...gs), mean = gs.reduce((a, v) => a + v, 0) / gs.length, y0 = b.minH ? mean + b.minH * .1 : lo - .03, y1 = Math.max(mean + h * .1, y0 + .08);
    cur = { seed, base: at(cx, cz), dist: Math.hypot(cx, cz) }; count++;
    const small = h < 22 && m2 < 900, wcol = css(b.col, h > 45 ? pick(MODERN) : europe ? pick(WALLS) : R() < .55 ? pick(BRICK) : pick(WALLS)); if (!b.col) wcol.offsetHSL(0, 0, (R() - .5) * .05);
    let shape = b.shape; if (!shape) shape = shed || work || sliced || holes.length || !small ? 'flat' : holy || houseK ? 'gabled' : (europe ? h < 20 && m2 < 600 : ctx.lat > 25 && h < 10 && m2 < 350) && R() < .85 ? 'gabled' : 'flat';
    if (sliced && shape !== 'flat') shape = 'flat';
    const type = shed && m2 < 60 ? 6 : b.part && h - b.minH < 2.5 ? 6 : h > 55 ? (seed > .4 ? 2 : 1) : (h > 18 && !europe && seed > .6) || work ? 1 : 0;
    const o = obb(outer), roofc = css(b.roofCol, europe && ctx.lat < 53 ? (R() < .82 ? pick(TILE) : pick(SLATE)) : R() < .75 ? pick(SLATE) : pick(TILE));
    let top = y1, built = false;
    if (/dome|onion|pyramidal|cone|round/.test(shape) && o) {
      const rad = Math.min(o.a1 - o.a0, o.b1 - o.b0) / 2, rh = b.roofH ? b.roofH * .1 : /dome|onion/.test(shape) ? rad : Math.min(rad * .8, (y1 - y0) * .5), e = Math.max(y1 - rh, y0 + .02), gx = outer.reduce((a, p) => a + p[0], 0) / outer.length, gz = outer.reduce((a, p) => a + p[1], 0) / outer.length, n = /pyr|cone/.test(shape) ? 1 : 7;
      wall(outer, y0, e, wcol, type); let pr = outer, py = e; for (let i = 1; i <= n; i++) { const t = i / n * Math.PI / 2, s = n === 1 ? 0 : Math.cos(t), y = e + (y1 - e) * (n === 1 ? 1 : Math.sin(t)), nr = outer.map(p => [gx + (p[0] - gx) * s, gz + (p[1] - gz) * s]); for (let j = 0; j < outer.length; j++) { const q = (j + 1) % outer.length, A = [pr[j][0], py, pr[j][1]], C = [pr[q][0], py, pr[q][1]]; if (s < .01) tri(A, [gx, y, gz], C, roofc, 4, true); else quad(A, [nr[j][0], y, nr[j][1]], [nr[q][0], y, nr[q][1]], C, roofc, 4, true); } pr = nr; py = y; }
      built = true;
    } else if (shape !== 'flat' && o && !holes.length) {
      const wd = o.b1 - o.b0, tagged = b.h !== undefined, rh = b.roofH ? b.roofH * .1 : Math.min(wd * (holy ? .55 : .32), holy ? 1.2 : .5), e = Math.max(tagged ? y1 - rh * .7 : y1, y0 + .15), W = (s, t, y) => [s * o.ux - t * o.uz, y, s * o.uz + t * o.ux];
      if (area / o.A > .86 && !/hipped/.test(shape)) {
        wall(outer, y0, e, wcol, type); const ov = .04, m = (o.b0 + o.b1) / 2, ye = e - ov * rh / (wd / 2), a = o.a0 - ov, z = o.a1 + ov, p = o.b0 - ov, q = o.b1 + ov;
        quad(W(a, p, ye), W(a, m, e + rh), W(z, m, e + rh), W(z, p, ye), roofc, 5, true); quad(W(a, q, ye), W(a, m, e + rh), W(z, m, e + rh), W(z, q, ye), roofc, 5, true);
        for (const [s, d] of [[o.a0, 0], [o.a1, 1]]) { const t = [W(s, o.b0, e), W(s, m, e + rh), W(s, o.b1, e)]; if (d) t.reverse(); tri(...t, wcol, 6); }
        // eaves need an underside so the overhang is not see-through
        top = e + rh; built = true; if (R() < .8) { const c = W(o.a0 + (o.a1 - o.a0) * (.2 + R() * .6), m + wd * .12, 0); box(c[0], c[2], e + rh * .4, e + rh + .1, .035, .05, Math.atan2(o.uz, o.ux), css(0, '#8b6455')); }
      } else {
        let d = Math.min(wd * .42, .7), r = null; while (d > .08 && !(r = inset(outer, d))) d *= .78;
        if (r) { const rh2 = Math.min(rh, d * .8); wall(outer, y0, e, wcol, type); for (let i = 0; i < outer.length; i++) { const j = (i + 1) % outer.length; quad([outer[i][0], e, outer[i][1]], [r[i][0], e + rh2, r[i][1]], [r[j][0], e + rh2, r[j][1]], [outer[j][0], e, outer[j][1]], roofc, 5, true); } cap(r, [], e + rh2, roofc, 5); top = e + rh2; built = true; }
      }
    }
    if (!built) {
      wall(outer, y0, y1, wcol, type); for (const q of holes) wall(q, y0, y1, wcol, type);
      const fc = css(b.roofCol, pick(FLAT)), lip = h > 5 && !holes.length && inset(outer, .035);
      if (lip) { const yr = y1 - .07; for (let i = 0; i < outer.length; i++) { const j = (i + 1) % outer.length; quad([outer[i][0], y1, outer[i][1]], [outer[j][0], y1, outer[j][1]], [lip[j][0], y1, lip[j][1]], [lip[i][0], y1, lip[i][1]], wcol, 4, true); } wall(lip.slice().reverse(), yr, y1, wcol, 6); cap(lip, [], yr, fc, 4); } else cap(outer, holes, y1, fc, 4);
      if (m2 > 220 && o && !b.part) { const n = Math.min(6, 1 + m2 / 500 | 0), an = Math.atan2(o.uz, o.ux); for (let i = 0; i < n; i++) { const s = o.a0 + (o.a1 - o.a0) * (.15 + R() * .7), t = o.b0 + (o.b1 - o.b0) * (.2 + R() * .6), x = s * o.ux - t * o.uz, z = s * o.uz + t * o.ux; if (inside([x, z], outer) && !holes.some(q => inside([x, z], q)) && Math.abs(x) < HALF - .5 && Math.abs(z) < HALF - .5) box(x, z, y1 - .07, y1 + .08 + R() * .18, .08 + R() * .18, .08 + R() * .14, an, css(0, pick(['#a9a9a5', '#8b8c8d', '#c3bfb6'])), 4); } }
    }
    onHeight(outer, B, top); done.push({ ...b, B, cx, cz, top });
  }
  const g = new THREE.BufferGeometry(); const add = (n, a, s) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s)); add('position', pos, 3); add('normal', nor, 3); add('color', colr, 3); add('aF', F, 4); add('aD', D, 4);
  return { geo: g, count, list: done };
}

const VH = 'attribute vec4 aF,aD;varying vec4 vF,vD;varying vec3 vN;', VB = `vF=aF;vD=aD;vN=normal;{float dist=aD.w;${GROW}transformed.y=aD.z+(transformed.y-aD.z)*gk-(1.-gt)*.05;}`;
const buildingMat = () => patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85, side: THREE.DoubleSide }), {
  vHead: VH, vBody: VB, fHead: 'varying vec4 vF,vD;varying vec3 vN;float wG=0.;vec3 wE=vec3(0);', color: `
  float ty=floor(vF.w+.5),sd=vF.z;vec2 uv=vF.xy;float px=max(fwidth(uv.x),fwidth(uv.y));float far_=smoothstep(.7,2.6,px);
  float grime=fbm(vP.xz*.9+vP.y)*.24;
  if(ty<2.5){
    float cwT=ty<.5?2.5+sd*1.3:ty<1.5?5.5:1.7,fhT=ty<.5?3.1:3.5;float n=max(1.,floor(vD.x/cwT)),cw=vD.x/n,fl=max(1.,floor((vD.y-.3)/fhT)),ch=vD.y/fl;
    vec2 c=floor(uv/vec2(cw,ch)),f=(fract(uv/vec2(cw,ch))-.5)*vec2(cw,ch);
    vec2 hs=ty<.5?vec2(.5+.22*fract(sd*7.),.72+.18*fract(sd*13.)):ty<1.5?vec2(cw*.47,.85):vec2(cw*.47,ch*.46);float shopf=step(c.y,.5)*step(.45,fract(sd*31.))*step(8.,vD.y);if(ty<.5&&shopf>.5){hs=vec2(cw*.42,ch*.36);}
    vec2 e=smoothstep(hs+px*.5,hs-px*.5,abs(f));float win=e.x*e.y*step(1.6,vD.x);float cov=min(.8,4.*hs.x*hs.y/(cw*ch))*step(1.6,vD.x);win=mix(win,cov,far_);
    vec2 e2=smoothstep(hs+.16+px*.5,hs+.16-px*.5,abs(f));float fr=(e2.x*e2.y-e.x*e.y)*(1.-far_);
    float mull=smoothstep(.07+px*.5,.0,abs(f.x))*(1.-far_)*step(ty,.5);
    float hh=h21(c+floor(sd*977.)),hc=h21(c.yx+floor(sd*353.)+3.);
    diffuseColor.rgb*=1.-grime*.7;diffuseColor.rgb*=mix(.7,1.,smoothstep(0.,3.5,uv.y));
    diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*1.25+.04,fr*step(ty,.5));
    diffuseColor.rgb*=1.-.22*(1.-far_)*smoothstep(.12+px,.0,abs(f.y+ch*.5-.06))*step(ty,.5);
    vec3 gl=mix(vec3(.035,.045,.055),vec3(.09,.12,.14),hh);if(ty>1.5)gl=mix(vec3(.05,.1,.13),vec3(.12,.16,.17),sd);
    diffuseColor.rgb=mix(diffuseColor.rgb,gl,win*(1.-mull*.7));wG=win;
    float on=mix(step(hh,uLit*(shopf>.5?1.7:1.)),uLit,far_);vec3 lc=mix(vec3(1.,.58,.24),vec3(1.,.78,.5),hc);if(ty>.5)lc=mix(lc,vec3(.82,.92,1.),step(.45,hc));
    wE+=win*on*lc*(.55+hc*1.1)*mix(1.,.55,step(.5,ty))*(1.-.35*smoothstep(-.8,.8,f.y));
  }else if(ty<3.5){
    float fh=3.1;vec2 c=vec2(floor(uv.x/4.2),floor(uv.y/fh)),f=vec2(fract(uv.x/4.2)*4.2,fract(uv.y/fh)*fh);float slab=max(smoothstep(.34+px,.34,f.y),smoothstep(.2+px,.2,f.x));slab=max(slab,step(vD.y-.4,uv.y));slab=mix(slab,.2,far_);
    float a=h21(c+floor(sd*91.)),b=h21(c.yx+5.+floor(sd*37.));vec3 room=mix(vec3(.72,.62,.47),vec3(.5,.56,.58),b);room=mix(room,vec3(.66,.36,.28),step(.8,a));float fur=step(f.y,.34+.7+a)*step(.5+b,f.x)*step(f.x,2.2+a*1.5);room=mix(room,room*.4,fur*(1.-far_));room*=.55+.45*smoothstep(0.,2.2,f.y);
    diffuseColor.rgb=mix(room,vec3(.6,.57,.52),slab)*.8;wE+=(1.-slab)*room*vec3(1.,.74,.45)*step(a,uLit*1.4)*1.1;
  }else if(ty<4.5){diffuseColor.rgb*=.86+.28*fbm(vP.xz*5.)-.12*smoothstep(.35,.7,fbm(vP.xz*.8));}
  else if(ty<5.5){float s=fract(uv.y/.55*1.);float t=fract(uv.x/.6);diffuseColor.rgb*=(.8+.3*fbm(vP.xz*2.3+sd*9.))*(1.-.28*(1.-smoothstep(.5,1.2,px))*max(smoothstep(.75,1.,s),smoothstep(.8,1.,t)*.7));}
  else{diffuseColor.rgb*=1.-grime;}
  wE+=diffuseColor.rgb*vec3(1.,.6,.28)*uNight*.5*exp(-uv.y*.16)*step(ty,3.5);
  float sn=smoothstep(.45,.8,vN.y)*uSnow*smoothstep(.2,.5,fbm(vP.xz*1.7)+uSnow*.45);diffuseColor.rgb=mix(diffuseColor.rgb*(1.-.3*uWet*(1.-wG)),vec3(.88,.91,.96),sn);`,
  rough: 'roughnessFactor=mix(mix(.88,.5,uWet*.7*(1.-sn)),.09,wG*(1.-far_*.5));', emit: 'totalEmissiveRadiance+=wE*uNight*1.5;',
}, 'bld');

const groundMat = g => patch(new THREE.MeshStandardMaterial({ map: g.col, roughness: .95 }), {
  uniforms: { uM: { value: g.msk }, uL: { value: g.lit } }, fHead: 'uniform sampler2D uM,uL;vec3 mk;float wtr,snw,pud;', color: `
  mk=texture2D(uM,vMapUv).rgb;wtr=smoothstep(.35,.65,mk.r);float gr=mk.b*(1.-wtr);float pxg=fwidth(vP.x)*10.;
  float n1=fbm(vP.xz*3.),n2=fbm(vP.xz*17.);diffuseColor.rgb*=1.+((n1-.47)*.5+(n2-.47)*.7*smoothstep(1.5,.3,pxg))*mix(.35,1.,gr);
  pud=uWet*mk.g*smoothstep(.42,.6,n1+uWet*.12);diffuseColor.rgb*=1.-.42*uWet*(1.-wtr);
  snw=uSnow*(1.-wtr)*smoothstep(.25,.6,n1*.7+uSnow*.55-mk.g*.55);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.9,.96),snw*.95);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.018,.05,.062)+.03*n1,wtr*.85);`,
  rough: 'roughnessFactor=mix(mix(.95,.42,uWet*(1.-gr*.6)),.05,max(wtr,pud));roughnessFactor=mix(roughnessFactor,.8,snw);',
  normal: `{vec2 p=vP.xz;float a=max(wtr*(1.+length(uWind)*.6),pud*uRain*.6);vec2 t=vec2(uTime*.35,uTime*.27);vec2 d=vec2(vn(p*3.2+t)-vn(p*3.2+t+vec2(.35,0.)),vn(p*3.2-t.yx)-vn(p*3.2-t.yx+vec2(0.,.35)))+.6*vec2(vn(p*8.-t*2.)-vn(p*8.-t*2.+vec2(.3,0.)),vn(p*8.+t*2.)-vn(p*8.+t*2.+vec2(0.,.3)));
  vec2 c=floor(p*2.6),f=fract(p*2.6)-.5;float ph=fract(uTime*1.3+h21(c)*7.);vec2 o=(vec2(h21(c+9.),h21(c+4.))-.5)*.5;float r=length(f-o);d+=uRain*step(.35,h21(c+floor(uTime*1.3+h21(c)*7.)))*normalize(f-o+1e-4)*sin((r-ph*.45)*50.)*smoothstep(.07,.0,abs(r-ph*.45))*(1.-ph)*.9*max(wtr,pud);
  normal=normalize(normal+(viewMatrix*vec4(d.x,0.,d.y,0.)).xyz*a*.55);}`,
  emit: 'float li=texture2D(uL,vMapUv).r;totalEmissiveRadiance+=(diffuseColor.rgb+.015)*vec3(1.,.62,.3)*li*uNight*3.4;',
}, 'gnd');

function slab(at, tex) {
  const n = 180, g = new THREE.BufferGeometry(), p = [], uv = [], ix = [], W = n + 1;
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const x = (i / n - .5) * SIZE, z = (j / n - .5) * SIZE; p.push(x, at(x, z), z); uv.push(i / n, j / n); }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * W + i; ix.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals();
  const top = new THREE.Mesh(g, groundMat(tex)); top.receiveShadow = true;
  const s = [], d = [], si = []; const edge = (f) => { const b = s.length / 3; for (let i = 0; i <= n; i++) { const [x, z] = f((i / n - .5) * SIZE), y = at(x, z); s.push(x, y, z, x, -3, z); d.push(0, y + 3); if (i < n) { const a = b + i * 2; si.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } } };
  edge(t => [t, HALF]); edge(t => [-t, -HALF]); edge(t => [HALF, -t]); edge(t => [-HALF, t]);
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(s, 3)); sg.setAttribute('aDep', new THREE.Float32BufferAttribute(d, 1)); sg.setIndex(si); sg.computeVertexNormals();
  const side = new THREE.Mesh(sg, patch(new THREE.MeshStandardMaterial({ roughness: .95 }), { vHead: 'attribute float aDep;varying float vDep;', vBody: 'vDep=aDep;', fHead: 'varying float vDep;', color: `
    float q=vP.x+vP.z,dd=vDep+(fbm(vec2(q*.5,vP.y*.6))-.45)*.6;vec3 a=vec3(.13,.085,.05),b=vec3(.32,.2,.11),c=vec3(.42,.34,.25),e=vec3(.24,.23,.22);
    vec3 k=mix(a,b,smoothstep(.35,.5,dd));k=mix(k,c,smoothstep(1.2,1.35,dd));k=mix(k,e,smoothstep(2.3,2.45,dd));float st=vn(vec2(q*4.,vP.y*7.));k*=.75+.5*fbm(vec2(q*3.,vP.y*5.));k=mix(k,k*1.7+.03,step(.86,st)*step(.4,dd));k=mix(vec3(.3,.29,.27),k,smoothstep(.03,.06,vDep));diffuseColor.rgb=k;` }, 'side')); side.receiveShadow = true;
  return [top, side];
}

function treeGeo(kind) {
  const R = rng(kind + 5), parts = [], paint = (g, c, fluff) => { g = g.index ? g.toNonIndexed() : g; const n = g.attributes.position.count, a = new Float32Array(n * 3), f = new Float32Array(n).fill(fluff); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.setAttribute('aL', new THREE.BufferAttribute(f, 1)); g.deleteAttribute('uv'); return g; };
  const blob = (r, x, y, z, sy = 1) => { const g = new THREE.IcosahedronGeometry(r, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + .22 * Math.sin(p.getX(i) * 31 + p.getY(i) * 47 + p.getZ(i) * 29 + x * 9); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * sy, p.getZ(i) * k); } g.computeVertexNormals(); const nn = g.attributes.normal; for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(p, i).normalize().lerp(new THREE.Vector3().fromBufferAttribute(nn, i), .35).normalize(); nn.setXYZ(i, v.x, v.y, v.z); } g.translate(x, y, z); return paint(g, [1, 1, 1], 1); };
  parts.push(paint(new THREE.CylinderGeometry(.03, .05, .5, 5).translate(0, .25, 0), [.3, .22, .16], 0));
  if (kind === 1) for (let i = 0; i < 3; i++) parts.push(paint(new THREE.ConeGeometry(.3 - i * .075, .5, 7).translate(0, .4 + i * .26, 0), [1, 1, 1], 1));
  else { parts.push(blob(.3, 0, .66, 0, .95)); for (let i = 0; i < 3; i++) { const a = i * 2.1 + R(); parts.push(blob(.19 + R() * .05, Math.cos(a) * .2, .56 + R() * .22, Math.sin(a) * .2)); } }
  return mergeGeometries(parts);
}
const TV = 'attribute float aL;varying float vL;varying vec3 vO,vWN;', TB = `vL=aL;vO=position;vWN=normal;{vec3 ip=instanceMatrix[3].xyz;float dist=length(ip.xz);${GROW}transformed*=max(gk,.001);transformed.xz+=(uWind*.035+vec2(.006))*sin(uTime*2.2+ip.x*1.7+ip.z*1.1)*transformed.y*transformed.y;}`;
const treeMat = bare => patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 }), { vHead: TV, vBody: TB, fHead: 'varying float vL;varying vec3 vO,vWN;', color: `
  if(vL>.5){float n=vn(vO.xy*23.+vO.z*17.)*.6+vn(vO.zy*47.)*.4;${bare ? 'if(n>.5)discard;' : 'if(n>.83)discard;'}diffuseColor.rgb*=.55+.9*n*smoothstep(.2,.9,vO.y)+.2*vWN.y;}
  float sn=smoothstep(.1,.7,vWN.y)*uSnow*vL;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.88,.91,.96),sn*.85);`, emit: 'totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.6,.3)*uNight*.12*smoothstep(.9,.1,vO.y);' }, 'tree' + bare);

function plantTrees(map, tex, at, hg, ctx) {
  const pts = [], R = rng(21), max = ctx.small ? 1300 : 2600, free = (x, z) => Math.abs(x) < HALF - .25 && Math.abs(z) < HALF - .25 && hg(x, z) < 0 && !'wrx'.includes(tex.maskAt(x, z));
  const put = (x, z, s, w = 0) => { if (pts.length < max && free(x, z)) pts.push([x, z, s * (.75 + R() * .5), w]); };
  for (const p of map.trees) if (Math.abs(p[0]) < HALF - .1 && Math.abs(p[1]) < HALF - .1 && hg(...p) < 0 && pts.length < max) pts.push([p[0], p[1], .75 + R() * .5, 0]);
  for (const r of map.rows) along(r, .75, (x, z) => put(x, z, 1));
  const have = pts.length, dens = { wood: 1.15, park: .3, scrub: .4, farm: .02, grass: .06, yard: .1 }, jobs = [];
  for (const a of map.areas) { const d = dens[a.cls]; if (!d) continue; for (const p of a.polys) { let x0 = HALF, z0 = HALF, x1 = -HALF, z1 = -HALF; for (const v of p.outer) { x0 = Math.min(x0, v[0]); x1 = Math.max(x1, v[0]); z0 = Math.min(z0, v[1]); z1 = Math.max(z1, v[1]); } x0 = Math.max(x0, -HALF); z0 = Math.max(z0, -HALF); x1 = Math.min(x1, HALF); z1 = Math.min(z1, HALF); if (x1 > x0 && z1 > z0) jobs.push({ p, x0, z0, x1, z1, n: (x1 - x0) * (z1 - z0) * d, wood: a.cls === 'wood' }); } }
  const tot = jobs.reduce((a, j) => a + j.n, 0), k = Math.min(1, (max - have) * .85 / (tot || 1));
  for (const j of jobs) for (let i = 0; i < j.n * k; i++) { const x = j.x0 + R() * (j.x1 - j.x0), z = j.z0 + R() * (j.z1 - j.z0); if (inside([x, z], j.p.outer) && !j.p.holes.some(h => inside([x, z], h))) put(x, z, j.wood ? 1.15 : .95, j.wood ? 1 : 0); }
  if (!tex.urban) for (let i = 0; i < 700 * (tot ? .5 : 1); i++) put((R() - .5) * SIZE, (R() - .5) * SIZE, .8);
  if (tex.urban && have < 60) for (const r of map.roads) if (/residential|tertiary|secondary|primary/.test(r.cls) && R() < .55) for (const s of [-1, 1]) along(r.pts, 1.1, (x, z, ux, uz) => put(x - uz * (r.w / 2 + .17) * s, z + ux * (r.w / 2 + .17) * s, .6), .5);
  const north = ctx.lat >= 0, mo = (new Date(ctx.now).getUTCMonth() + (north ? 0 : 6)) % 12, ab = Math.abs(ctx.lat), winter = ab > 34 && (mo === 11 || mo < 2 || (ab > 45 && mo === 2)), fall = ab > 34 && (mo === 9 || mo === 10), spring = ab > 34 && (mo === 3 || mo === 4);
  const lists = [[], []]; pts.forEach(p => lists[(R() < (ab > 55 ? .6 : p[3] ? .35 : .14)) && ab > 28 ? 1 : 0].push(p));
  const dm = new THREE.Object3D(), col = new THREE.Color();
  return lists.map((L, kind) => { if (!L.length) return null; const m = new THREE.InstancedMesh(treeGeo(kind), treeMat(winter && !kind), L.length);
    L.forEach((p, i) => { dm.position.set(p[0], at(p[0], p[1]) - .02, p[1]); dm.rotation.y = R() * 6.3; dm.scale.setScalar(p[2] * (kind ? 1.05 : 1)); dm.scale.y *= .9 + R() * .35; dm.updateMatrix(); m.setMatrixAt(i, dm.matrix);
      const v = R(); if (kind) col.setHSL(.33 + v * .06, .3, .15 + v * .05); else if (winter) col.setHSL(.07, .18, .2 + v * .08); else if (fall) col.setHSL(.04 + v * .12, .65, .3 + R() * .1); else col.setHSL((spring ? .23 : .25) + v * .06, .42, (spring ? .28 : .2) + v * .08); m.setColorAt(i, col); });
    m.castShadow = m.receiveShadow = true; m.customDepthMaterial = depthMat('attribute float aL;varying float vL;varying vec3 vO,vWN;', TB, 'td'); m.frustumCulled = false; return m; }).filter(Boolean);
}

function carGeo() { const c = (g, k) => { const n = g.attributes.position.count, a = new Float32Array(n * 3).fill(k); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }; const cab = new THREE.BoxGeometry(.155, .055, .23), p = cab.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setXYZ(i, p.getX(i) * .8, p.getY(i), p.getZ(i) * .72); return mergeGeometries([c(new THREE.BoxGeometry(.18, .07, .43).translate(0, .06, 0), 1), c(cab.translate(0, .122, -.02), .12), c(new THREE.BoxGeometry(.19, .04, .32).translate(0, .025, 0), .05)]); }
const PAINT = ['#e8e8e6', '#1c1d20', '#8d9196', '#5d6268', '#b3271e', '#25446e', '#d9d4c7', '#3a3d40', '#c9ccd0', '#2f5a4a', '#caa03a'];
const LEFT = /^(gb|ie|au|nz|jp|in|za|th|my|sg|hk|id|ke|cy|mt|lk|pk|bd|np|jm|tz|ug|zw|zm|bw|na|mz|mo)$/;
function traffic(map, at, hg, tex, ctx) {
  const R = rng(5), side = LEFT.test(ctx.cc || '') ? -1 : 1, runs = []; const ends = new Map(), key = p => Math.round(p[0] * 40) + ',' + Math.round(p[1] * 40);
  for (const r of map.roads) if (DRIVE.test(r.cls)) for (const pts of clipLine(r.pts)) { let L = 0; const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); if (L < .5) continue; const q = { pts, cum, L, r }; runs.push(q); pts.forEach((p, i) => { const k = key(p); ends.has(k) || ends.set(k, []); ends.get(k).push([q, cum[i]]); }); }
  const total = runs.reduce((a, r) => a + r.L, 0), n = Math.min(ctx.small ? 60 : 130, total / 7 | 0), dm = new THREE.Object3D(), geo = carGeo(), col = new THREE.Color();
  const mat = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .3, metalness: .35 }), { vHead: 'varying vec3 vO;', vBody: 'vO=position;', fHead: 'varying vec3 vO;', color: 'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.9),uSnow*.5*step(.14,vO.y));', emit: 'float hl=step(.045,vO.y)*step(vO.y,.08)*step(.045,abs(vO.x));totalEmissiveRadiance+=hl*uNight*(step(.21,vO.z)*vec3(6.,5.4,4.)+step(vO.z,-.21)*vec3(3.,.08,.04));' }, 'car');
  // parked
  const park = []; for (const r of map.roads) if (/residential|living|unclassified|tertiary/.test(r.cls) && r.w >= .55) for (const s of [-1, 1]) along(r.pts, .62, (x, z, ux, uz) => { const o = r.w / 2 - .13, X = x - uz * o * s, Z = z + ux * o * s; if (R() < .42 && park.length < 700 && Math.abs(X) < HALF - .3 && Math.abs(Z) < HALF - .3 && hg(X, Z) < 0) park.push([X, Z, Math.atan2(ux, uz) + (R() < .5 ? Math.PI : 0)]); }, .9);
  for (const a of map.areas) if (a.cls === 'parking') for (const p of a.polys) { const e = p.outer, o = obb(e); if (!o) continue; for (let t = o.b0 + .28, k = 0; t < o.b1 - .2; t += k++ % 2 ? .55 : 1.15) for (let s = o.a0 + .15; s < o.a1 - .1; s += .27) { const x = s * o.ux - t * o.uz, z = s * o.uz + t * o.ux; if (R() < .55 && park.length < 1100 && inside([x, z], e) && Math.abs(x) < HALF - .3 && Math.abs(z) < HALF - .3 && hg(x, z) < 0) park.push([x, z, Math.atan2(-o.uz, o.ux)]); } }
  const still = new THREE.InstancedMesh(geo, patch(mat.clone(), { vHead: 'varying vec3 vO;', vBody: `vO=position;{float dist=length(instanceMatrix[3].xz);${GROW}transformed*=max(gk,.001);}`, fHead: 'varying vec3 vO;', color: 'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.9),uSnow*.9*step(.08,vO.y));' }, 'park'), Math.max(1, park.length)); still.count = park.length;
  const seat = (x, z, a, i, m, s = 1) => { dm.position.set(x, at(x, z), z); dm.rotation.set(0, a, 0); dm.scale.setScalar(s); dm.updateMatrix(); m.setMatrixAt(i, dm.matrix); };
  park.forEach((p, i) => { seat(...p, i, still); still.setColorAt(i, col.set(PAINT[R() * PAINT.length | 0])); });
  const mv = new THREE.InstancedMesh(geo, mat, Math.max(1, n)); mv.count = n; mv.frustumCulled = still.frustumCulled = false; mv.castShadow = still.castShadow = mv.receiveShadow = still.receiveShadow = true;
  const spawn = c => { let t = Math.random() * total; c.q = runs.find(r => (t -= r.L) <= 0) || runs[0]; c.d = Math.random() * c.q.L; c.dir = c.q.r.oneway || Math.random() < .5 ? 1 : -1; c.s = 0; return c; };
  const cars = Array.from({ length: n }, (_, i) => { mv.setColorAt(i, col.set(PAINT[R() * PAINT.length | 0])); return spawn({ v: .7 + R() * .5 }); });
  const update = dt => { if (!n) return; for (let i = 0; i < n; i++) { const c = cars[i]; c.s = Math.min(1, c.s + dt * 2); const sp = c.v * (/primary|trunk|motorway/.test(c.q.r.cls) ? 1.5 : 1); c.d += c.dir * sp * dt;
      if (c.d <= 0 || c.d >= c.q.L) { const p = c.d <= 0 ? c.q.pts[0] : c.q.pts.at(-1), op = (ends.get(key(p)) || []).filter(e => e[0] !== c.q); if (op.length && Math.abs(p[0]) < HALF - .05 && Math.abs(p[1]) < HALF - .05) { const [q, d] = op[Math.random() * op.length | 0]; c.q = q; c.d = Math.min(q.L - .001, Math.max(.001, d)); c.dir = q.r.oneway ? 1 : d <= .01 ? 1 : d >= q.L - .01 ? -1 : Math.random() < .5 ? 1 : -1; if (q.r.oneway && d >= q.L - .01) spawn(c); } else spawn(c); }
      const { pts, cum } = c.q; let k = 1; while (k < cum.length - 1 && cum[k] < c.d) k++; const a = pts[k - 1], b = pts[k], L = cum[k] - cum[k - 1] || 1, f = Math.min(1, Math.max(0, (c.d - cum[k - 1]) / L)), ux = (b[0] - a[0]) / L * c.dir, uz = (b[1] - a[1]) / L * c.dir, o = c.q.r.oneway ? 0 : c.q.r.w * .22 * side;
      const an = Math.atan2(ux, uz); let da = an - (c.a ?? an); da = Math.atan2(Math.sin(da), Math.cos(da)); c.a = (c.a ?? an) + da * Math.min(1, dt * 7); const tx = a[0] + (b[0] - a[0]) * f - uz * o, tz = a[1] + (b[1] - a[1]) * f + ux * o, k2 = c.s < .1 ? 1 : Math.min(1, dt * 9); c.x = (c.x ?? tx) + (tx - (c.x ?? tx)) * k2; c.z = (c.z ?? tz) + (tz - (c.z ?? tz)) * k2; seat(c.x, c.z, c.a, i, mv, c.s * U.uGrow.value); } mv.instanceMatrix.needsUpdate = true; };
  return { meshes: [mv, still], update };
}

export function buildCity(map, terrain, ctx) {
  const at = sampler(terrain), tex = paintGround(map, ctx.small), group = new THREE.Group(), G = 700, H = new Float32Array(G * G).fill(-1), s = G / SIZE;
  const hg = (x, z) => { const i = (x + HALF) * s | 0, j = (z + HALF) * s | 0; return x < -HALF || z < -HALF || i >= G || j >= G ? -1 : H[j * G + i]; };
  const b = buildBuildings(map, at, ctx, (r, B, top) => { const i0 = Math.max(0, (B[0] + HALF) * s | 0), i1 = Math.min(G - 1, (B[2] + HALF) * s | 0), j0 = Math.max(0, (B[1] + HALF) * s | 0), j1 = Math.min(G - 1, (B[3] + HALF) * s | 0); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * G + i; if (H[k] < top && inside([(i + .5) / s - HALF, (j + .5) / s - HALF], r)) H[k] = top; } });
  const mesh = new THREE.Mesh(b.geo, buildingMat()); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.customDepthMaterial = depthMat(VH, VB, 'bd'); mesh.customDepthMaterial.side = THREE.DoubleSide;
  const cars = traffic(map, at, hg, tex, ctx), trees = plantTrees(map, tex, at, hg, ctx);
  group.add(...slab(at, tex), mesh, ...trees, ...cars.meshes);
  if (tex.lamps.length) { const lg = mergeGeometries([new THREE.CylinderGeometry(.012, .018, .62, 4).translate(0, .31, 0), new THREE.BoxGeometry(.02, .02, .22).translate(0, .62, .1), new THREE.BoxGeometry(.05, .022, .09).translate(0, .61, .2)]), n = tex.lamps.length, m = new THREE.InstancedMesh(lg, patch(new THREE.MeshStandardMaterial({ color: '#3a3d40', roughness: .6 }), { vHead: 'varying vec3 vO;', vBody: 'vO=position;transformed*=uGrow;', fHead: 'varying vec3 vO;', emit: 'totalEmissiveRadiance+=step(.15,vO.z)*uNight*vec3(9.,5.2,2.2);' }, 'lamp'), n), d = new THREE.Object3D(); tex.lamps.forEach(([x, z, dx, dz], i) => { d.position.set(x, at(x, z), z); d.rotation.y = Math.atan2(dx, dz); d.updateMatrix(); m.setMatrixAt(i, d.matrix); }); m.frustumCulled = false; group.add(m); }
  const top = (x, z) => Math.max(Math.abs(x) <= HALF && Math.abs(z) <= HALF ? at(x, z) : -5.2, hg(x, z));
  return { group, at, top, count: b.count, list: b.list, trees: trees.reduce((a, t) => a + t.count, 0), update: cars.update, relief: terrain.max,
    dispose() { group.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); o.dispose?.(); } }); tex.col.dispose(); tex.msk.dispose(); tex.lit.dispose(); } };
}
