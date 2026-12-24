// Fly the mail: a toy biplane, real addresses, real wind.
import * as THREE from 'three';
import { U, NOISE } from './shade.js';
import { HALF } from './data.js';
import { DESK, PROPS } from './room.js';
import { snd } from './audio.js';
const $ = id => document.getElementById(id), V3 = THREE.Vector3, clamp = THREE.MathUtils.clamp;

function makePlane() {
  const g = new THREE.Group(), red = new THREE.MeshStandardMaterial({ color: '#c02a1a', roughness: .32 }), cream = new THREE.MeshStandardMaterial({ color: '#ece4d0', roughness: .5 }), dark = new THREE.MeshStandardMaterial({ color: '#25272a', roughness: .4, metalness: .5 });
  const add = (geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
  const wing = w => { const s = new THREE.Shape(); s.moveTo(-w / 2 + .15, -.24); s.lineTo(w / 2 - .15, -.24); s.quadraticCurveTo(w / 2, -.2, w / 2, 0); s.quadraticCurveTo(w / 2, .2, w / 2 - .15, .22); s.lineTo(-w / 2 + .15, .22); s.quadraticCurveTo(-w / 2, .2, -w / 2, 0); s.quadraticCurveTo(-w / 2, -.2, -w / 2 + .15, -.24); return new THREE.ExtrudeGeometry(s, { depth: .035, bevelEnabled: true, bevelSize: .015, bevelThickness: .015, bevelSegments: 2 }).rotateX(Math.PI / 2); };
  const body = new THREE.LatheGeometry([[0, -1.02], [.05, -1], [.1, -.6], [.19, 0], [.21, .4], [.19, .62], [.1, .7], [0, .7]].map(p => new THREE.Vector2(...p)), 20).rotateX(-Math.PI / 2); add(body, red);
  add(wing(2.3), red, 0, .33, -.25); add(wing(2.1), cream, 0, -.08, -.18); add(wing(.85), red, 0, .06, .85).scale.set(1, 1, .7);
  const fin = add(new THREE.SphereGeometry(.2, 14, 10), cream, 0, .2, .9); fin.scale.set(.1, 1, .8);
  for (const x of [-.85, .85, -.18, .18]) for (const z of [-.38, -.1]) add(new THREE.CylinderGeometry(.012, .012, .42, 5), dark, x, .13, z);
  for (const x of [-.24, .24]) { add(new THREE.CylinderGeometry(.09, .09, .05, 14).rotateZ(Math.PI / 2), dark, x, -.33, -.32); const s = add(new THREE.CylinderGeometry(.014, .014, .28, 5), dark, x * .8, -.21, -.32); s.rotation.z = x > 0 ? .35 : -.35; }
  add(new THREE.SphereGeometry(.09, 12, 8), dark, 0, .22, .12); add(new THREE.ConeGeometry(.06, .14, 12).rotateX(-Math.PI / 2), dark, 0, 0, -.77);
  const prop = new THREE.Group(); prop.position.z = -.76; g.add(prop); for (const r of [0, Math.PI / 2]) { const b = new THREE.Mesh(new THREE.BoxGeometry(.8, .06, .02), dark); b.rotation.z = r; prop.add(b); }
  const disc = new THREE.Mesh(new THREE.CircleGeometry(.42, 28), new THREE.MeshBasicMaterial({ color: '#cfc6b4', transparent: true, opacity: .16, side: THREE.DoubleSide, depthWrite: false })); prop.add(disc);
  const lamp = (c, x) => { const m = new THREE.Mesh(new THREE.SphereGeometry(.035, 8, 6), new THREE.MeshBasicMaterial({ color: c })); m.position.set(x, .33, -.25); g.add(m); return m; }; const nav = [lamp(new THREE.Color(8, .4, .2), -1.16), lamp(new THREE.Color(.3, 7, 1), 1.16)];
  const beam = new THREE.SpotLight('#ffe2b0', 0, 22, .42, .8, 1); beam.position.set(0, 0, -.8); beam.target.position.set(0, -1.6, -7); g.add(beam, beam.target);
  g.scale.setScalar(.92); return { g, prop, disc, nav, beam };
}

export function makeGame(scene, camera, api) {
  const P = makePlane(); scene.add(P.g);
  const home = new V3(47, DESK + .5, 41), pos = home.clone(), vel = new V3(); let yaw = .5, pitch = 0, roll = 0, speed = 0, mode = 'desk', time = 0, score = 0, combo = 1, count = 0, best = 0, dead = 0, target = null, boost = 0, pool = [], cd = 0, intro = 0, maxT = 75;
  const keys = {}, touch = { x: 0, y: 0, boost: false };
  // target marker
  const mk = new THREE.Group(); mk.visible = false; scene.add(mk);
  const ringM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, uniforms: { uTime: U.uTime }, vertexShader: 'varying vec2 q;void main(){q=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 q;uniform float uTime;void main(){float r=length(q);float a=smoothstep(.07,.03,abs(r-1.8))+.8*smoothstep(.06,.02,abs(r-.7))+.35*smoothstep(.1,.0,abs(r-fract(uTime*.6)*1.8))+.1*step(r,1.8);gl_FragColor=vec4(vec3(1.5,1.05,.3),a*.95);}' });
  mk.add(new THREE.Mesh(new THREE.PlaneGeometry(4, 4).rotateX(-Math.PI / 2), ringM));
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.75, .75, 16, 28, 1, true).translate(0, 8, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'varying float y;void main(){y=position.y/16.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying float y;void main(){gl_FragColor=vec4(vec3(1.2,.75,.2)*pow(1.-y,1.6)*.75,1.);}' })); mk.add(beam);
  const aim = new THREE.Mesh(new THREE.RingGeometry(.42, .56, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: .9, depthTest: false })); aim.visible = false; aim.renderOrder = 6; scene.add(aim);
  // parcels and puffs
  const pg = new THREE.BoxGeometry(.42, .32, .42), pm = new THREE.MeshStandardMaterial({ color: '#b98a55', roughness: .8 }), sm = new THREE.MeshStandardMaterial({ color: '#c8301f', roughness: .6 }), cm = new THREE.MeshStandardMaterial({ color: '#f1ead9', roughness: .8, side: THREE.DoubleSide }), boxes = [];
  const puffs = [], pfM = () => new THREE.MeshStandardMaterial({ color: '#fff', roughness: 1, transparent: true }), pfG = new THREE.IcosahedronGeometry(.3, 2);
  const puff = (p, n, c, sp = 1) => { for (let i = 0; i < n; i++) { const m = new THREE.Mesh(pfG, pfM()); m.material.color.set(c); m.position.copy(p); m.v = new V3(Math.random() - .5, Math.random() * .8, Math.random() - .5).multiplyScalar(5 * sp); m.t = 0; scene.add(m); puffs.push(m); } };
  const pop = (t) => { const e = $('pop'); e.textContent = t; e.classList.remove('go'); void e.offsetWidth; e.classList.add('go'); };
  const G = 15, bestKey = () => 'tabletown:best:' + api.placeKey();

  function targets() { const c = api.city(), map = api.map(), out = []; const ok = p => Math.abs(p[0]) < HALF - 3 && Math.abs(p[1]) < HALF - 3;
    for (const p of map.pois) if (ok(p.p)) out.push({ x: p.p[0], z: p.p[1], name: p.name, kind: p.kind });
    for (const b of c.list) if (ok([b.cx, b.cz]) && !b.part) { if (b.name) out.push({ x: b.cx, z: b.cz, name: b.name, kind: '' }); else if (b.addr) out.push({ x: b.cx, z: b.cz, name: b.addr, kind: '', w: .4 }); }
    if (out.length < 8) for (const b of c.list) if (ok([b.cx, b.cz])) { const n = map.roads.filter(r => r.name).map(r => [r.name, Math.min(...r.pts.map(p => Math.hypot(p[0] - b.cx, p[1] - b.cz)))]).sort((a, q) => a[1] - q[1])[0]; out.push({ x: b.cx, z: b.cz, name: n ? 'Rooftop on ' + n[0] : 'A rooftop nearby', kind: '' }); if (out.length > 60) break; }
    while (out.length < 6) out.push({ x: (Math.random() - .5) * 50, z: (Math.random() - .5) * 50, name: 'Open ground', kind: '' }); return out; }
  function next() { let c, d, i = 0; do { c = pool[Math.random() * pool.length | 0]; d = Math.hypot(c.x - pos.x, c.z - pos.z); } while (++i < 60 && (c === target || c.name === target?.name || d < 14 || d > 46 || (c.w && Math.random() > c.w)));
    target = c; mk.position.set(c.x, api.city().top(c.x, c.z) + .12, c.z); mk.visible = true; $('jobK').textContent = c.kind ? `Next parcel, ${c.kind}` : 'Next parcel'; $('jobN').textContent = c.name; }
  const flat = (x, z) => { let t = api.city().top(x, z); for (const p of PROPS) if (Math.hypot(x - p.x, z - p.z) < p.r) t = Math.max(t, p.top); return Math.abs(x) > 134 || z > 78 || z < -70 ? -60 : t; };

  function drop() { if (mode !== 'fly' || dead > 0 || cd > 0) return; cd = .55; const g = new THREE.Group(); const b = new THREE.Mesh(pg, pm); g.add(b, new THREE.Mesh(new THREE.BoxGeometry(.44, .34, .08), sm)); const ch = new THREE.Mesh(new THREE.SphereGeometry(.55, 14, 6, 0, 6.3, 0, 1.2), cm); ch.position.y = .55; ch.scale.setScalar(.01); g.add(ch); g.traverse(o => o.castShadow = true); g.position.copy(pos).y -= .4; g.v = dropV(); g.ch = ch; g.t = 0; scene.add(g); boxes.push(g); snd.tone([420, 300], .12, 'triangle', .15); }
  const dropV = () => vel.clone().multiplyScalar(.75).setY(Math.min(vel.y * .5, 0)), stepV = (v, dt) => { v.y = Math.max(v.y - G * dt, -11); v.x += (api.wind().x * 1.2 - v.x) * dt * .5; v.z += (api.wind().y * 1.2 - v.z) * dt * .5; };
  function land(b) { const d = Math.hypot(b.position.x - target.x, b.position.z - target.z); puff(b.position, 5, '#d8cfbd', .5);
    if (d < 1.95) { const bull = d < .75, pts = (bull ? 100 : d < 1.3 ? 60 : 40) * combo; score += pts; count++; combo = Math.min(5, combo + 1); const add = Math.max(6, (bull ? 14 : 11) - count * .35); time = Math.min(maxT, time + add); pop(bull ? `Bullseye +${pts}` : `Delivered +${pts}`); snd.tone(bull ? [660, 880, 1320] : [560, 840], .35); puff(b.position, 10, bull ? '#ffd27a' : '#c8301f'); next(); return true; }
    combo = 1; pop(`${Math.round(d * 10)} m off`); snd.tone([200, 150], .25, 'triangle'); return false; }
  function crash(water) { dead = 1.4; combo = 1; time = Math.max(0, time - 5); puff(pos, 14, '#cbbfae', 1.3); snd.burst(700, .6, .6); pop('Crash, 5 seconds lost'); P.g.visible = false; aim.visible = false; }

  function start() { pool = targets(); best = +(localStorage.getItem(bestKey()) || 0); score = count = 0; combo = 1; time = maxT; target = null; mode = 'fly'; dead = 0; intro = 1.6; pos.copy(home); yaw = .72; pitch = .32; roll = 0; speed = 6; P.g.visible = true; next(); $('hud').hidden = false; document.body.classList.add('play'); $('card').hidden = true; snd.start(); $('gl').focus?.(); pop('Drop it on the ring'); }
  function stop(show) { mode = 'desk'; mk.visible = aim.visible = false; $('hud').hidden = true; document.body.classList.remove('play'); snd.engine(0); boxes.splice(0).forEach(b => scene.remove(b)); pos.copy(home); yaw = .5; pitch = roll = 0; P.g.visible = true;
    if (show) { const rec = score > best; if (rec) localStorage.setItem(bestKey(), score); $('cardT').textContent = rec && best ? 'New best' : count ? `${score} points` : 'The mail is late'; $('cardP').textContent = `${rec && best ? score + ' points. ' : ''}${count} parcel${count === 1 ? '' : 's'} delivered around ${api.placeName()}.\n${rec ? (best ? `Old best was ${best}.` : 'That is the score to beat here.') : `Best here is ${best}.`}`; $('cGo').textContent = 'Fly again'; $('card').hidden = false; $('cGo').focus(); } api.onStop(); }

  const kd = (e, v) => { if (mode !== 'fly') return; const k = e.code; if (/Arrow|Space|Key[WASD]|Shift/.test(k)) { keys[k] = v; e.preventDefault(); if (v && k === 'Space' && !e.repeat) drop(); } if (k === 'Escape' && v) stop(false); };
  addEventListener('keydown', e => kd(e, true)); addEventListener('keyup', e => kd(e, false)); addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
  const st = $('stick'), sm2 = e => { const r = st.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1, l = Math.max(1, Math.hypot(x, y)); touch.x = x / l; touch.y = y / l; st.firstElementChild.style.transform = `translate(${touch.x * 44}px,${touch.y * 44}px)`; }, end = () => { touch.x = touch.y = 0; st.firstElementChild.style.transform = ''; };
  st.addEventListener('pointerdown', e => { st.setPointerCapture(e.pointerId); sm2(e); }); st.addEventListener('pointermove', e => st.hasPointerCapture(e.pointerId) && sm2(e)); st.addEventListener('pointerup', end); st.addEventListener('pointercancel', end);
  $('tDrop').addEventListener('pointerdown', drop); $('tBoost').addEventListener('pointerdown', () => touch.boost = true); for (const e of ['pointerup', 'pointercancel', 'pointerleave']) $('tBoost').addEventListener(e, () => touch.boost = false); $('quit').addEventListener('click', () => stop(false));
  $('cGo').addEventListener('click', start); $('cNo').addEventListener('click', () => { $('card').hidden = true; });

  const cp = new V3(), look = new V3(), tmp = new V3(), fwd = new V3();
  function tick(dt) {
    for (let i = puffs.length; i--;) { const p = puffs[i]; p.t += dt * 1.3; p.v.multiplyScalar(1 - dt * 3); p.position.addScaledVector(p.v, dt); p.scale.setScalar(.5 + p.t * 1.6); p.material.opacity = Math.max(0, 1 - p.t); if (p.t > 1) { scene.remove(p); p.material.dispose(); puffs.splice(i, 1); } }
    const blink = .3 + (U.uTime.value % 1.2 < .16 ? 1 : 0); P.nav.forEach(n => n.scale.setScalar(.7 + blink)); P.beam.intensity = mode === 'fly' ? U.uNight.value * 26 : 0; P.disc.visible = mode === 'fly';
    if (mode !== 'fly') { P.g.position.copy(home); P.g.rotation.set(.1, yaw, 0, 'YXZ'); return; }
    P.prop.rotation.z += dt * 38; cd -= dt; if (intro > 0) intro -= dt; else time -= dt;
    for (let i = boxes.length; i--;) { const b = boxes[i]; b.t += dt; if (b.done) { if (b.t > 6) { b.scale.multiplyScalar(1 - dt * 5); if (b.scale.x < .05) { scene.remove(b); boxes.splice(i, 1); } } continue; } stepV(b.v, dt); b.position.addScaledVector(b.v, dt); b.rotation.y += dt * 2; b.ch.scale.setScalar(clamp(b.t * 3 - .4, .01, 1)); const g = flat(b.position.x, b.position.z); if (b.position.y < g + .16) { b.position.y = g + .16; b.done = true; b.t = 0; b.remove(b.ch); land(b); } }
    if (dead > 0) { dead -= dt; if (dead <= 0) { pos.y = Math.max(flat(pos.x, pos.z), api.city().relief) + 9; pitch = roll = 0; speed = 8; P.g.visible = true; } }
    else {
      const ix = clamp((keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0) + touch.x, -1, 1), iy = clamp((keys.ArrowUp || keys.KeyW ? 1 : 0) - (keys.ArrowDown || keys.KeyS ? 1 : 0) - touch.y, -1, 1), bo = keys.ShiftLeft || keys.ShiftRight || touch.boost;
      boost += ((bo ? 1 : 0) - boost) * dt * 4; roll += (-ix * 1.05 - roll) * Math.min(1, dt * 5); let tp = iy * .72; if (pos.y > 27) tp = Math.min(tp, -.25); if (intro > .7) tp = .4; pitch += (tp - pitch) * Math.min(1, dt * 3.6);
      let turn = roll * 1.75; const R = Math.hypot(pos.x, pos.z); if (R > 66) { const h = Math.atan2(pos.x, pos.z); let d = Math.atan2(Math.sin(h - yaw), Math.cos(h - yaw)); turn += clamp(d * 2.4, -2.6, 2.6) * clamp((R - 66) / 8, 0, 1); }
      yaw += turn * dt; speed += (9 + boost * 7 - Math.sin(pitch) * 3 - speed) * dt * 2.2; fwd.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)); const gust = 1 + .5 * Math.sin(U.uTime.value * 1.7); vel.copy(fwd).multiplyScalar(speed); vel.x += api.wind().x * gust; vel.z += api.wind().y * gust; pos.addScaledVector(vel, dt);
      const nose = tmp.copy(pos).addScaledVector(fwd, .6), g = Math.max(flat(nose.x, nose.z), flat(pos.x, pos.z)); if (intro <= 0 && pos.y - .34 < g) crash(); else if (intro > 0) pos.y = Math.max(pos.y, g + .8);
      P.g.position.copy(pos); P.g.rotation.set(pitch, yaw, roll, 'YXZ');
      const sp = tmp.copy(pos); sp.y -= .4; const sv = dropV(); let s = 0; while (s++ < 160) { stepV(sv, .03); sp.addScaledVector(sv, .03); if (sp.y < flat(sp.x, sp.z) + .16) break; } aim.visible = s < 160; aim.position.set(sp.x, flat(sp.x, sp.z) + .15, sp.z); const hit = Math.hypot(sp.x - target.x, sp.z - target.z) < 1.8; aim.material.color.set(hit ? '#7dff8a' : '#ffffff'); aim.scale.setScalar(hit ? 1.35 : 1);
    }
    snd.engine(dead > 0 ? 0 : 1, .8 + speed * .035 + pitch * .12);
    const back = 5.4 + boost * 1.4; cp.set(pos.x + Math.sin(yaw) * back, pos.y + 1.75 - pitch * 1.4, pos.z + Math.cos(yaw) * back); cp.y = Math.max(cp.y, flat(cp.x, cp.z) + .7); const k = 1 - Math.exp(-dt * (intro > 0 ? 2.6 : 6)); camera.position.lerp(cp, k); look.lerp(tmp.copy(pos).addScaledVector(fwd, 5.5).setY(pos.y + .25 + pitch * 2), 1 - Math.exp(-dt * 9)); camera.up.set(Math.sin(roll) * Math.cos(yaw) * -.18, 1, Math.sin(roll) * Math.sin(yaw) * .18); camera.lookAt(look);
    const d = Math.hypot(pos.x - target.x, pos.z - target.z); $('jobD').textContent = `${Math.round(d * 10)} m away`; $('tSec').textContent = Math.ceil(Math.max(0, time)); $('tBar').style.width = time / maxT * 100 + '%'; $('timer').className = time < 12 ? 'low' : ''; $('score').textContent = score; $('combo').textContent = combo > 1 ? `next ×${combo}` : '';
    // arrow when the target is off screen
    camera.updateMatrixWorld(); const q = tmp.copy(mk.position).setY(mk.position.y + 1).project(camera), a = $('arrow'), off = q.z > 1 || Math.abs(q.x) > .92 || Math.abs(q.y) > .9; a.style.display = off ? '' : 'none'; if (off) { const c = tmp.copy(mk.position).applyMatrix4(camera.matrixWorldInverse), an = Math.atan2(c.x, -c.z), W = innerWidth, H = innerHeight, x = W / 2 + Math.sin(an) * W * .36, y = H * .44 - Math.cos(an) * H * .22; a.style.transform = `translate(${x}px,${y}px) rotate(${an}rad)`; }
    if (time <= 0) { snd.tone([500, 400, 300], .5, 'triangle'); stop(true); }
  }
  return { tick, start, stop, get flying() { return mode === 'fly'; }, focus: () => camera.position.distanceTo(pos), set look(v) { look.copy(v); }, dbg: { pos, set: (x, y, z, a) => { pos.set(x, y, z); yaw = a; intro = 0; }, target: () => target } };
}
