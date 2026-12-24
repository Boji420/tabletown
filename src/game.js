// Fly the mail: a toy biplane, real addresses, real wind.
import * as THREE from 'three';
import { U, NOISE } from './shade.js';
import { HALF, K, DESK } from './data.js';
import { PROPS } from './room.js';
import { snd } from './audio.js';
import { geo, assetMat } from './assets.js';
const R_ = 'YXZ';
const $ = id => document.getElementById(id), V3 = THREE.Vector3, clamp = THREE.MathUtils.clamp;

function makePlane() {
  const g = new THREE.Group(), am = assetMat('plane', { snow: 0 }), body = new THREE.Mesh(geo.plane, am); body.castShadow = body.receiveShadow = true; g.add(body);
  const prop = new THREE.Group(); prop.position.z = -.73; g.add(prop); const blades = new THREE.Mesh(geo.prop, am); blades.castShadow = true; prop.add(blades);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(.43, 28), new THREE.MeshBasicMaterial({ color: '#cfc6b4', transparent: true, opacity: .16, side: THREE.DoubleSide, depthWrite: false })); disc.position.z = -.04; prop.add(disc);
  const lamp = (c, x) => { const m = new THREE.Mesh(new THREE.SphereGeometry(.035, 8, 6), new THREE.MeshBasicMaterial({ color: c })); m.position.set(x, .4, -.2); g.add(m); return m; }; const nav = [lamp(new THREE.Color(8, .4, .2), -1.16), lamp(new THREE.Color(.3, 7, 1), 1.16)];
  const beam = new THREE.SpotLight('#ffe2b0', 0, 22, .42, .8, 1); beam.position.set(0, 0, -.8); beam.target.position.set(0, -1.6, -7); g.add(beam, beam.target);
  g.scale.setScalar(.92); return { g, prop, disc, nav, beam };
}

