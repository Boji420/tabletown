// The city itself, from Overture Maps: static files on S3 that the browser reads directly, no busy servers in between.
import { PMTiles } from 'pmtiles';
import { VectorTile } from '@mapbox/vector-tile';
import * as PB from 'pbf';
import { SIZE, HALF, inside } from './data.js';
const Pbf = PB.default || PB.PbfReader, ROOT = 'https://overturemaps-extras-us-west-2.s3.amazonaws.com/', M = .1;
let rel; const release = () => rel ??= fetch(ROOT + '?list-type=2&prefix=tiles/&delimiter=/').then(r => r.text()).then(t => { const v = [...t.matchAll(/<Prefix>(tiles\/[^<]+\/)<\/Prefix>/g)].map(m => m[1]).sort(); if (!v.length) throw new Error('no release'); return v.at(-1); }).catch(e => { rel = null; throw e; });
const arch = {}, open = async n => arch[n] ??= new PMTiles(ROOT + await release() + n + '.pmtiles');
const js = s => { try { return typeof s === 'string' ? JSON.parse(s) : s || []; } catch { return []; } };
const area = r => { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };

async function features(name, lat, lon, half, f) { // calls f(layer, props, rings in slab units, type)
  const pm = await open(name), z = (await pm.getHeader()).maxZoom, N = 2 ** z, k = 40075016.7 * Math.cos(lat * Math.PI / 180) / N * M, X = (lon + 180) / 360 * N, Y = (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * N, r = half / k, jobs = [];
  for (let x = Math.floor(X - r); x <= Math.floor(X + r); x++) for (let y = Math.floor(Y - r); y <= Math.floor(Y + r); y++) jobs.push(pm.getZxy(z, x, y).then(t => { if (!t) return; const vt = new VectorTile(new Pbf(new Uint8Array(t.data)));
    for (const l in vt.layers) { const L = vt.layers[l]; for (let i = 0; i < L.length; i++) { const ft = L.feature(i); let cut = false; const g = ft.loadGeometry().map(q => q.map(p => { if (p.x < 0 || p.y < 0 || p.x > L.extent || p.y > L.extent) cut = true; return [(x + p.x / L.extent - X) * k, (y + p.y / L.extent - Y) * k]; })); if (g.some(q => q.some(p => Math.abs(p[0]) < half && Math.abs(p[1]) < half)) || (ft.type === 3 && g.some(q => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const p of q) { a = Math.min(a, p[0]); c = Math.max(c, p[0]); b = Math.min(b, p[1]); d = Math.max(d, p[1]); } return a < half && c > -half && b < half && d > -half; }))) f(l, ft.properties, g, ft.type, cut); } } }));
  await Promise.all(jobs);
}
const polys = g => { const out = []; for (const r of g) if (area(r) > 0 || !out.length) out.push({ outer: r, holes: [] }); else out.at(-1).holes.push(r); return out; };
const W = { motorway: 15, trunk: 13, primary: 12.5, secondary: 11, tertiary: 9, residential: 6.5, unclassified: 6.5, living_street: 6, service: 4, unknown: 4, pedestrian: 8, footway: 2, path: 1.6, cycleway: 2.2, steps: 2.4, track: 3 };
const USE = { park: 'park', garden: 'park', cemetery: 'park', grave_yard: 'park', dog_park: 'park', grass: 'grass', meadow: 'grass', village_green: 'grass', recreation_ground: 'grass', recreation_grass: 'grass', flowerbed: 'grass', golf_course: 'grass', fairway: 'grass', green: 'grass', farmland: 'farm', orchard: 'farm', vineyard: 'farm', allotments: 'farm', forest: 'wood', wood: 'wood', scrub: 'scrub', heath: 'scrub', shrub: 'scrub', beach: 'sand', sand: 'sand', bare_rock: 'rock', pitch: 'pitch', track: 'court', playground: 'court', plaza: 'plaza', pedestrian: 'plaza', residential: 'yard', retail: 'paved', commercial: 'paved', industrial: 'paved', railway: 'paved', grassland: 'grass' };

