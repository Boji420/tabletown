import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { K, HALF, DESK, fetchMap, fetchNature, fetchTerrain, fetchWeather, fromCode, searchPlaces, findCities, randomCity, cities, sunPosition } from './data.js';
import { buildCity } from './city.js';
import { paintBlueprint } from './ground.js';
import { makeRoom } from './room.js';
import { makePost } from './post.js';
import { makeSky } from './sky.js';
import { buildWorld } from './world.js';
import { makeCockpit } from './cockpit.js';
import { makeWeather } from './weatherfx.js';
import { makeGame } from './game.js';
import { U } from './shade.js';
import { snd } from './audio.js';
import { loadAssets } from './assets.js';

const $ = id => document.getElementById(id), lerp = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp, ss = THREE.MathUtils.smoothstep, C = (r, g, b) => new THREE.Color(r, g, b);
const touchy = matchMedia('(pointer:coarse)').matches, small = touchy || Math.min(screen.width, screen.height) < 600, calm = matchMedia('(prefers-reduced-motion:reduce)').matches; if (touchy) document.body.classList.add('touch');
const PLACES = [ // first visit, and fallback for the random button
  { name: 'Île de la Cité', sub: 'Paris, France', lat: 48.8546, lon: 2.3474, cc: 'fr' }, { name: 'Lower Manhattan', sub: 'New York, United States', lat: 40.7069, lon: -74.0113, cc: 'us' },
  { name: 'Shibuya Crossing', sub: 'Tokyo, Japan', lat: 35.6595, lon: 139.7005, cc: 'jp' }, { name: 'Alfama', sub: 'Lisbon, Portugal', lat: 38.7118, lon: -9.1300, cc: 'pt' }, { name: 'Russian Hill', sub: 'San Francisco, United States', lat: 37.8021, lon: -122.4187, cc: 'us' }];

let renderer; try { renderer = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: false, powerPreference: 'high-performance' }); } catch { $('loadT').textContent = 'This browser cannot draw 3D. Turn on hardware acceleration or try another browser.'; throw new Error('no webgl'); }
try { await loadAssets(); } catch (e) { $('loadT').textContent = 'The models did not load. Refresh to try again.'; throw e; }
renderer.shadowMap.enabled = true; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, .4, 2400); camera.position.set(-52 * K, 47 * K, 112 * K);
const ctl = new OrbitControls(camera, $('gl')); Object.assign(ctl, { enableDamping: true, dampingFactor: .06, minDistance: 12, maxDistance: 230 * K, minPolarAngle: .12, maxPolarAngle: 1.49, autoRotate: !calm, autoRotateSpeed: .22, zoomSpeed: .8 }); ctl.target.set(0, 0, 3 * K);
const wake = () => { ctl.autoRotate = false; clearTimeout(wake.t); if (!calm) wake.t = setTimeout(() => ctl.autoRotate = true, 25000); }; ctl.addEventListener('start', wake); ctl.addEventListener('change', () => { ctl.target.x = clamp(ctl.target.x, -HALF, HALF); ctl.target.z = clamp(ctl.target.z, -HALF, HALF); ctl.target.y = clamp(ctl.target.y, -3, 14); });
const sun = new THREE.DirectionalLight('#fff', 3); sun.castShadow = true; sun.shadow.mapSize.setScalar(small ? 2048 : 4096); Object.assign(sun.shadow.camera, { left: -104, right: 104, top: 104, bottom: -104, near: 20, far: 620 }); sun.shadow.bias = -.0004; sun.shadow.normalBias = .05; sun.shadow.radius = 2; scene.add(sun, sun.target);
const hemi = new THREE.HemisphereLight('#fff', '#54402e', 1); scene.add(hemi);
const room = makeRoom(scene), sky = makeSky(renderer), post = makePost(renderer, scene, camera, sky), cabin = makeCockpit(small), fx = makeWeather(scene, small), pm = new THREE.PMREMGenerator(renderer);

const freeze = new URLSearchParams(location.search).has('still');
const S = { place: null, map: null, city: null, wx: { ...fromCode(1), temp: null, cloud: .2, wind: 2, windDir: 240, depth: 0, offset: 0 }, live: null, manual: null, forced: null, seq: 0, cur: null };
const wind = new THREE.Vector2();
const nowMs = () => { if (S.manual === null) return Date.now(); const o = S.wx.offset * 1000, d = Math.floor((Date.now() + o) / 864e5) * 864e5; return d + S.manual * 6e4 - o; };
const local = () => new Date(nowMs() + S.wx.offset * 1000);