export function makeGame(scene, camera, api) {
  const P = makePlane(); scene.add(P.g);
  const home = new V3(47 * K, DESK + .5, 41 * K), pos = home.clone(), vel = new V3(); let yaw = .5, pitch = 0, roll = 0, speed = 0, mode = 'desk', view = 'cockpit', free = false, time = 0, score = 0, combo = 1, count = 0, best = 0, dead = 0, target = null, boost = 0, pool = [], cd = 0, intro = 0, maxT = 90;
  const keys = {}, touch = { x: 0, y: 0, boost: false };
  // target marker
  const mk = new THREE.Group(); mk.visible = false; scene.add(mk);
  const ringM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, uniforms: { uTime: U.uTime }, vertexShader: 'varying vec2 q;void main(){q=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 q;uniform float uTime;void main(){float r=length(q);float a=smoothstep(.07,.03,abs(r-1.8))+.8*smoothstep(.06,.02,abs(r-.7))+.35*smoothstep(.1,.0,abs(r-fract(uTime*.6)*1.8))+.1*step(r,1.8);gl_FragColor=vec4(vec3(1.5,1.05,.3),a*.95);}' });
  mk.add(new THREE.Mesh(new THREE.PlaneGeometry(4, 4).rotateX(-Math.PI / 2), ringM));
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.75, .75, 16, 28, 1, true).translate(0, 8, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'varying float y,ds;void main(){y=position.y/16.;vec4 m=modelViewMatrix*vec4(position,1.);ds=smoothstep(1.5,14.,-m.z);gl_Position=projectionMatrix*m;}', fragmentShader: 'varying float y,ds;void main(){gl_FragColor=vec4(vec3(1.2,.75,.2)*pow(1.-y,1.6)*.6*ds,1.);}' })); mk.add(beam);
  const aim = new THREE.Mesh(new THREE.RingGeometry(.42, .56, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: .9, depthTest: false })); aim.visible = false; aim.renderOrder = 6; scene.add(aim);
  // parcels and puffs
  const pm = assetMat('parcel', { snow: 0 }), boxes = [];
  const puffs = [], pfM = () => new THREE.MeshStandardMaterial({ color: '#fff', roughness: 1, transparent: true }), pfG = new THREE.IcosahedronGeometry(.3, 2);
  const puff = (p, n, c, sp = 1) => { for (let i = 0; i < n; i++) { const m = new THREE.Mesh(pfG, pfM()); m.material.color.set(c); m.position.copy(p); m.v = new V3(Math.random() - .5, Math.random() * .8, Math.random() - .5).multiplyScalar(5 * sp); m.t = 0; scene.add(m); puffs.push(m); } };
  const pop = (t) => { const e = $('pop'); e.textContent = t; e.classList.remove('go'); void e.offsetWidth; e.classList.add('go'); };
  const G = 15, bestKey = () => 'tabletown:best:' + api.placeKey();

  function targets() { const c = api.city(), map = api.map(), out = []; const ok = p => Math.abs(p[0]) < HALF - 3 && Math.abs(p[1]) < HALF - 3;
    for (const p of map.pois) if (ok(p.p) && !(p.sure < .7)) out.push({ x: p.p[0], z: p.p[1], name: p.name, kind: p.kind });
    for (const b of c.list) if (ok([b.cx, b.cz]) && !b.part) { if (b.name) out.push({ x: b.cx, z: b.cz, name: b.name, kind: '' }); else if (b.addr) out.push({ x: b.cx, z: b.cz, name: b.addr, kind: '', w: .4 }); }
    if (out.length < 8) for (const b of c.list) if (ok([b.cx, b.cz])) { const n = map.roads.filter(r => r.name).map(r => [r.name, Math.min(...r.pts.map(p => Math.hypot(p[0] - b.cx, p[1] - b.cz)))]).sort((a, q) => a[1] - q[1])[0]; out.push({ x: b.cx, z: b.cz, name: n ? 'Rooftop on ' + n[0] : 'A rooftop nearby', kind: '' }); if (out.length > 60) break; }
    while (out.length < 6) out.push({ x: (Math.random() - .5) * 50, z: (Math.random() - .5) * 50, name: 'Open ground', kind: '' }); return out; }
  function next() { let c, d, i = 0; do { c = pool[Math.random() * pool.length | 0]; d = Math.hypot(c.x - pos.x, c.z - pos.z); } while (++i < 60 && (c === target || c.name === target?.name || d < 14 || d > 46 || (c.w && Math.random() > c.w)));
    target = c; mk.position.set(c.x, api.city().top(c.x, c.z) + .12, c.z); mk.visible = true; $('jobK').textContent = c.kind ? `Next parcel, ${c.kind}` : 'Next parcel'; $('jobN').textContent = c.name; }
  const flat = (x, z) => { if (api.world()) return Math.abs(x) < HALF && Math.abs(z) < HALF ? api.city().top(x, z) : api.world().top(x, z); let t = api.city().top(x, z); for (const p of PROPS) if (Math.hypot(x - p.x, z - p.z) < p.r) t = Math.max(t, p.top); return Math.abs(x) > 134 * K || z > 78 * K || z < -70 * K ? -90 : t; };

  function drop() { if (mode !== 'fly' || dead > 0 || cd > 0) return; cd = .55; const g = new THREE.Group(); g.add(new THREE.Mesh(geo.parcel, pm)); const ch = new THREE.Mesh(geo.chute, pm); ch.scale.setScalar(.01); g.add(ch); g.traverse(o => o.castShadow = true); g.scale.setScalar(.45); g.position.copy(pos).y -= .2; g.v = dropV(); g.ch = ch; g.t = 0; scene.add(g); boxes.push(g); snd.tone([420, 300], .12, 'triangle', .15); }
  const dropV = () => vel.clone().multiplyScalar(.75).setY(Math.min(vel.y * .5, 0)), stepV = (v, dt) => { v.y = Math.max(v.y - G * dt, -11); v.x += (api.wind().x * 1.2 - v.x) * dt * .5; v.z += (api.wind().y * 1.2 - v.z) * dt * .5; };
  function land(b) { const d = Math.hypot(b.position.x - target.x, b.position.z - target.z); puff(b.position, 5, '#d8cfbd', .5);
    if (d < 1.95) { const bull = d < .75, pts = (bull ? 100 : d < 1.3 ? 60 : 40) * combo; score += pts; count++; combo = Math.min(5, combo + 1); const add = Math.max(3, (bull ? 14 : 11) - count * .55); time = Math.min(maxT, time + add); pop(bull ? `Bullseye +${pts}` : `Delivered +${pts}`); snd.tone(bull ? [660, 880, 1320] : [560, 840], .35); puff(b.position, 10, bull ? '#ffd27a' : '#c8301f'); next(); return true; }
    combo = 1; pop(`${Math.round(d * 10)} m off`); snd.tone([200, 150], .25, 'triangle'); return false; }
  function crash(water) { dead = 1.4; combo = 1; time = Math.max(0, time - 5); puff(pos, 14, '#cbbfae', 1.3); snd.burst(700, .6, .6); pop('Crash, 5 seconds lost'); P.g.visible = false; aim.visible = false; }

  function start() { pool = targets(); best = +(localStorage.getItem(bestKey()) || 0); score = count = 0; combo = 1; time = maxT; target = null; mode = 'fly'; dead = 0; intro = 2.2; pos.set(6, api.city().relief + 17, HALF + 30); yaw = .04; pitch = -.03; roll = 0; speed = 6; lx = ly = 0; P.g.scale.setScalar(.43); P.g.visible = true; next(); $('hud').hidden = false; document.body.classList.add('play'); $('card').hidden = true; snd.start(); $('gl').focus?.(); pop('Drop it on the ring'); }
  function stop(show) { mode = 'desk'; P.g.scale.setScalar(.92); mk.visible = aim.visible = false; $('hud').hidden = true; document.body.classList.remove('play'); snd.engine(0); boxes.splice(0).forEach(b => scene.remove(b)); pos.copy(home); yaw = .5; pitch = roll = 0; P.g.visible = true;
    if (show) { const rec = score > best; if (rec) localStorage.setItem(bestKey(), score); $('cardT').textContent = rec && best ? 'New best' : count ? `${score} points` : 'The mail is late'; $('cardP').textContent = `${rec && best ? score + ' points. ' : ''}${count} parcel${count === 1 ? '' : 's'} delivered around ${api.placeName()}.\n${rec ? (best ? `Old best was ${best}.` : 'That is the score to beat here.') : `Best here is ${best}.`}`; $('cGo').textContent = 'Fly again'; $('card').hidden = false; $('cGo').focus(); } api.onStop(); }

  const kd = (e, v) => { if (mode !== 'fly') return; const k = e.code; if (/Arrow|Space|Key[WASD]|Shift/.test(k)) { keys[k] = v; e.preventDefault(); if (v && k === 'Space' && !e.repeat) drop(); } if (k === 'KeyC' && v && !e.repeat) { view = view === 'cockpit' ? 'chase' : 'cockpit'; api.cut(); } if (k === 'Escape' && v) stop(false); };
  let lx = 0, ly = 0, drag = null; const gl = $('gl'); gl.addEventListener('pointerdown', e => { if (mode === 'fly') drag = [e.clientX, e.clientY]; }); addEventListener('pointermove', e => { if (drag && mode === 'fly') { lx = clamp(lx - (e.clientX - drag[0]) * .004, -2.4, 2.4); ly = clamp(ly - (e.clientY - drag[1]) * .003, -.7, .8); drag = [e.clientX, e.clientY]; } }); for (const e of ['pointerup', 'pointercancel']) addEventListener(e, () => drag = null); $('tView').addEventListener('click', () => { view = view === 'cockpit' ? 'chase' : 'cockpit'; api.cut(); });
  addEventListener('keydown', e => kd(e, true)); addEventListener('keyup', e => kd(e, false)); addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
  const st = $('stick'), sm2 = e => { const r = st.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1, l = Math.max(1, Math.hypot(x, y)); touch.x = x / l; touch.y = y / l; st.firstElementChild.style.transform = `translate(${touch.x * 44}px,${touch.y * 44}px)`; }, end = () => { touch.x = touch.y = 0; st.firstElementChild.style.transform = ''; };
  st.addEventListener('pointerdown', e => { st.setPointerCapture(e.pointerId); sm2(e); }); st.addEventListener('pointermove', e => st.hasPointerCapture(e.pointerId) && sm2(e)); st.addEventListener('pointerup', end); st.addEventListener('pointercancel', end);
  $('tDrop').addEventListener('pointerdown', drop); $('tBoost').addEventListener('pointerdown', () => touch.boost = true); for (const e of ['pointerup', 'pointercancel', 'pointerleave']) $('tBoost').addEventListener(e, () => touch.boost = false); $('quit').addEventListener('click', () => stop(false));
  $('cGo').addEventListener('click', () => api.again()); $('cNo').addEventListener('click', () => { $('card').hidden = true; }); $('cNew').addEventListener('click', () => { $('card').hidden = true; api.elsewhere(); });

  const cock = { on: false, q: new THREE.Quaternion() }, st_ = {}, eq = new THREE.Euler(), local = a => a.clock(); let rollv = 0, sx = 0, sy = 0, lp = 0;
  const cp = new V3(), look = new V3(), tmp = new V3(), fwd = new V3();
  function tick(dt) {
    for (let i = puffs.length; i--;) { const p = puffs[i]; p.t += dt * 1.3; p.v.multiplyScalar(1 - dt * 3); p.position.addScaledVector(p.v, dt); p.scale.setScalar(.5 + p.t * 1.6); p.material.opacity = Math.max(0, 1 - p.t); if (p.t > 1) { scene.remove(p); p.material.dispose(); puffs.splice(i, 1); } }
    const blink = .3 + (U.uTime.value % 1.2 < .16 ? 1 : 0); P.nav.forEach(n => n.scale.setScalar(.7 + blink)); P.beam.intensity = mode === 'fly' ? U.uNight.value * 26 : 0; P.disc.visible = mode === 'fly'; if (!drag) { lx *= 1 - Math.min(1, dt * 2.2); ly *= 1 - Math.min(1, dt * 2.2); }
    if (mode !== 'fly') { P.g.position.copy(home); P.g.rotation.set(.1, yaw, 0, 'YXZ'); return; }
    P.prop.rotation.z += dt * 38; cd -= dt; if (intro > 0) intro -= dt; else time -= dt;
    for (let i = boxes.length; i--;) { const b = boxes[i]; b.t += dt; if (b.done) { if (b.t > 6) { b.scale.multiplyScalar(1 - dt * 5); if (b.scale.x < .02) { scene.remove(b); boxes.splice(i, 1); } } continue; } stepV(b.v, dt); b.position.addScaledVector(b.v, dt); b.rotation.y += dt * 2; b.ch.scale.setScalar(clamp(b.t * 3 - .4, .01, 1)); const g = flat(b.position.x, b.position.z); if (b.position.y < g + .16) { b.position.y = g + .16; b.done = true; b.t = 0; b.remove(b.ch); land(b); } }
    if (dead > 0) { dead -= dt; if (dead <= 0) { pos.y = Math.max(flat(pos.x, pos.z), api.city().relief) + 12; pitch = roll = 0; speed = 6; } }
    else {
      const ix = clamp((keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0) + touch.x, -1, 1), iy = clamp((keys.ArrowUp || keys.KeyW ? 1 : 0) - (keys.ArrowDown || keys.KeyS ? 1 : 0) - touch.y, -1, 1), bo = keys.ShiftLeft || keys.ShiftRight || touch.boost;
      boost += ((bo ? 1 : 0) - boost) * dt * 4; const r0 = roll; roll += (-ix * 1.0 - roll) * Math.min(1, dt * 2.6); rollv = (roll - r0) / Math.max(dt, .001); sx = ix; sy = iy; let tp = iy * .55; if (pos.y > (api.world() ? 75 : 30)) tp = Math.min(tp, -.25); pitch += (tp - pitch) * Math.min(1, dt * 2.2);
      let turn = roll * .95; const R = Math.hypot(pos.x, pos.z); const lim = api.world() ? 185 : HALF + 42; if (R > lim) { const h = Math.atan2(pos.x, pos.z); let d = Math.atan2(Math.sin(h - yaw), Math.cos(h - yaw)); turn += clamp(d * 1.6, -1.2, 1.2) * clamp((R - lim) / 12, 0, 1); }
      yaw += turn * dt; speed += (6.2 + boost * 4.6 - Math.sin(pitch) * 2.4 - speed) * dt * 2.2; fwd.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)); const gust = 1 + .5 * Math.sin(U.uTime.value * 1.7); vel.copy(fwd).multiplyScalar(speed); vel.x += api.wind().x * gust * .45; vel.z += api.wind().y * gust * .45; pos.addScaledVector(vel, dt);
      const nose = tmp.copy(pos).addScaledVector(fwd, .35), g = Math.max(flat(nose.x, nose.z), flat(pos.x, pos.z)); if (intro <= 0 && pos.y - .2 < g) crash(); else if (intro > 0) pos.y = Math.max(pos.y, g + 2);
      P.g.position.copy(pos); P.g.rotation.set(pitch, yaw, roll, 'YXZ');
      const sp = tmp.copy(pos); sp.y -= .4; const sv = dropV(); let s = 0; while (s++ < 160) { stepV(sv, .03); sp.addScaledVector(sv, .03); if (sp.y < flat(sp.x, sp.z) + .16) break; } aim.visible = s < 160; aim.position.set(sp.x, flat(sp.x, sp.z) + .15, sp.z); const hit = Math.hypot(sp.x - target.x, sp.z - target.z) < 1.8; aim.material.color.set(hit ? '#7dff8a' : '#ffffff'); aim.scale.setScalar(hit ? 1.35 : 1);
    }
    snd.engine(dead > 0 ? 0 : 1, .8 + speed * .035 + pitch * .12);
    P.g.visible = dead <= 0 && view === 'chase'; cock.on = view === 'cockpit'; const w_ = local(api); Object.assign(st_, { speed: speed * 36, pitch, roll, alt: (pos.y - flat(pos.x, pos.z)) * 10, head: -yaw, climb: vel.y * 10, rpm: dead > 0 ? 0 : 1850 + boost * 420 + pitch * -120, h: w_.getUTCHours(), m: w_.getUTCMinutes(), s: w_.getUTCSeconds(), sx, sy, lx, ly, boost, gust: Math.min(1, api.wind().length() * .5), rollv, lift: (pitch - lp) / Math.max(dt, .001) * .3 }); lp += (pitch - lp) * Math.min(1, dt * 5);
    if (view === 'cockpit') { camera.up.set(0, 1, 0); camera.position.copy(pos).addScaledVector(fwd, .02); camera.position.y += .06; if (dead > 0) camera.position.y = Math.max(camera.position.y, flat(pos.x, pos.z) + .5); eq.set(pitch, yaw, roll, R_); cock.q.setFromEuler(eq); api.cockpit(dt, st_, cock.q); camera.quaternion.copy(cock.q).multiply(api.lookQ()); look.copy(pos).addScaledVector(fwd, 5); }
    else { const back = 2.7 + boost * .7; cp.set(pos.x + Math.sin(yaw) * back, pos.y + .85 - pitch * .7, pos.z + Math.cos(yaw) * back); cp.y = Math.max(cp.y, flat(cp.x, cp.z) + .35); const k = 1 - Math.exp(-dt * (intro > 0 ? 2.6 : 6)); camera.position.lerp(cp, k); look.lerp(tmp.copy(pos).addScaledVector(fwd, 4).setY(pos.y + .1 + pitch * 1.6), 1 - Math.exp(-dt * 9)); camera.up.set(Math.sin(roll) * Math.cos(yaw) * -.18, 1, Math.sin(roll) * Math.sin(yaw) * .18); camera.lookAt(look); }
    const d = Math.hypot(pos.x - target.x, pos.z - target.z); $('jobD').textContent = `${Math.round(d * 10)} m away`; $('tSec').textContent = Math.ceil(Math.max(0, time)); $('tBar').style.width = time / maxT * 100 + '%'; $('timer').className = time < 12 ? 'low' : ''; $('score').textContent = score; $('combo').textContent = combo > 1 ? `next ×${combo}` : '';
    // arrow when the target is off screen
    camera.updateMatrixWorld(); const q = tmp.copy(mk.position).setY(mk.position.y + 1).project(camera), a = $('arrow'), off = q.z > 1 || Math.abs(q.x) > .92 || Math.abs(q.y) > .9; a.style.display = off ? '' : 'none'; if (off) { const c = tmp.copy(mk.position).applyMatrix4(camera.matrixWorldInverse), an = Math.atan2(c.x, -c.z), W = innerWidth, H = innerHeight, x = W / 2 + Math.sin(an) * W * .36, y = H * .44 - Math.cos(an) * H * .22; a.style.transform = `translate(${x}px,${y}px) rotate(${an}rad)`; }
    if (time <= 0) { snd.tone([500, 400, 300], .5, 'triangle'); stop(true); }
  }
  return { tick, start, stop, pos, get inCockpit() { return mode === 'fly' && cock.on; }, set view(v) { view = v; }, get flying() { return mode === 'fly'; }, focus: () => camera.position.distanceTo(pos), set look(v) { look.copy(v); }, dbg: { pos, set: (x, y, z, a) => { pos.set(x, y, z); yaw = a; intro = 0; }, target: () => target } };
}
