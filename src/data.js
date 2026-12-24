// Everything that comes from the outside world: search, map, terrain, weather.
export const SIZE = 120;         // slab edge: 1 unit = 10 real metres, so 1.2 km across
export const K = SIZE / 70;      // the desk around it was laid out for a 70 unit slab and scales along
export const DESK = -5.2 * K;
export const HALF = SIZE / 2;
const M = 0.1;                   // metres -> units

const get = async (url, ms = 15000, opt = {}) => {
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  try { const r = await fetch(url, { ...opt, signal: c.signal }); if (!r.ok) throw new Error(r.status + ' ' + url); return r; }
  finally { clearTimeout(t); }
};
const wait = ms => new Promise(r => setTimeout(r, ms));

/* ---------- search ---------- */
let cityList; const fold = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const land = (() => { try { const d = new Intl.DisplayNames(['en'], { type: 'region' }); return c => d.of(c); } catch { return c => c; } })();
export const cities = () => cityList ??= get('/assets/cities.txt', 20000).then(r => r.text()).then(t => t.split('\n').map(l => { const [name, cc, lat, lon, k] = l.split('|'); return { name, cc: cc.toLowerCase(), lat: +lat, lon: +lon, k: +k, f: fold(name) }; })).catch(e => { cityList = null; throw e; });
const asPlace = c => ({ name: c.name, sub: land(c.cc.toUpperCase()), lat: c.lat, lon: c.lon, cc: c.cc, city: true });
export async function findCities(q, n = 6) { // biggest first, "paris us" and "paris, united states" both work
  const [a, ...rest] = q.split(','), f = fold(a), extra = fold(rest.join(' ')), L = await cities(), out = []; if (!f || /\d/.test(f)) return [];
  const inLand = (c, e) => !e || c.cc === e || fold(land(c.cc.toUpperCase())).startsWith(e);
  for (const c of L) if (c.f.startsWith(f) && inLand(c, extra)) out.push(c); if (!out.length && f.includes(' ')) { const i = f.lastIndexOf(' '), h = f.slice(0, i), e = f.slice(i + 1); for (const c of L) if (c.f === h && inLand(c, e)) out.push(c); }
  if (out.length < n) for (const c of L) if (!c.f.startsWith(f) && c.f.includes(' ' + f) && inLand(c, extra)) out.push(c);
  return out.sort((x, y) => (y.f === f) - (x.f === f) || y.k - x.k).slice(0, n).map(asPlace);
}
export async function randomCity() { const L = (await cities()).filter(c => c.k >= 150); return asPlace(L[Math.random() * L.length | 0]); }
export async function searchPlaces(q, final) {
  const m = q.match(/^\s*(-?\d+(?:\.\d+)?)[,\s]+(-?\d+(?:\.\d+)?)\s*$/);
  if (m && Math.abs(+m[1]) <= 85 && Math.abs(+m[2]) <= 180) return [{ name: `${(+m[1]).toFixed(4)}, ${(+m[2]).toFixed(4)}`, sub: 'Coordinates', lat: +m[1], lon: +m[2] }];
  try {
    const j = await (await get(`https://photon.komoot.io/api/?limit=6&q=${encodeURIComponent(q)}`, 4500)).json();
    const out = j.features.map(f => {
      const p = f.properties, [lon, lat] = f.geometry.coordinates;
      const street = p.street ? p.street + (p.housenumber ? ' ' + p.housenumber : '') : '';
      const name = p.name || street || p.city || p.country;
      const sub = [p.name && street, p.city !== name && p.city, p.state, p.country].filter((x, i, a) => x && a.indexOf(x) === i).slice(0, 3).join(', ');
      return { name, sub, lat, lon, cc: (p.countrycode || '').toLowerCase() };
    });
    if (out.length || !final) return out;
  } catch (e) { console.warn('photon', e); if (!final) return null; }
  const j = await (await get(`https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=5&q=${encodeURIComponent(q)}`, 9000)).json();
  return j.map(r => { const s = r.display_name.split(', '); return { name: r.name || s.slice(0, 2).join(' '), sub: s.slice(1, 4).join(', '), lat: +r.lat, lon: +r.lon, cc: r.address?.country_code }; });
}