let envKey = '', envRT = null, real = false, game = null; const tmpV = new THREE.Vector3(); scene.add(sky.dome);
function light(dt, snap) {
  const w = S.wx, k = snap ? 1 : 1 - Math.exp(-dt * 1.6), t = S.cur ??= { cloud: w.cloud, rain: 0, snow: 0, fog: 0, wet: 0, white: 0 };
  t.cloud += (w.cloud - t.cloud) * k; t.rain += (w.rain - t.rain) * k; t.snow += (w.snow - t.snow) * k; t.fog += (w.fog - t.fog) * k; t.wet += ((w.rain ? .55 + w.rain * .45 : 0) - t.wet) * k; t.white += (clamp((w.snow ? .6 + w.snow * .35 : 0) + (w.depth > .005 ? .5 + w.depth * 4 : 0), 0, 1) - t.white) * k;
  const p = S.place || PLACES[0], { alt, az } = sunPosition(nowMs(), p.lat, p.lon), deg = alt * 57.3, day = ss(deg, -7, 6), gold = ss(deg, -6, 3) * (1 - ss(deg, 3, 15)), night = 1 - ss(deg, -8, 2.5), oc = t.cloud, up = deg > -1.8;
  // direction: the sun while it is up, then a moon
  const a = up ? Math.max(alt, .07) : .85, z = up ? az : az + 2.4; sun.position.set(Math.sin(z) * Math.cos(a), Math.sin(a), -Math.cos(z) * Math.cos(a)).multiplyScalar(300);
  const sc = up ? C(1, lerp(.42, .93, ss(deg, -1, 26)), lerp(.14, .82, ss(deg, -1, 32))) : C(.5, .66, 1), si = up ? 6.6 * ss(deg, -1.8, 9) * (1 - .86 * ss(oc, .35, 1)) : 1.05 * ss(-deg, 1.8, 8) * (1 - .45 * oc); sun.color.copy(sc); sun.intensity = si;
  const top = C(.12, .27, .62).lerp(C(.42, .47, .54), oc * .9).multiplyScalar(day * (1 - oc * .35)).add(C(.006, .011, .03)), hor = C(.55, .72, .92).lerp(C(1.1, .62, .4), gold * (1 - oc * .8)).lerp(C(.62, .66, .7), oc * .75).multiplyScalar(day * (1 - oc * .3)).add(C(.02, .022, .045));
  room.sky.uTop.value.copy(top).multiplyScalar(1.5); room.sky.uHor.value.copy(hor).multiplyScalar(1.7); room.sky.uAmb.value = .1 + day * (.62 - oc * .2); room.sky.uLampG.value = night;
  hemi.color.copy(top).lerp(hor, .5).multiplyScalar(1.5); hemi.groundColor.set('#6b5138').multiplyScalar(.15 + day * .7); hemi.intensity = .75 + day * .2 + oc * day * .5;
  room.spot.intensity = night * 460 * K ** 1.1; room.bulbMat.color.setRGB(night * 26 + .5, night * 17 + .45, night * 8 + .4);
  const h = local().getUTCHours() + local().getUTCMinutes() / 60, awake = h >= 17 ? lerp(.5, .3, ss(h, 21, 24)) : h < 6 ? lerp(.3, .1, ss(h, 0, 2.5)) + .22 * ss(h, 4.8, 6) : .4; U.uNight.value = Math.max(night, day * oc * (1 - ss(deg, 4, 22)) * .35); U.uLit.value = awake;
  U.uCloud.value = t.cloud < .08 ? 0 : .42 + t.cloud * .58; U.uRain.value = t.rain; U.uWet.value = t.wet; U.uSnow.value = t.white;
  const wr = (w.windDir + 180) * Math.PI / 180, ws = Math.min(w.wind, 22); U.uWind.value.set(Math.sin(wr), -Math.cos(wr)).multiplyScalar(ws * .32); wind.copy(U.uWind.value).multiplyScalar(.42); if (wind.length() > 2.1) wind.setLength(2.1);
  const c = post.cloud, relief = S.city?.relief || 0; c.uSun.value.copy(sun.position).normalize(); c.uSunC.value.copy(sc).multiplyScalar(up ? si * .3 + day * .22 : si * .35); c.uAmbC.value.copy(top).lerp(hor, .55).multiplyScalar(.8 + oc * .25).add(C(.012, .012, .02).multiplyScalar(night)); c.uBase.value = relief + 15; c.uFog.value = t.fog; c.uFogTop.value = relief + 7;
  c.uDrift.value.addScaledVector(U.uWind.value, -dt * .5 - .0).add(new THREE.Vector2(-.12 * dt, 0));
  fx.set(t.rain < .03 ? 0 : t.rain, t.snow < .03 ? 0 : t.snow, relief + 16.5); fx.light(new THREE.Color().copy(hemi.color).multiplyScalar(.7).add(C(.1, .1, .12)));
  post.fin.uExp.value = lerp(1.12, 1.7, Math.max(night, gold * .7)) * lerp(1, .8, oc * day);
  if (real) { // out of the room: the sky itself is the light source now
    const vis = t.fog > .5 ? 90 : 6800 * (1 - .6 * oc) * (1 - .7 * Math.max(t.rain, t.snow)) / (1 + t.fog * 6), cz = 105 + (1 - oc) * 35 - (w.thunder ? 25 : 0) + relief * .5; post.big.uHaze.value = 3 / vis; post.big.uTh.value = 34 + oc * 30 + (w.thunder ? 40 : 0); c.uBase.value = cz; sky.u.uTurb.value = 1 + oc * 1.2 + t.fog * 6; sky.u.uOver.value = ss(oc, .55, .98); sky.u.uSun.value.set(Math.sin(az) * Math.cos(alt), Math.sin(alt), -Math.cos(az) * Math.cos(alt)); sky.du.uMoon.value.copy(sun.position).normalize(); sky.du.uDisc.value.copy(sc).multiplyScalar(up ? 1 : 0); sky.du.uGround.value.setRGB(.15, .15, .12).multiplyScalar(day * (1 - oc * .5) + .01);
    c.uSunC.value.copy(sc).multiplyScalar(up ? 3.4 * ss(deg, -2, 9) : .05); c.uAmbC.value.copy(top).lerp(hor, .45).multiplyScalar(1.05).add(C(.006, .008, .014)); hemi.intensity = (.35 + oc * day * .55) * (1 - night * .55); room.spot.intensity = 0; if (!up) sun.intensity *= .5; else sun.intensity *= 1.12; post.comp.uDay.value = up ? ss(deg, 2, 14) : 0; fx.set(t.rain < .03 ? 0 : t.rain, t.snow < .03 ? 0 : t.snow, 14); post.fin.uExp.value = lerp(.98, 2.35, Math.max(night, ss(-deg, -4, 5) * .9)) * lerp(1, .95, oc * day); post.fin.uDrop.value = game?.inCockpit ? Math.max(t.rain, t.snow * .35) : 0; U.uNight.value = Math.max(night, day * oc * (1 - ss(deg, 4, 18)) * .3); U.uLit.value *= .72;
    const p = game?.pos; if (p) { fx.around(camera.position, 22, 14); const f = camera.getWorldDirection(tmpV).setY(0).normalize(), q = 172 / sun.shadow.mapSize.x; sun.target.position.set(Math.round((p.x + f.x * 55) / q) * q, relief * .3, Math.round((p.z + f.z * 55) / q) * q); sun.position.normalize().multiplyScalar(300).add(sun.target.position); }
  } else if (sun.target.position.lengthSq() > 0) { sun.target.position.set(0, 0, 0); fx.around(null); post.fin.uDrop.value = 0; }
  if (U.uFlash.value > 0) hemi.intensity += U.uFlash.value * 7;
  const key = [real, deg.toFixed(real ? 1 : 0), oc.toFixed(1), night.toFixed(1), t.fog.toFixed(1)].join(); if (key !== envKey && (!light.busy || snap)) { envKey = key; if (real) sky.bake(); const old = envRT, f = U.uFlash.value; envRT = pm.fromScene(real ? sky.env : room.envScene, .02, .1, 20); scene.environment = envRT.texture; old?.dispose(); light.busy = true; setTimeout(() => light.busy = false, 250); }
  scene.environmentIntensity = real ? .85 : .75 + night * .5;
}

