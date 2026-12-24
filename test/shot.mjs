// node test/shot.mjs out.png '{"min":720,"wx":"Clear","cam":[..],"tgt":[..],"at":"lat,lon","name":""}' ...
import { createRequire } from 'module'; import { execFileSync } from 'child_process'; import fs from 'fs'; import { fake } from './fake.mjs';
const { chromium } = createRequire('/')('playwright'); const jobs = []; for (let i = 2; i < process.argv.length; i += 2) jobs.push([process.argv[i], JSON.parse(process.argv[i + 1])]);
const W = +process.env.W || 1280, H = +process.env.H || 720, b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: W, height: H }, hasTouch: !!process.env.TOUCH, isMobile: !!process.env.TOUCH });
p.on('console', m => /error|warn/.test(m.type()) && !/GPU stall|Failed to load resource/.test(m.text()) && console.log(m.type(), m.text().slice(0, 900))); p.on('pageerror', e => console.log('PAGEERR', e.stack.slice(0, 600)));
const curl = u => execFileSync('curl', ['-sfL', '-m', '40', u], { maxBuffer: 1e8 });
await p.route('**/terrain/**', r => { const [, q] = r.request().url().split('/terrain/'); try { r.fulfill({ body: curl('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/' + q), contentType: 'image/png' }); } catch { r.abort(); } });
if (!process.env.REAL) { await p.route('**/api/osm**', r => { const u = new URL(r.request().url()); r.fulfill({ json: fake(+u.searchParams.get('lat'), +u.searchParams.get('lon')) }); });
  await p.route('**/api.open-meteo.com/**', r => r.fulfill({ json: { utc_offset_seconds: 7200, current: { temperature_2m: 3, weather_code: 2, cloud_cover: 40, wind_speed_10m: 4, wind_direction_10m: 250, snow_depth: 0 } } })); }
if (process.env.REAL) { await p.route('**/api/osm**', r => { const f = 'test/real/' + process.env.REAL + '.json'; fs.existsSync(f) && fs.statSync(f).size > 5000 ? r.fulfill({ path: f, contentType: 'application/json' }) : r.abort(); }); await p.route('**/api/interpreter', r => r.abort()); await p.route('**/api.open-meteo.com/**', r => r.abort());
  await p.route('**/tiles.openfreemap.org/**', r => { try { r.fulfill({ body: curl(r.request().url()), headers: { 'access-control-allow-origin': '*' } }); } catch (e) { r.abort(); } }); }
let at = null;
for (const [out, o] of jobs) {
  if (at !== (o.at || 'x')) { at = o.at || 'x'; await p.goto(`http://localhost:5199/?still&at=${o.at || '42.15,24.75'}&name=${encodeURIComponent(o.name || 'Test Town')}&in=Testland&cc=${o.cc || ''}`); await p.waitForFunction(() => window.__t?.S.city && !window.__t.S.opening, null, { timeout: 35000 }).catch(e => console.log('timeout')); }
  console.log(out, JSON.stringify(await p.evaluate(o => { const t = window.__t; if (!t.S.city) return document.getElementById('loadT').textContent; if (o.wx) t.force(o.wx); if (o.min !== undefined) t.setTime(o.min); t.growNow(); t.snap(); if (o.fly) { document.getElementById('bFly').disabled = false; document.getElementById('bFly').click(); if (o.fly !== true) t.game.dbg.set(...o.fly); } else if (o.cam) { t.camera.position.set(...o.cam); t.ctl.target.set(...(o.tgt || [0, 0, 0])); } t.ctl.autoRotate = false; if (o.js) new Function('t', o.js)(t); const t0 = performance.now(); for (let i = 0; i < (o.n || 2); i++) window.__step(); t.post.fin.uFocus.value = t.game.flying ? 6 : t.camera.position.distanceTo(t.ctl.target); window.__step(); return { n: t.S.city.count, trees: t.S.city.trees, relief: +t.S.city.relief.toFixed(1), ms: performance.now() - t0 | 0, tris: 0 }; }, o)));
  await p.screenshot({ path: out });
}
await b.close();