/* ---------- weather ---------- */
export async function fetchWeather(lat, lon) {
  try { return await askWeather(lat, lon, `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&current=${CUR}&wind_speed_unit=ms&timezone=auto`); }
  catch { return askWeather(lat, lon, `/api/weather?lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}`); }
}
const CUR = 'temperature_2m,weather_code,cloud_cover,rain,showers,snowfall,wind_speed_10m,wind_direction_10m,snow_depth,visibility';
async function askWeather(lat, lon, url) {
  const j = await (await get(url, 9000)).json();
  const c = j.current;
  return { ...fromCode(c.weather_code), temp: c.temperature_2m, cloud: Math.max(c.cloud_cover / 100, fromCode(c.weather_code).cloudMin), wind: c.wind_speed_10m, windDir: c.wind_direction_10m,
    depth: c.snow_depth || 0, offset: j.utc_offset_seconds, live: true };
}
export function fromCode(c) {
  const w = { code: c, rain: 0, snow: 0, fog: 0, thunder: false, cloudMin: 0, label: 'Clear sky' };
  const set = (label, o) => Object.assign(w, { label }, o);
  if (c === 1) set('Mostly clear', {}); else if (c === 2) set('Partly cloudy', { cloudMin: .35 }); else if (c === 3) set('Overcast', { cloudMin: .85 });
  else if (c === 45 || c === 48) set('Fog', { fog: 1, cloudMin: .3 });
  else if (c >= 51 && c <= 57) set('Drizzle', { rain: .3, cloudMin: .7, fog: .12 });
  else if (c >= 61 && c <= 67) set(['Light rain', 'Rain', 'Heavy rain'][c >= 65 ? 2 : c >= 63 ? 1 : 0], { rain: c >= 65 ? 1 : c >= 63 ? .7 : .45, cloudMin: .8, fog: .1 });
  else if (c >= 71 && c <= 77) set(['Light snow', 'Snow', 'Heavy snow'][c >= 75 && c < 77 ? 2 : c === 73 ? 1 : 0], { snow: c === 75 ? 1 : c === 73 ? .7 : .45, cloudMin: .8, fog: .15 });
  else if (c >= 80 && c <= 82) set(c === 82 ? 'Heavy showers' : 'Showers', { rain: c === 82 ? 1 : .6, cloudMin: .6 });
  else if (c === 85 || c === 86) set('Snow showers', { snow: .8, cloudMin: .7, fog: .1 });
  else if (c >= 95) set('Thunderstorm', { rain: 1, thunder: true, cloudMin: .95, fog: .1 });
  return w;
}

/* ---------- sun (NOAA approximation) ---------- */
export function sunPosition(ms, lat, lon) {
  const r = Math.PI / 180, d = ms / 864e5 - 10957.5, g = (357.529 + .98560028 * d) * r, q = 280.459 + .98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * r, e = (23.439 - 3.6e-7 * d) * r;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24, h = (gmst * 15 + lon) * r - ra, la = lat * r;
  const alt = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(h));
  const az = Math.atan2(-Math.sin(h), Math.tan(dec) * Math.cos(la) - Math.sin(la) * Math.cos(h));
  return { alt, az };
}

