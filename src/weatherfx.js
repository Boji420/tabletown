// Rain and snow that fall only over the slab, plus lightning.
import * as THREE from 'three';
import { U } from './shade.js';
import { SIZE, HALF } from './data.js';
export function makeWeather(scene, small) {
  const uCen = { value: new THREE.Vector3() }, uBox = { value: SIZE }; const mk = (n, snow) => {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const a = new Float32Array(n * 4); for (let i = 0; i < a.length; i++) a[i] = Math.random(); g.setAttribute('aR', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = 0;
    const u = { ...U, uTopY: { value: 17 }, uLight: { value: new THREE.Color() }, uCen, uBox };
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: u, vertexShader: `attribute vec4 aR;uniform float uTime,uTopY,uGrow,uBox;uniform vec3 uCen;uniform vec2 uWind;varying vec2 q;varying float a;
      void main(){q=position.xy;vec3 p;p.xz=(aR.xy-.5)*uBox;float sp=${snow ? '(1.6+aR.w*1.3)' : '(34.+aR.w*12.)'};float y=mod(aR.z*uTopY-uTime*sp,uTopY);p.y=y;float f=uTopY-y;vec2 sl=uWind*${snow ? '.32' : '.045'};p.xz+=sl*f;${snow ? 'p.xz+=.5*vec2(sin(uTime*(.8+aR.w)+aR.x*40.),cos(uTime*(.7+aR.z)+aR.y*40.));' : ''}
      p.xz=mod(p.xz-uCen.xz+uBox*.5,uBox)-uBox*.5+uCen.xz;p.y+=uCen.y;vec3 V=cameraPosition-p;float dist=length(V);V/=dist;vec3 D=normalize(vec3(-sl.x,1.,-sl.y));vec3 S=normalize(cross(D,V));float w=max(${snow ? '.055+.05*aR.w' : '.009'},dist*${snow ? '.0007' : '.00038'});
      ${snow ? 'vec3 UP=cross(V,S);p+=S*position.x*w+UP*(position.y*2.-1.)*w;' : 'p+=S*position.x*w+D*position.y*1.35;'}a=smoothstep(0.,1.,f)*uGrow*smoothstep(.25,1.6,dist);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
      fragmentShader: `uniform vec3 uLight;varying vec2 q;varying float a;void main(){${snow ? 'float r=length(vec2(q.x,q.y*2.-1.));float k=smoothstep(1.,.35,r)*.95;' : 'float k=(1.-abs(q.x))*.2*smoothstep(0.,.4,q.y)*smoothstep(1.,.7,q.y);'}gl_FragColor=vec4(uLight,k*a);}` })); m.frustumCulled = false; m.renderOrder = 5; scene.add(m); return { m, g, u, n };
  };
  const rain = mk(small ? 5000 : 15000, false), snow = mk(small ? 4500 : 13000, true);
  const boltG = new THREE.BufferGeometry(), bolt = new THREE.Mesh(boltG, new THREE.MeshBasicMaterial({ color: new THREE.Color(14, 16, 22), side: THREE.DoubleSide })); bolt.visible = false; bolt.frustumCulled = false; scene.add(bolt);
  let next = 3, fl = 0;
  return {
    around(p, box, h) { uBox.value = p ? box : SIZE; if (p) uCen.value.set(p.x, p.y - h / 2, p.z); else uCen.value.set(0, 0, 0); },
    set(r, s, topY) { rain.g.instanceCount = r * rain.n | 0; snow.g.instanceCount = s * snow.n | 0; rain.m.visible = r > 0; snow.m.visible = s > 0; rain.u.uTopY.value = snow.u.uTopY.value = topY; },
    light(c) { rain.u.uLight.value.copy(c).multiplyScalar(.85); snow.u.uLight.value.copy(c).multiplyScalar(1.15); },
    tick(dt, thunder, city, onStrike) {
      fl = Math.max(0, fl - dt * 3.2); U.uFlash.value = fl * (.6 + .4 * Math.sin(fl * 47)); bolt.visible = fl > .55; if (!thunder) return; next -= dt;
      if (next < 0 && city) { next = 3.5 + Math.random() * 8; fl = 1; const p = []; const x0 = (Math.random() - .5) * SIZE * .7, z0 = (Math.random() - .5) * SIZE * .7, h = rain.u.uTopY.value + 2, g = city.top(x0, z0); const seg = (x, y, z, X, Y, Z, w) => p.push(x - w, y, z, x + w, y, z, X, Y, Z, x, y, z - w, x, y, z + w, X, Y, Z); let x = x0 + 3 * (Math.random() - .5), z = z0 + 3 * (Math.random() - .5), y = h; for (let i = 1; i <= 12; i++) { const Y = h + (g - h) * i / 12, X = i === 12 ? x0 : x0 + (Math.random() - .5) * 2.6, Z = i === 12 ? z0 : z0 + (Math.random() - .5) * 2.6; seg(x, y, z, X, Y, Z, .07); if (Math.random() < .4) seg(X, Y, Z, X + (Math.random() - .5) * 5, Y - 2.4, Z + (Math.random() - .5) * 5, .035); x = X; y = Y; z = Z; } boltG.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); onStrike?.(); }
    },
  };
}