/* ---------- readouts ---------- */
const two = n => String(n).padStart(2, '0');
function readout() { const d = local(), w = S.wx; $('clock').textContent = `${two(d.getUTCHours())}:${two(d.getUTCMinutes())} ${S.manual === null ? 'local time' : ''}`; $('wx').textContent = S.forced === null ? (w.live ? `${Math.round(w.temp)}°, ${w.label.toLowerCase()}, wind ${Math.round(w.wind * 3.6)} km/h` : S.place ? 'live weather unavailable' : '') : w.label; $('hourOut').textContent = `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`; if (S.manual === null) $('hour').value = d.getUTCHours() * 60 + d.getUTCMinutes(); $('skyT').textContent = S.manual === null && S.forced === null ? 'Live' : 'Set by you'; }
const FORCE = { Clear: 0, Cloudy: 2, Overcast: 3, Rain: 63, Storm: 95, Snow: 75, Fog: 45 };
function force(n) { const base = S.live || S.wx; S.forced = n; if (n === null) S.wx = S.live || S.wx; else { const f = fromCode(FORCE[n]); S.wx = { ...base, ...f, depth: 0, cloud: { Clear: .05, Cloudy: .55, Overcast: .95 }[n] ?? Math.max(f.cloudMin, .5), wind: n === 'Storm' ? 13 : n === 'Clear' ? 2 : 5, live: false }; } chips(); readout(); sound(); }
function chips() { $('chips').replaceChildren(...['Live now', ...Object.keys(FORCE)].map(n => { const b = document.createElement('button'), lv = n === 'Live now'; b.type = 'button'; b.textContent = n; b.setAttribute('aria-pressed', lv ? S.forced === null && S.manual === null : S.forced === n); b.onclick = () => { if (lv) { S.manual = null; force(null); } else force(n); }; return b; })); }
const sound = () => snd.weather(S.wx.rain, S.wx.wind);
$('hour').addEventListener('input', e => { S.manual = +e.target.value; chips(); readout(); });
$('bSky').onclick = () => { const h = $('sky').hidden = !$('sky').hidden; $('bSky').setAttribute('aria-expanded', !h); };