/* ---------- terrain ---------- */
const TN = 96;
export async function fetchTerrain(lat, lon) {
  const g = new Float32Array((TN + 1) ** 2), flat = { g, max: 0, lo: 0, s: 1 };
  try {
    const z = 14, n = 2 ** z, k = Math.cos(lat * Math.PI / 180);
    const tx = l => (l + 180) / 360 * n, ty = l => (1 - Math.asinh(Math.tan(l * Math.PI / 180)) / Math.PI) / 2 * n;
    const tiles = {}, px = new Float32Array(g.length);
    const at = async (x, y) => {
      const key = x + '/' + y;
      return tiles[key] ??= (async () => {
        const b = await (await get(`/terrain/${z}/${x}/${y}.png`, 9000)).blob(), im = await createImageBitmap(b, { colorSpaceConversion: 'none' });
        const c = new OffscreenCanvas(256, 256).getContext('2d', { willReadFrequently: true }); c.drawImage(im, 0, 0);
        return c.getImageData(0, 0, 256, 256).data;
      })();
    };
    for (let j = 0; j <= TN; j++) for (let i = 0; i <= TN; i++) {
      const X = (i / TN - .5) * SIZE / M, Z = (j / TN - .5) * SIZE / M;
      const fx = tx(lon + X / (111320 * k)), fy = ty(lat - Z / 110574), d = await at(Math.floor(fx), Math.floor(fy));
      const s = (a, b) => { const o = (Math.min(255, b) * 256 + Math.min(255, a)) * 4; return d[o] * 256 + d[o + 1] + d[o + 2] / 256 - 32768; };
      const u = (fx % 1) * 256 - .5, v = (fy % 1) * 256 - .5, a = Math.max(0, Math.floor(u)), b = Math.max(0, Math.floor(v)), fu = Math.max(0, u - a), fv = Math.max(0, v - b);
      px[j * (TN + 1) + i] = (s(a, b) * (1 - fu) + s(a + 1, b) * fu) * (1 - fv) + (s(a, b + 1) * (1 - fu) + s(a + 1, b + 1) * fu) * fv;
    }
    // smooth away rooftops that leak into the elevation model
    let A = px, B = g; const W = TN + 1;
    for (let p = 0; p < 7; p++) {
      for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { let s = 0, c = 0;
        for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) { const a = i + x, b = j + y; if (a >= 0 && b >= 0 && a < W && b < W) { s += A[b * W + a]; c++; } } B[j * W + i] = s / c; }
      [A, B] = [B, A];
    }
    let lo = 1e9, hi = -1e9; for (const v of A) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    if (!isFinite(lo)) return flat;
    const relief = (hi - lo) * M, s = relief > 26 ? 26 / relief : relief < .4 ? 0 : 1; // keep mountains on the desk, ignore noise on plains
    for (let i = 0; i < A.length; i++) A[i] = (A[i] - lo) * M * s;
    return { g: A, max: relief * s, lo, s };
  } catch (e) { console.warn('terrain', e); return { g: new Float32Array((TN + 1) ** 2), max: 0, lo: 0, s: 1 }; }
}
// raw elevation in metres over a much wider square, for the land beyond the model
export async function elevation(lat, lon, half, N, z, blur) {
  const n = 2 ** z, k = Math.cos(lat * Math.PI / 180), W = N + 1, tiles = {}, tx = l => (l + 180) / 360 * n, ty = l => (1 - Math.asinh(Math.tan(l * Math.PI / 180)) / Math.PI) / 2 * n;
  const tile = (x, y) => tiles[x + '/' + y] ??= get(`/terrain/${z}/${x}/${y}.png`, 12000).then(r => r.blob()).then(b => createImageBitmap(b, { colorSpaceConversion: 'none' })).then(im => { const c = new OffscreenCanvas(256, 256).getContext('2d', { willReadFrequently: true }); c.drawImage(im, 0, 0); return c.getImageData(0, 0, 256, 256).data; }).catch(() => null);
  let A = new Float32Array(W * W), B = new Float32Array(W * W); const pos = []; for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const X = (i / N * 2 - 1) * half * 10, Z = (j / N * 2 - 1) * half * 10, fx = tx(lon + X / (111320 * k)), fy = ty(lat - Z / 110574); pos.push(fx, fy); tile(Math.floor(fx), Math.floor(fy)); }
  const got = {}; for (const q in tiles) got[q] = await tiles[q]; for (let i = 0; i < W * W; i++) { const fx = pos[i * 2], fy = pos[i * 2 + 1], d = got[Math.floor(fx) + '/' + Math.floor(fy)]; if (!d) continue; const o = (Math.floor(fy % 1 * 256) * 256 + Math.floor(fx % 1 * 256)) * 4; A[i] = Math.max(-5, d[o] * 256 + d[o + 1] + d[o + 2] / 256 - 32768); }
  for (let p = 0; p < blur; p++) { for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { let s = 0, c = 0; for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) { const a = i + x, b = j + y; if (a >= 0 && b >= 0 && a < W && b < W) { s += A[b * W + a]; c++; } } B[j * W + i] = s / c; } [A, B] = [B, A]; }
  return (x, z_) => { const u = Math.min(N - .001, Math.max(0, (x / half + 1) / 2 * N)), v = Math.min(N - .001, Math.max(0, (z_ / half + 1) / 2 * N)), i = u | 0, j = v | 0, a = u - i, b = v - j; return (A[j * W + i] * (1 - a) + A[j * W + i + 1] * a) * (1 - b) + (A[(j + 1) * W + i] * (1 - a) + A[(j + 1) * W + i + 1] * a) * b; };
}
export const sampler = t => (x, z) => {
  const u = Math.min(TN - .001, Math.max(0, (x / SIZE + .5) * TN)), v = Math.min(TN - .001, Math.max(0, (z / SIZE + .5) * TN));
  const i = u | 0, j = v | 0, a = u - i, b = v - j, W = TN + 1, g = t.g;
  return (g[j * W + i] * (1 - a) + g[j * W + i + 1] * a) * (1 - b) + (g[(j + 1) * W + i] * (1 - a) + g[(j + 1) * W + i + 1] * a) * b;
};

