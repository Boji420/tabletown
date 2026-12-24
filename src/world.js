// Everything around the model when it becomes the real world: 4.4 km of city, then satellite landscape to the horizon.
import * as THREE from 'three';
import { HALF, elevation, inside } from './data.js';
import { fetchOverture } from './overture.js';
import { paintGround } from './ground.js';
import { buildBuildings, buildingMat, groundMat, foliage } from './city.js';
import { U, patch, NOISE } from './shade.js';
import { tex as TX } from './assets.js';
export const R1 = 220, R2 = 900, R3 = 5200; // half sizes in units of 10 m
const nap = () => new Promise(r => setTimeout(r, 0)), ss = THREE.MathUtils.smoothstep, clamp = THREE.MathUtils.clamp;
const img = async (u, ms) => { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); try { const r = await fetch(u, { signal: c.signal }); if (!r.ok) throw new Error(u + ' ' + r.status); return await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none' }); } finally { clearTimeout(t); } };

export async function buildWorld(place, terrain, slabAt, ctx, alive) {
  const { lat, lon } = place, k = ctx.small ? .6 : 1, group = new THREE.Group(), q = m => `lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}&m=${m}`, bin = p => p.catch(e => (console.warn('world', e.message || e), null));
  const js = u => fetch(u).then(r => { if (!r.ok) throw new Error(u); return r.json(); });
  const L = Promise.all([elevation(lat, lon, 240, 128, 13, 3), elevation(lat, lon, 940, 150, 11, 1), elevation(lat, lon, R3 + 40, 190, 8, 1)]);
  const near = bin(img(`/api/far?${q(R2 * 20)}&px=${ctx.small ? 800 : 1200}`, 40000)), far = bin(img(`/api/far?${q(R3 * 20)}&px=900`, 40000)), sat = bin(js(`/api/sat?${q(R1 * 20)}`)), wood = bin(js(`/api/trees?${q(R1 * 20)}`)), mapP = bin(fetchOverture(lat, lon, R1));
  const lv = await L, { lo, s } = terrain, h = (g, x, z) => (g(x, z) - lo) * .1 * (s || 1);
  // one continuous height function, so the rings always meet
  const at = (x, z) => { const r = Math.max(Math.abs(x), Math.abs(z)), curve = (x * x + z * z) / 1274200; if (r < HALF) return slabAt(x, z); let v; if (r < 235) { v = h(lv[0], x, z); if (r < HALF + 26) { const e = HALF - .01, f = e / r; v += (slabAt(x * f, z * f) - h(lv[0], x * f, z * f)) * (1 - ss(r, HALF, HALF + 26)); } if (r > 195) v += (h(lv[1], x, z) - v) * ss(r, 195, 235); } else { v = h(lv[1], x, z) ; if (r > 840) v += (h(lv[2], Math.min(R3, Math.max(-R3, x)), Math.min(R3, Math.max(-R3, z))) - v) * ss(r, 840, 930); } return v - curve; };
  const sheet = (r0, r1, n, mat, lift = 0) => { const p = [], uv = [], ix = [], W = n + 1, st = 2 * r1 / n; const xs = Array.from({ length: W }, (_, i) => -r1 + i * st); for (const v of [r0, -r0]) { let b = 0; xs.forEach((x, i) => { if (Math.abs(x - v) < Math.abs(xs[b] - v)) b = i; }); xs[b] = v; }
    for (const z of xs) for (const x of xs) { const q = Math.max(Math.abs(x), Math.abs(z)); p.push(x, at(x, z) - (q < r0 - .01 ? .25 + st * .2 : q < r0 + .01 ? .02 : 0), z); uv.push(x / (2 * r1) + .5, z / (2 * r1) + .5); } for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const cx = (xs[i] + xs[i + 1]) / 2, cz = (xs[j] + xs[j + 1]) / 2; if (Math.max(Math.abs(cx), Math.abs(cz)) < r0 - st) continue; const a = j * W + i; ix.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
    const e = (i, j, I, J) => { const a = j * W + i, b = J * W + I, c = p.length / 3; for (const q of [a, b]) { p.push(p[q * 3], p[q * 3 + 1] - st * .35, p[q * 3 + 2]); uv.push(uv[q * 2], uv[q * 2 + 1]); } ix.push(a, b, c, b, c + 1, c); }; for (let i = 0; i < n; i++) { e(i, 0, i + 1, 0); e(i, n, i + 1, n); e(0, i, 0, i + 1); e(n, i, n, i + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); mat.side = THREE.DoubleSide; const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.frustumCulled = false; group.add(m); return m; };
  const landMat = (im, key) => { const t = new THREE.Texture(im); t.flipY = false; t.anisotropy = 8; t.needsUpdate = true; return patch(new THREE.MeshStandardMaterial({ map: t, roughness: .95 }), { color: `
    vec3 al=sampledDiffuseColor.rgb*.42;float lm=dot(al,vec3(.3,.6,.1));al=mix(vec3(lm),al,1.12);float w_=smoothstep(.055,.03,lm)*step(al.r*1.08,al.b);float n_=fbm(vP.xz*.35)*.6+fbm(vP.xz*2.1)*.4;al*=mix(1.,.62+.8*n_,1.-w_);
    float gv=clamp((al.g*2.-al.r-al.b)/(lm*3.+.01),0.,1.);al*=1.-.18*gv;diffuseColor.rgb=al;float sno=uSnow*smoothstep(.2,.55,n_+uSnow*.4)*(1.-w_);diffuseColor.rgb=mix(diffuseColor.rgb*(1.-.3*uWet),vec3(.84,.88,.94),sno*.92);`, rough: 'roughnessFactor=mix(.95,.12,w_);', emit: 'float tw=step(.93,h21(floor(vP.xz*.55)))*smoothstep(.12,.2,lm)*(1.-gv);totalEmissiveRadiance+=vec3(1.,.62,.3)*tw*uNight*.9;' }, 'land' + key); };
  const plain = new THREE.MeshStandardMaterial({ color: '#5a6040', roughness: 1 });
  const [im2, im3] = await Promise.all([near, far]); if (!alive()) return null; const n2 = im2 || im3 ? null : plain;
  sheet(R1, R2, ctx.small ? 96 : 160, n2 || landMat(im2 || im3, 'a')); await nap(); sheet(R2, R3, ctx.small ? 100 : 170, im3 ? landMat(im3, 'b') : plain); await nap();
  const [st, tr, map] = await Promise.all([sat, wood, mapP]); if (!alive()) return null;
  const G = 1470, cell = 2 * R1 / G, H = new Float32Array(G * G).fill(-1), hg = (x, z) => { const i = (x + R1) / cell | 0, j = (z + R1) / cell | 0; return Math.abs(x) >= R1 || Math.abs(z) >= R1 ? -1 : H[j * G + i]; };
  let tex = null, count = 0;
  if (map) {
    tex = paintGround(map, ctx.small, st && { n: st.n, d: Uint8Array.from(atob(st.rgb), c => c.charCodeAt(0)) }, { size: R1 * 2, lite: true }); await nap(); if (!alive()) return null;
    sheet(HALF, R1, 176, groundMat(tex)); await nap();
    const b = buildBuildings(map, at, { ...ctx, urban: tex.urban, satAt: tex.satAt }, (r, B, top) => { const i0 = Math.max(0, (B[0] + R1) / cell | 0), i1 = Math.min(G - 1, (B[2] + R1) / cell | 0), j0 = Math.max(0, (B[1] + R1) / cell | 0), j1 = Math.min(G - 1, (B[3] + R1) / cell | 0); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const q = j * G + i; if (H[q] < top && inside([(i + .5) * cell - R1, (j + .5) * cell - R1], r)) H[q] = top; } }, { half: R1, hole: HALF, max: ctx.small ? 5000 : 16000 });
    count = b.count; const m = new THREE.Mesh(b.geo, buildingMat()); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; group.add(m); await nap();
  } else sheet(HALF, R1, 100, im2 ? (() => { const t = landMat(im2, 'c'); t.map.repeat.setScalar(R1 / R2); t.map.offset.setScalar(.5 - R1 / R2 / 2); return t; })() : plain);
  // tens of thousands of measured trees as crossed pictures of the Blender models
  if (tr?.trees) { const T = tr.trees, list = [], pick = foliage(ctx), lim = ctx.small ? 9000 : 26000; for (let i = 0; i < T.length && list.length < lim; i += 3) { const x = T[i] / 100, z = T[i + 1] / 100; if (Math.max(Math.abs(x), Math.abs(z)) < HALF || Math.max(Math.abs(x), Math.abs(z)) > R1 || hg(x, z) > 0 || tex?.maskAt(x, z) === 'w' || tex?.maskAt(x, z) === 'r') continue; list.push([x, z, clamp(T[i + 2] / 100 * 1.12, .35, 2.6)]); }
    if (list.length) { const CELL = { tree_round: 0, tree_tall: 1, tree_round_bare: 2, tree_tall_bare: 3, tree_fir: 4, tree_cypress: 5, tree_palm: 6 }, p = [], uv = [], nn = [], ix = []; for (let c = 0; c < 2; c++) { const a = c * Math.PI / 2, x = Math.cos(a) / 2, z = Math.sin(a) / 2, b = p.length / 3; p.push(-x, 0, -z, x, 0, z, x, 1, z, -x, 1, -z); uv.push(0, 1, 1, 1, 1, 0, 0, 0); for (const y of [.2, .2, 1, 1]) nn.push(0, y, 0); ix.push(b, b + 1, b + 2, b, b + 2, b + 3); }
      const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); const cell_ = new Float32Array(list.length);
      const m = new THREE.InstancedMesh(g, patch(new THREE.MeshStandardMaterial({ roughness: .9, side: THREE.DoubleSide }), { uniforms: { uCard: { value: TX.card } }, vHead: 'attribute float aCell;varying vec2 vU;varying float vY;', vBody: 'vU=(uv+vec2(mod(aCell,4.),floor(aCell/4.)))*vec2(.25,.5);vY=position.y;', fHead: 'uniform sampler2D uCard;varying vec2 vU;varying float vY;', color: `vec4 cd=texture2D(uCard,vU);if(cd.a<.4)discard;diffuseColor.rgb*=pow(cd.rgb,vec3(1.7))*1.25*(.45+.75*vY);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.89,.95),uSnow*.55*smoothstep(.3,.9,vY));`, normal: 'normal=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz+vec3(0.,0.,.35));' }, 'card'), list.length), d = new THREE.Object3D(), c = new THREE.Color(); let seed = 7; const R = () => (seed = seed * 16807 % 2147483647) / 2147483647;
      list.forEach((t, i) => { const f = pick(R(), R()); cell_[i] = CELL[f.kind] ?? 0; d.position.set(t[0], at(t[0], t[1]) - .02, t[1]); d.rotation.y = R() * 3.1; d.scale.set(t[2] * (.9 + R() * .3), t[2], t[2] * (.9 + R() * .3)); d.updateMatrix(); m.setMatrixAt(i, d.matrix); m.setColorAt(i, c.copy(f.color)); }); g.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell_, 1)); m.frustumCulled = false; m.receiveShadow = true; group.add(m); } }
  const top = (x, z) => Math.max(at(x, z), hg(x, z)); group.visible = false;
  return { group, at, top, count, dispose() { group.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.map?.dispose(); o.material.dispose(); o.dispose?.(); } }); if (tex) for (const t of [tex.col, tex.msk, tex.lit, tex.ink]) t.dispose(); } };
}