/* ---------- opening a place ---------- */
const load = (t, p) => { $('load').classList.remove('off'); $('loadT').textContent = t; $('loadB').style.width = p * 100 + '%'; }, unload = () => $('load').classList.add('off');
let growTo = 1;
async function open(place, push = true) {
  const id = ++S.seq; S.opening = true; $('bFly').disabled = true; $('q').value = ''; hits([]); $('q').blur(); snd.weather(0, 0); growTo = 0; load('Sending out the surveyors', .12);
  if (place.city) try { const { cityCentre } = await import('./overture.js'); place = { ...await Promise.race([cityCentre(place), new Promise((_, n) => setTimeout(() => n(new Error('slow')), 4000))]), city: false }; } catch (e) { console.warn('centre', e); } if (id !== S.seq) return;
  const w = fetchWeather(place.lat, place.lon).catch(e => (console.warn('weather', e), null)), t = fetchTerrain(place.lat, place.lon), nat = fetchNature(place); let step = 0; const msgs = ['Walking every street', 'Measuring rooftops', 'Asking a second surveyor', 'The map office is busy, still trying']; const iv = setInterval(() => { if (id === S.seq && step < msgs.length) load(msgs[step], .25 + .12 * step++); }, 3200);
  let map; try { map = await fetchMap(place); } catch (e) { console.warn(e); clearInterval(iv); if (id !== S.seq) return; growTo = 1; S.opening = false; load('The map office did not answer. Try again in a minute.', 1); $('bFly').disabled = !S.city; setTimeout(() => id === S.seq && unload(), 5000); return; }
  clearInterval(iv); const nature = await nat, terrain = await t, wx = await Promise.race([w, new Promise(r => setTimeout(() => r(null), 5000))]); if (id !== S.seq) return;
  load(map.buildings.length ? `Cutting ${map.buildings.length.toLocaleString('en')} buildings` : 'Nobody lives here, laying the ground', .8); while (U.uGrow.value > .02 && S.city) await new Promise(r => setTimeout(r, 50)); await document.fonts.ready; await Promise.all(['600 20px "Familjen Grotesk"', '20px Marcellus'].map(f => document.fonts.load(f).catch(() => 0))); await new Promise(r => setTimeout(r, 60)); if (id !== S.seq) return;
  S.place = place; S.map = map; S.manual = null; S.forced = null; const off = Math.round(place.lon / 15) * 3600; S.live = wx || { ...fromCode(1), temp: null, cloud: .25, wind: 3, windDir: 250, depth: 0, offset: off, live: false }; S.wx = S.live; w.then(x => { if (x && !wx && id === S.seq) { S.live = x; if (S.forced === null) S.wx = x; readout(); } });
  S.world?.dispose(); if (S.world) scene.remove(S.world.group); S.world = S.worldJob = null; S.terrain = terrain; const old = S.city; if (old) { scene.remove(old.group); old.dispose(); }
  S.city = buildCity(map, terrain, { lat: place.lat, lon: place.lon, cc: place.cc, small, now: Date.now(), nature }); scene.add(S.city.group);
  room.setPlate(place.name + (place.sub ? '  ·  ' + place.sub.split(', ').pop() : '')); room.setPaper(paintBlueprint(map, place.name, place.sub || '', `${Math.abs(place.lat).toFixed(4)}° ${place.lat < 0 ? 'S' : 'N'}, ${Math.abs(place.lon).toFixed(4)}° ${place.lon < 0 ? 'W' : 'E'}`));
  U.uGrow.value = 0; light(0, true); renderer.compile(scene, camera); growTo = 1; $('name').textContent = place.name; document.title = `${place.name} | Tabletown`; chips(); readout(); sound(); $('bFly').disabled = false; S.opening = false; setTimeout(() => id === S.seq && growWorld(), freeze ? 0 : 2600); unload();
  const q = new URLSearchParams({ at: `${place.lat.toFixed(5)},${place.lon.toFixed(5)}`, name: place.name }); if (place.sub) q.set('in', place.sub); if (place.cc) q.set('cc', place.cc); try { history[push ? 'pushState' : 'replaceState'](null, '', '?' + q); } catch { } try { localStorage.setItem('tabletown:place', JSON.stringify(place)); } catch { }
}
const fromURL = () => { const q = new URLSearchParams(location.search), a = (q.get('at') || '').split(',').map(Number); return a.length === 2 && a.every(isFinite) && Math.abs(a[0]) <= 85 && Math.abs(a[1]) <= 180 ? { name: (q.get('name') || 'Somewhere').slice(0, 80), sub: (q.get('in') || '').slice(0, 80), lat: a[0], lon: a[1], cc: (q.get('cc') || '').slice(0, 2) } : null; };
addEventListener('popstate', () => { const p = fromURL(); if (p) { if (game.flying) game.stop(false); open(p, false); } });
setInterval(async () => { if (S.place && !document.hidden) { const id = S.seq, w = await fetchWeather(S.place.lat, S.place.lon).catch(() => null); if (w && id === S.seq) { S.live = w; if (S.forced === null) S.wx = w; readout(); } } }, 6e5);
setInterval(readout, 1000);