/* ---------- map ---------- */
export function overpassQuery(lat, lon) {
  const dy = (SIZE / M / 2 + 15) / 110574, dx = (SIZE / M / 2 + 15) / (111320 * Math.cos(lat * Math.PI / 180));
  const b = [lat - dy, lon - dx, lat + dy, lon + dx].map(v => v.toFixed(5)).join(',');
  return `[out:json][timeout:25][bbox:${b}];(way[building];rel[building][type=multipolygon];way["building:part"];rel["building:part"][type=multipolygon];way[highway];way[railway~"^(rail|tram|light_rail)$"];way[waterway~"^(river|stream|canal)$"];way[natural~"^(water|wood|scrub|grassland|beach|sand|coastline|bare_rock|tree_row|heath)$"];rel[natural~"^(water|wood|beach)$"][type=multipolygon];way[landuse];way[leisure];rel[leisure~"park|garden"][type=multipolygon];way[amenity=parking];node[natural=tree];node[shop][name];node[amenity][name];node[tourism][name];);out geom qt;`;
}
const MIRRORS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];

export async function fetchMap(place) {
  const { lat, lon } = place; try { const m = await Promise.race([import('./overture.js').then(o => o.fetchOverture(lat, lon)), wait(15000).then(() => { throw new Error('overture slow'); })]); if (m.roads.length || m.buildings.length) return m; } catch (e) { console.warn('overture', e); }
  return fetchOSM(place);
}
// real trees and satellite colour; the city still builds without them
export const fetchNature = ({ lat, lon }) => Promise.all(['trees', 'sat'].map(k => get(`/api/${k}?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}&m=${SIZE * 10}`, 13000).then(r => r.json()).catch(e => (console.warn(k, e), null)))).then(([t, s]) => ({ trees: t?.trees, sat: s && { n: s.n, d: Uint8Array.from(atob(s.rgb), c => c.charCodeAt(0)) } }));
async function fetchOSM(place) {
  const { lat, lon } = place, q = overpassQuery(lat, lon);
  if (place.baked) try { return parseOSM(await (await get(place.baked, 8000)).json(), lat, lon); } catch (e) { console.warn('baked', e); }
  const direct = async u => { const j = await (await get(u, 28000, { method: 'POST', body: new URLSearchParams({ data: q }) })).json(); if (!j.elements || (j.remark && !j.elements.length)) throw new Error(j.remark || 'bad answer'); return parseOSM(j, lat, lon); };
  let done = false;
  const later = (ms, f) => wait(ms).then(() => { if (done) throw new Error('not needed'); return f(); });
  // The quick map loads alongside. It steps in if the detailed one is slow; the slow answer still fills our cache for next time.
  const quick = fetchTiles(lat, lon); quick.catch(() => { });
  const r = await Promise.any([
    get(`/api/osm?lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}`, 40000).then(r => r.json()).then(j => parseOSM(j, lat, lon)),
    later(2500, () => direct(MIRRORS[0])), later(6000, () => direct(MIRRORS[1])), wait(9000).then(() => quick)]);
  done = true; return r;
}