export async function fetchOverture(lat, lon, half = HALF) {
  const o = { buildings: [], roads: [], rails: [], areas: [], streams: [], trees: [], rows: [], pois: [], coast: [], crossings: [], source: 'overture' }, seen = new Map(), H = half + 2;
  const jobs = [features('buildings', lat, lon, H, (l, p, g, t, cut) => {
    if (t !== 3 || p.is_underground === true) return; const part = l === 'building_part', key = p.id || Math.random();
    for (const q of polys(g)) { const b = { ...q, part, h: p.height, minH: p.min_height || (p.min_floor || 0) * 3.1 || 0, lv: p.num_floors, kind: p.class || { religious: 'church', outbuilding: 'shed', industrial: 'industrial', commercial: 'commercial' }[p.subtype] || p.subtype || 'yes', shape: p.roof_shape, roofH: p.roof_height, col: p.facade_color, roofCol: p.roof_color, name: p['@name'], cut };
      if (b.h === undefined && b.lv) b.h = b.lv * 3.05 + .8; const old = seen.get(key); // the same house can appear in two neighbouring tiles
      if (old && (old.cut || cut)) { if (!cut) { Object.assign(old, b); return; } if (!old.cut) return; if (Math.abs(area(old.outer)) >= Math.abs(area(b.outer)) * 3) return; old.split = b.split = true; } seen.set(key, b); o.buildings.push(b); }
  }), features('transportation', lat, lon, H, (l, p, g, t) => {
    if (l !== 'segment' || t !== 2) return; const flags = js(p.road_flags || p.rail_flags), whole = f => flags.some(v => v.values?.includes(f) && !v.between), under = js(p.level_rules).some(v => v.value < 0 && !v.between);
    if (whole('is_tunnel') || whole('is_under_construction') || under) return;
    if (p.subtype === 'rail') { if (/subway|monorail|funicular/.test(p.class)) return; for (const pts of g) o.rails.push({ pts, tram: p.class === 'tram' }); return; } if (p.subtype !== 'road') return;
    if (p.subclass === 'crosswalk' || p.subclass === 'sidewalk' && 0) return; const c = p.class || 'unknown', wr = js(p.width_rules).find(v => v.value)?.value, w = Math.min(32, wr || (p.subclass === 'link' ? 6.5 : p.subclass === 'parking_aisle' || p.subclass === 'driveway' ? 3.2 : p.subclass === 'alley' ? 3 : W[c] ?? 4)), oneway = js(p.access_restrictions).some(a => a.access_type === 'denied' && a.when?.heading === 'backward' && !a.when.mode);
    for (const pts of g) o.roads.push({ pts, w: w * M, cls: c === 'unknown' ? 'service' : c, name: p['@name'], bridge: whole('is_bridge'), oneway: oneway || c === 'motorway' });
  }), features('base', lat, lon, H, (l, p, g, t) => {
    if (l === 'water') { if (t === 3 && !(p.level < 0)) o.areas.push({ cls: /pool|fountain/.test(p.class) ? 'pool' : 'water', polys: polys(g) }); else if (t === 2 && !/tunnel|culvert/.test(p.source_tags || '')) for (const pts of g) o.streams.push({ pts, w: (p.class === 'river' ? 14 : p.class === 'canal' ? 9 : 2.5) * M }); return; }
    if (l === 'infrastructure') { if (t === 1 && p.class === 'crossing') g.forEach(q => o.crossings.push(q[0])); if (t === 3 && p.class === 'parking' && !(p.level < 0) && !/underground/.test(p.source_tags || '')) o.areas.push({ cls: 'parking', polys: polys(g) }); if (t === 3 && p.subtype === 'pedestrian') o.areas.push({ cls: 'plaza', polys: polys(g) }); return; }
    if (l === 'land' && t === 1 && p.class === 'tree') return void g.forEach(q => o.trees.push(q[0])); if (l === 'land' && t === 2 && p.class === 'tree_row') return void g.forEach(q => o.rows.push(q));
    if ((l === 'land' || l === 'land_use') && t === 3) { let cls = USE[p.class]; if (cls === 'pitch' && !/soccer|football|cricket|rugby/.test(p.source_tags || '')) cls = 'court'; if (cls) o.areas.push({ cls, polys: polys(g) }); }
  })];
  const opt = half > HALF ? Promise.resolve() : features('places', lat, lon, HALF, (l, p, g, t) => { if (t !== 1 || !p['@name'] || !(p.confidence > .55) || p.operating_status && p.operating_status !== 'open') return; const n = p['@name'].trim(); if (n.length > 2 && n.length < 46) o.pois.push({ p: g[0][0], name: n, kind: (p.basic_category || '').replace(/_/g, ' '), sure: p.confidence }); }).catch(e => console.warn('places', e));
  await Promise.all(jobs); await Promise.race([opt, new Promise(r => setTimeout(r, 4000))]); return o;
}

// The middle of town as mappers placed it. Plain city lists can be a kilometre off.
export async function cityCentre(c) {
  const pm = await open('divisions'), z = (await pm.getHeader()).maxZoom, N = 2 ** z, X = (c.lon + 180) / 360 * N, Y = (1 - Math.asinh(Math.tan(c.lat * Math.PI / 180)) / Math.PI) / 2 * N, near = .7; let best = null; const jobs = [];
  for (let x = Math.floor(X - near); x <= Math.floor(X + near); x++) for (let y = Math.floor(Y - near); y <= Math.floor(Y + near); y++) jobs.push(pm.getZxy(z, x, y).then(t => { if (!t) return; const L = new VectorTile(new Pbf(new Uint8Array(t.data))).layers.division; if (!L) return;
    for (let i = 0; i < L.length; i++) { const f = L.feature(i), p = f.properties; if (p.subtype !== 'locality' || f.type !== 1) continue; const g = f.toGeoJSON(x, y, z).geometry.coordinates, km = Math.hypot((g[0] - c.lon) * Math.cos(c.lat * Math.PI / 180), g[1] - c.lat) * 111; if (km > 9) continue; const s = Math.log10((p.population || 300) + 1) - km * .22 + (p['@name'] === c.name ? 1 : 0); if (!best || s > best.s) best = { s, lon: g[0], lat: g[1], pop: p.population || 0 }; } }));
  await Promise.all(jobs); return best && best.pop > 3000 ? { ...c, lat: best.lat, lon: best.lon } : c;
}