/* ---------- search box ---------- */
let found = [], sel = -1, qt, qs = 0;
function hits(l, msg) { found = l; sel = l.length ? 0 : -1; const u = $('hits'); u.hidden = !l.length && !msg; $('q').setAttribute('aria-expanded', !u.hidden); u.replaceChildren(...(msg ? [Object.assign(document.createElement('li'), { textContent: msg })] : l.map((p, i) => { const li = document.createElement('li'), b = document.createElement('b'), s = document.createElement('small'); li.setAttribute('role', 'option'); li.id = 'hit' + i; b.textContent = p.name; s.textContent = p.sub; li.append(b, s); li.onpointerdown = e => { e.preventDefault(); open(p); }; return li; }))); mark(); }
const mark = () => { [...$('hits').children].forEach((l, i) => l.setAttribute('aria-selected', i === sel)); sel >= 0 ? $('q').setAttribute('aria-activedescendant', 'hit' + sel) : $('q').removeAttribute('aria-activedescendant'); };
async function look(q, final) { // cities come from the built-in list at once, streets and addresses join when the search service answers
  const n = ++qs, live = () => n === qs; let c = []; try { c = await findCities(q, 5); } catch { } if (!live()) return []; if (c.length) hits(c);
  if (final && c.length && c[0].name.localeCompare(q.split(',')[0].trim(), undefined, { sensitivity: 'base' }) === 0) return c;
  try { const r = await searchPlaces(q, final); if (!live()) return []; const near = (a, b) => Math.hypot(a.lat - b.lat, a.lon - b.lon) < .15 && a.name === b.name, all = final ? [...(r || []), ...c] : [...c, ...(r || []).filter(p => !c.some(k => near(k, p)))].slice(0, 7); const keep = sel; hits(all, all.length ? '' : r === null ? 'Press Enter to look up this address' : 'Nothing found. Try adding the city.'); if (all.length && keep > 0) { sel = keep; mark(); } return all; }
  catch { if (live() && !c.length) hits([], 'Search is not answering. Check your connection.'); return c; } }