const num = s => { const v = parseFloat(String(s ?? '').replace(',', '.')); return isFinite(v) ? (/'|ft/.test(s) ? v * .3048 : v) : undefined; };
const ROADW = { motorway: 15, trunk: 13, primary: 12, secondary: 10.5, tertiary: 9, unclassified: 7, residential: 7, living_street: 6, service: 4, pedestrian: 6, footway: 2, path: 1.6, cycleway: 2.2, steps: 2.4, track: 3, motorway_link: 7, trunk_link: 7, primary_link: 7, secondary_link: 6, tertiary_link: 6, corridor: 0, construction: 5 };
export const DRIVE = /^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street)(_link)?$/;
const empty = () => ({ buildings: [], roads: [], rails: [], areas: [], streams: [], trees: [], rows: [], pois: [], coast: [] });

export function parseOSM(json, lat0, lon0) {
  const o = empty(), kx = 111320 * Math.cos(lat0 * Math.PI / 180) * M, kz = 110574 * M;
  const P = p => [(p.lon - lon0) * kx, (lat0 - p.lat) * kz];
  const closed = r => r.length > 3 && Math.hypot(r[0][0] - r.at(-1)[0], r[0][1] - r.at(-1)[1]) < 1e-4;
  const rings = (mem, role) => { // stitch relation members into closed rings
    const ways = mem.filter(m => m.type === 'way' && m.geometry && (m.role || 'outer') === role).map(m => m.geometry.filter(Boolean).map(P)).filter(w => w.length > 1), out = [];
    const eq = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-4;
    while (ways.length) { let r = ways.pop(), hit = true;
      while (!closed(r) && hit) { hit = false; for (let i = 0; i < ways.length; i++) { const w = ways[i], e = r.at(-1);
        if (eq(w[0], e)) r = r.concat(w.slice(1)); else if (eq(w.at(-1), e)) r = r.concat(w.slice().reverse().slice(1)); else continue; ways.splice(i, 1); hit = true; break; } }
      if (r.length > 3) out.push(r); }
    return out;
  };
  for (const e of json.elements || []) {
    const t = e.tags || {};
    if (e.type === 'node') { const p = P(e); if (t.natural === 'tree') o.trees.push(p); else if (t.name) o.pois.push({ p, name: t.name, kind: (t.shop && t.shop !== 'yes' ? t.shop : t.amenity || t.tourism || 'shop').replace(/_/g, ' ') }); continue; }
    let polys = [], line = null;
    if (e.type === 'way') { if (!e.geometry) continue; line = e.geometry.filter(Boolean).map(P); if (closed(line)) polys = [{ outer: line, holes: [] }]; }
    else { const inn = rings(e.members || [], 'inner'); polys = rings(e.members || [], 'outer').map(outer => ({ outer, holes: inn.filter(h => inside(h[0], outer)) })); }
    const part = t['building:part'] && t['building:part'] !== 'no';
    if ((t.building && t.building !== 'no') || part) {
      if (t.location === 'underground' || num(t.layer) < 0) continue;
      const lv = num(t['building:levels']), rl = num(t['roof:levels']) || 0, rh = num(t['roof:height']);
      const h = num(t.height) ?? num(t['building:height']) ?? (lv !== undefined ? lv * 3.2 + (rh ?? rl * 2.6) + .6 : undefined);
      const minH = num(t.min_height) ?? (num(t['building:min_level']) || 0) * 3.2;
      const addr = t['addr:street'] ? `${t['addr:housenumber'] || ''} ${t['addr:street']}`.trim() : '';
      for (const p of polys) o.buildings.push({ ...p, h, minH, lv, part: !!part, kind: t.building || t['building:part'], shape: t['roof:shape'], roofH: rh, col: t['building:colour'], roofCol: t['roof:colour'], name: t.name, addr, shop: !!t.shop });
      continue;
    }
    if (t.highway && line) {
      if (t.area === 'yes' || t.highway === 'platform') { if (polys.length) o.areas.push({ cls: 'plaza', polys }); continue; }
      if (t.tunnel === 'yes' || t.tunnel === 'building_passage' || num(t.layer) < 0 || t.indoor === 'yes') continue;
      const lanes = num(t.lanes), w = num(t.width) || (lanes && DRIVE.test(t.highway) ? Math.max(lanes * 3.1 + .6, 5) : ROADW[t.highway] ?? 0);
      if (w) o.roads.push({ pts: line, w: Math.min(w, 32) * M, cls: t.highway, name: t.name, bridge: !!t.bridge && t.bridge !== 'no', oneway: t.oneway === 'yes' || t.junction === 'roundabout' || /motorway/.test(t.highway) });
    } else if (t.railway && line) { if (!t.tunnel && !(num(t.layer) < 0)) o.rails.push({ pts: line, tram: t.railway === 'tram' }); }
    else if (t.natural === 'coastline') o.coast.push(line);
    else if (t.natural === 'tree_row') o.rows.push(line);
    else if (t.waterway && line && !polys.length) { if (!t.tunnel) o.streams.push({ pts: line, w: (num(t.width) || (t.waterway === 'river' ? 14 : t.waterway === 'canal' ? 9 : 2.5)) * M }); }
    else { const cls = areaClass(t); if (cls && polys.length) o.areas.push({ cls, polys }); }
  }
  return o;
}
function areaClass(t) {
  if (t.natural === 'water' || t.landuse === 'reservoir' || t.landuse === 'basin' || t.leisure === 'swimming_pool' || t.waterway === 'riverbank') return t.leisure ? 'pool' : 'water';
  if (t.natural === 'wood' || t.landuse === 'forest') return 'wood';
  if (t.leisure === 'park' || t.leisure === 'garden' || t.leisure === 'dog_park') return 'park';
  if (/^(grass|meadow|village_green|recreation_ground|flowerbed|greenfield)$/.test(t.landuse) || t.leisure === 'golf_course' || t.natural === 'grassland') return 'grass';
  if (t.landuse === 'cemetery') return 'park';
  if (t.leisure === 'pitch') return /soccer|football|cricket|rugby/.test(t.sport || '') ? 'pitch' : 'court';
  if (t.leisure === 'playground') return 'court';
  if (/^(farmland|orchard|vineyard|allotments)$/.test(t.landuse)) return 'farm';
  if (t.natural === 'beach' || t.natural === 'sand') return 'sand';
  if (/scrub|heath/.test(t.natural)) return 'scrub';
  if (t.natural === 'bare_rock') return 'rock';
  if (t.amenity === 'parking') return 'parking';
  if (/^(retail|commercial|industrial|construction|railway)$/.test(t.landuse)) return 'paved';
  if (t.landuse === 'residential') return 'yard';
  return null;
}
export function inside(p, r) { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < (r[j][0] - r[i][0]) * (p[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; }

/* fallback: OpenFreeMap vector tiles, when every Overpass server is busy */
async function fetchTiles(lat, lon) {
  const [{ VectorTile }, pbf] = await Promise.all([import('@mapbox/vector-tile'), import('pbf')]), Pbf = pbf.default || pbf.PbfReader;
  const tj = await (await get('https://tiles.openfreemap.org/planet', 9000)).json(), z = 14, n = 2 ** z, o = empty();
  const X = l => (l + 180) / 360 * n, Y = l => (1 - Math.asinh(Math.tan(l * Math.PI / 180)) / Math.PI) / 2 * n;
  const cx = X(lon), cy = Y(lat), s = 40075016.7 * Math.cos(lat * Math.PI / 180) / n * M, r = HALF / s, jobs = [];
  for (let x = Math.floor(cx - r); x <= Math.floor(cx + r); x++) for (let y = Math.floor(cy - r); y <= Math.floor(cy + r); y++) jobs.push((async () => {
    const vt = new VectorTile(new Pbf(new Uint8Array(await (await get(tj.tiles[0].replace('{z}', z).replace('{x}', x).replace('{y}', y))).arrayBuffer())));
    const each = (l, f) => { const L = vt.layers[l]; if (L) for (let i = 0; i < L.length; i++) { const ft = L.feature(i); f(ft.properties, ft.loadGeometry().map(g => g.map(p => [(x + p.x / L.extent - cx) * s, (y + p.y / L.extent - cy) * s])), ft.type); } };
    const area = r => r.reduce((a, p, i) => { const q = r[(i + 1) % r.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0);
    const polys = g => { const out = []; for (const r of g) if (area(r) > 0 || !out.length) out.push({ outer: r, holes: [] }); else out.at(-1).holes.push(r); return out; };
    each('water', (p, g, t) => t === 3 && o.areas.push({ cls: p.class === 'swimming_pool' ? 'pool' : 'water', polys: polys(g) }));
    each('landcover', (p, g, t) => t === 3 && o.areas.push({ cls: { wood: 'wood', grass: 'grass', farmland: 'farm', sand: 'sand', rock: 'rock' }[p.class] || 'grass', polys: polys(g) }));
    each('landuse', (p, g, t) => { const c = { residential: 'yard', commercial: 'paved', industrial: 'paved', retail: 'paved', cemetery: 'park', pitch: 'pitch', playground: 'court' }[p.class]; if (t === 3 && c) o.areas.push({ cls: c, polys: polys(g) }); });
    each('park', (p, g, t) => t === 3 && o.areas.push({ cls: 'park', polys: polys(g) }));
    each('waterway', (p, g) => p.brunnel !== 'tunnel' && g.forEach(l => o.streams.push({ pts: l, w: p.class === 'river' ? 1 : .3 })));
    each('building', (p, g) => !p.hide_3d && polys(g).forEach(b => o.buildings.push({ ...b, h: p.render_height, minH: p.render_min_height || 0, col: p.colour, kind: 'yes' })));
    const names = []; each('transportation_name', (p, g) => p.name && names.push({ name: p.name, g }));
    names.forEach(q => q.g.forEach(pts => o.roads.push({ pts, w: 0, name: q.name, cls: 'label' })));
    each('transportation', (p, g, t) => { if (t !== 2 || p.brunnel === 'tunnel') return; if (p.class === 'rail' || p.class === 'transit') return g.forEach(pts => o.rails.push({ pts }));
      const c = { minor: 'residential', path: 'footway' }[p.class] || p.class, w = ROADW[c]; if (w) g.forEach(pts => o.roads.push({ pts, w: w * M, cls: c, bridge: p.brunnel === 'bridge', oneway: !!p.oneway })); });
    each('poi', (p, g) => p.name && g[0]?.[0] && o.pois.push({ p: g[0][0], name: p.name, kind: (p.subclass || p.class || '').replace(/_/g, ' ') }));
  })());
  await Promise.all(jobs); return o;
}