$('q').addEventListener('focus', () => cities().catch(() => 0));
$('q').addEventListener('input', e => { clearTimeout(qt); const v = e.target.value.trim(); if (v.length < 2) { qs++; hits([]); return; } qt = setTimeout(() => look(v), 140); });
$('q').addEventListener('keydown', e => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (found.length) { sel = (sel + (e.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length; mark(); } e.preventDefault(); } else if (e.key === 'Escape') hits([]); });
$('q').addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== $('q')) { qs++; hits([]); } }, 150));
$('find').addEventListener('submit', async e => { e.preventDefault(); snd.start(); clearTimeout(qt); const v = $('q').value.trim(); if (!v) return; if (found[sel]) return open(found[sel]); const r = await look(v, true); if (r[0]) open(r[0]); });
const elsewhere = async () => { if (S.opening) return; load('Spinning the globe', .06); try { await open(await randomCity()); } catch { open(PLACES[Math.random() * PLACES.length | 0]); } }; $('bRand').onclick = elsewhere;
$('bSnd').onclick = e => { snd.start(); $('bSnd').setAttribute('aria-pressed', snd.toggle()); sound(); };
$('bShare').onclick = async () => { let ok = true; try { await navigator.clipboard.writeText(location.href); } catch { ok = false; } $('bShare').title = ok ? 'Link copied' : 'Copy the address bar instead'; load(ok ? 'Link copied' : 'Copy the link from the address bar', 1); setTimeout(() => S.opening || unload(), 1300); };

/* ---------- game ---------- */
game = makeGame(scene, camera, { city: () => S.city, map: () => S.map, wind: () => wind, world: () => real ? S.world : null, clock: () => local(), cut: () => post.cut(), again: () => { $('card').hidden = true; $('bFly').click(); }, lookQ: () => cabin.look, cockpit: (dt, st, q) => cabin.update(dt, st, q, sun.position.clone().sub(sun.target.position), sun, hemi, scene.environment, U.uNight.value), elsewhere: async () => { await elsewhere(); if (S.city) $('bFly').click(); }, placeName: () => S.place.name, placeKey: () => S.place.lat.toFixed(3) + ',' + S.place.lon.toFixed(3), onStop() { setReal(false); ctl.enabled = true; camera.up.set(0, 1, 0); glide = 1; } });
post.fin.uFocus.value = camera.position.distanceTo(ctl.target); let glide = 0; const homeCam = new THREE.Vector3(-52 * K, 47 * K, 112 * K);
// the model becomes the world: swap the room for real sky, land and horizon
function setReal(on) { real = on; U.uReal.value = +on; room.group.visible = room.dome.visible = !on; sky.dome.visible = on; if (S.city) S.city.side.visible = !on; if (S.world) S.world.group.visible = on; Object.assign(sun.shadow.camera, on ? { left: -86, right: 86, top: 86, bottom: -86 } : { left: -104, right: 104, top: 104, bottom: -104 }); sun.shadow.camera.updateProjectionMatrix(); post.cut(); if (!on) post.cockpit = null; envKey = ''; light.busy = false; light(0, true); }
async function growWorld() { const id = S.seq, p = S.place; S.worldJob = buildWorld(p, S.terrain, S.city.at, { lat: p.lat, lon: p.lon, cc: p.cc, small, now: Date.now() }, () => id === S.seq).then(w => { if (!w) return; if (id !== S.seq) return w.dispose(); S.world = w; scene.add(w.group); if (real) w.group.visible = true; }).catch(e => console.warn('world', e)); return S.worldJob; }
$('bFly').onclick = async () => { if (!S.city || S.lifting) return; S.lifting = true; const id = S.seq; $('sky').hidden = true; $('bFly').blur(); snd.start(); if (!S.world) { load('Rolling out the horizon', .5); let n = 0; const iv = setInterval(() => load(['Unfolding the hills', 'Filling the tank', 'Checking the wind', 'Swinging the propeller'][Math.min(3, n)], .55 + .1 * Math.min(4, n++)), 3500); await Promise.race([S.worldJob || growWorld(), new Promise(r => setTimeout(r, 45000))]); clearInterval(iv); unload(); } if (id !== S.seq) { S.lifting = false; return; }
  $('fade').classList.add('on'); if (!freeze) await new Promise(r => setTimeout(r, 560)); ctl.enabled = false; glide = 0; game.look = ctl.target; U.uGrow.value = growTo = 1; setReal(true); game.start(); sound(); S.lifting = false; setTimeout(() => $('fade').classList.remove('on'), freeze ? 0 : 350); };

/* ---------- frame ---------- */
let scale = Math.min(devicePixelRatio || 1, small ? 1.5 : 1.75), slow = 0, fast = 0;
function resize() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(1); renderer.setSize(Math.max(2, w * scale | 0), Math.max(2, h * scale | 0), false); post.resize(Math.max(2, w * scale | 0), Math.max(2, h * scale | 0)); camera.aspect = w / h; fit(); }
function fit() { const tall = camera.aspect < 1; camera.fov = game?.flying ? (tall ? 78 : 62) : tall ? 46 : 30; camera.near = game?.flying ? .1 : 1; camera.far = game?.flying ? 7500 : 2400; cabin.resize(camera.aspect, camera.fov); camera.updateProjectionMatrix(); }
addEventListener('resize', resize); if (innerWidth < innerHeight) { camera.position.set(-70 * K, 105 * K, 150 * K); homeCam.copy(camera.position); } resize();
let tickN = 0, every = 2, last = performance.now(), wasFly = false, opn = 1; 
function frame(t) {
  const raw = (t - last) / 1000, dt = Math.min(.05, raw); last = t; U.uTime.value += dt;
  if (!freeze && !document.hidden && raw < .5) { if (raw > 1 / 34) slow++; else slow = Math.max(0, slow - 1.5); if (slow > 45 && scale <= .6 && every < 8) { every = 8; slow = 0; S.city?.lighten(); } if (slow > 45 && scale > .6) { scale = Math.max(.6, scale * .82); slow = 0; resize(); if (scale < 1) { post.fin.uTaps.value = 24; } } }
  U.uGrow.value = growTo > U.uGrow.value ? Math.min(1, U.uGrow.value + dt * .42) : Math.max(growTo, U.uGrow.value - dt * 1.3);
  if (game.flying !== wasFly) { wasFly = game.flying; fit(); }
  light(dt); fx.tick(dt, S.wx.thunder, S.city, () => setTimeout(() => snd.burst(160, 2.4, .7), 300)); S.city?.update(dt); game.tick(dt);
  if (!game.flying) { if (glide > 0) { glide -= dt * .7; camera.position.lerp(homeCam, 1 - Math.exp(-dt * 3.5)); ctl.target.lerp(new THREE.Vector3(0, 0, 3 * K), 1 - Math.exp(-dt * 4)); } ctl.update(dt); const fl = Math.max(DESK + 1.5, S.city ? S.city.top(camera.position.x, camera.position.z) * U.uGrow.value + .9 : -9); if (camera.position.y < fl) { camera.position.y = fl; camera.lookAt(ctl.target); } }
  opn += ((game.flying ? 0 : 1) - opn) * dt * 2; const c = post.cloud; c.uOpen.value = opn; c.uOpenP.value.set(camera.position.x - ctl.target.x, camera.position.z - ctl.target.z).setLength(16 * K);
  const f = game.flying ? game.focus() : camera.position.distanceTo(ctl.target); post.fin.uFocus.value += (f - post.fin.uFocus.value) * Math.min(1, dt * 6); post.fin.uLens.value = game.flying ? 0 : .45; post.cockpit = game.inCockpit ? cabin : null; 
  if (freeze || ++tickN % every === 0) renderer.shadowMap.needsUpdate = true;
  post.render(); if (!freeze) requestAnimationFrame(frame); else window.__step = () => frame(last + 33);
}
if (import.meta.env.DEV || freeze) window.__t = { S, U, open, force, game, camera, ctl, post, light, scene, frame, parse: null, growNow: () => { U.uGrow.value = growTo = 1; }, setTime: m => { S.manual = m; }, snap: () => light(0, true) };
chips(); light(0, true); requestAnimationFrame(frame);
let lastP = null; try { lastP = JSON.parse(localStorage.getItem('tabletown:place')); } catch { } cities().catch(() => 0); open(fromURL() || (lastP?.lat !== undefined ? lastP : null) || PLACES[0], false);
