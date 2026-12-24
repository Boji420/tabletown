// The desk, the things on it, and the out-of-focus room behind.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { U, patch, NOISE } from './shade.js';
export const DESK = -5.2;
export const PROPS = [{ x: 58, z: -20, r: 4.4, top: 4.6 }, { x: -57, z: -34, r: 2, top: 36 }];
const std = (color, roughness = .6, metalness = 0, o = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...o });

export function makeRoom(scene) {
  const g = new THREE.Group(); scene.add(g);
  const M = (geo, mat, x = 0, y = 0, z = 0, cast = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; g.add(m); return m; };
  const wood = patch(std('#6b4429', .5), { fHead: 'uniform float uLampOn;', uniforms: { uLampOn: { value: 0 } }, color: `
    vec2 w=vP.xz;float pl=floor(w.y/21.);w.x+=h21(vec2(pl,3.))*90.;float r=fbm(vec2(w.x*.018,w.y*.16)+pl*7.);float ring=.5+.5*sin((w.y*.55+r*16.+fbm(w*.03)*8.)*1.9);float gr=vn(vec2(w.x*.35,w.y*9.))*.5+vn(vec2(w.x*.9,w.y*23.))*.5;
    diffuseColor.rgb=mix(vec3(.115,.055,.028),vec3(.27,.145,.075),ring*.55+r*.6);diffuseColor.rgb*=.72+.5*gr;diffuseColor.rgb*=1.-.75*smoothstep(.12,.0,abs(fract(w.y/21.)-.0)*21.);`, rough: 'roughnessFactor=.36+.3*gr;' }, 'wood');
  M(new RoundedBoxGeometry(270, 5, 150, 3, 1), wood, 0, DESK - 2.5, 4, false);
  // plinth and brass plate
  M(new RoundedBoxGeometry(73.4, 2.2, 73.4, 4, .35), std('#17130f', .38), 0, DESK + 1.1, 0);
  const plateMat = std('#ffffff', .3, .95), plate = M(new RoundedBoxGeometry(27, 1.35, .25, 2, .08), [std('#b8924e', .32, .95), std('#b8924e', .32, .95), std('#b8924e', .32, .95), std('#b8924e', .32, .95), plateMat, plateMat], 0, DESK + 1.12, 36.75, false);
  // the drawing sheet
  const paperMat = std('#e9e1cd', .92), paper = M(new THREE.PlaneGeometry(122, 91.5), paperMat, 5, DESK + .04, 4, false); paper.rotation.set(-Math.PI / 2, 0, -.05);
  // mug
  const cup = std('#dcd6c8', .28), pr = [[0, 0], [3.4, 0], [3.8, .4], [4, 2], [4, 9.4], [3.75, 9.6], [3.6, 9.3], [3.6, 1], [0, .8]].map(p => new THREE.Vector2(...p));
  M(new THREE.LatheGeometry(pr, 48), cup, 58, DESK, -20); const cof = M(new THREE.CircleGeometry(3.6, 40), std('#1c0d06', .08), 58, DESK + 8.1, -20, false); cof.rotation.x = -Math.PI / 2; const h = M(new THREE.TorusGeometry(2.5, .55, 12, 30, Math.PI * 1.15), cup, 61.4, DESK + 5.1, -20); h.rotation.set(0, -.35, -Math.PI * .57);
  // notebook, pencil, steel rule
  const nb = M(new RoundedBoxGeometry(21, 1.6, 29, 3, .3), std('#23392f', .75), -66, DESK + .85, 12); nb.rotation.y = .28; const el = M(new THREE.BoxGeometry(.8, 1.72, 29.2), std('#0f1512', .8), -66 + 7.4 * Math.cos(.28), DESK + .85, 12 - 7.4 * Math.sin(.28), false); el.rotation.y = .28;
  const pen = new THREE.Group(), pc = (geo, mat, y) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; m.castShadow = m.receiveShadow = true; pen.add(m); };
  pc(new THREE.CylinderGeometry(.38, .38, 14, 6), std('#c8301f', .35), 0); pc(new THREE.CylinderGeometry(.38, .06, 1.7, 12), std('#d9b98a', .8), -7.85); pc(new THREE.CylinderGeometry(.4, .4, 1, 12), std('#b9b4a8', .3, .9), 7.5); pc(new THREE.CylinderGeometry(.38, .38, .8, 12), std('#d98f86', .9), 8.4);
  pen.position.set(-52, DESK + .4, 36); pen.rotation.set(Math.PI / 2, 0, 1.1); g.add(pen);
  // angle lamp
  const blk = std('#1d2a2c', .38, .3), br = std('#b8924e', .3, .95), lx = -57, lz = -34, rod = (a, b, r, m) => { const v = new THREE.Vector3().subVectors(b, a), o = M(new THREE.CylinderGeometry(r, r, v.length(), 12), m); o.position.copy(a).addScaledVector(v, .5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize()); return o; };
  const A = new THREE.Vector3(lx, DESK + 1.4, lz), B = new THREE.Vector3(lx - 9, DESK + 27, lz - 4), C = new THREE.Vector3(lx + 14, DESK + 45, lz + 4);
  M(new THREE.CylinderGeometry(8, 8.5, 1.5, 48), blk, lx, DESK + .75, lz); rod(A, B, .5, blk); rod(B, C, .45, blk); for (const p of [A, B, C]) M(new THREE.SphereGeometry(1, 20, 14), br, p.x, p.y, p.z);
  const aim = new THREE.Vector3(8, 0, 6), dir = aim.clone().sub(C).normalize(), sh = [[1.5, 0], [2, .4], [2.4, 2.4], [6.2, 8.6], [6.4, 9.2], [6.2, 9.2], [2.1, 2.8], [0, 2.6]].map(p => new THREE.Vector2(...p));
  const shade = M(new THREE.LatheGeometry(sh, 48), std('#1d2a2c', .38, .3, { side: THREE.DoubleSide }), C.x, C.y, C.z); shade.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  const bulbMat = new THREE.MeshBasicMaterial({ color: '#000' }), bulb = new THREE.Mesh(new THREE.SphereGeometry(1.7, 20, 14), bulbMat); bulb.position.copy(C).addScaledVector(dir, 5.2); g.add(bulb);
  const spot = new THREE.SpotLight('#ffc98a', 0, 0, .78, .75, 1.1); spot.position.copy(C).addScaledVector(dir, 9); spot.target.position.copy(aim); scene.add(spot, spot.target);

  const sky = { uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uAmb: { value: 1 }, uNight: U.uNight, uLampG: { value: 0 } };
  const domeMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: sky, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position.z=gl_Position.w*.99999;}', fragmentShader: `varying vec3 d;uniform vec3 uTop,uHor;uniform float uAmb,uNight,uLampG;${NOISE}
    float bar(float x,float c,float w,float b){return smoothstep(w+b,w-b,abs(x-c));}
    vec3 outside(float a,float e){vec3 s=mix(uHor,uTop,smoothstep(-.05,.75,e));float sk=.02+.1*vn(vec2(a*7.,1.))+.05*vn(vec2(a*19.,4.));s=mix(s,mix(uHor*.25,uHor*.5,.4),smoothstep(sk+.03,sk-.03,e));
      vec2 g=vec2(a,e)*17.,c=floor(g),f=fract(g)-.5;float k=h21(c);vec2 o=(vec2(h21(c+3.),h21(c+8.))-.5)*.4;float b=smoothstep(.27,.22,length(f-o))*step(.6,k)*step(e,.12);return s+b*uNight*mix(vec3(1.,.5,.18),vec3(1.,.85,.6),h21(c+1.))*(.25+k*.6);}
    void main(){vec3 n=normalize(d);float a=atan(n.x,-n.z),e=n.y;vec3 wall=mix(vec3(.2,.155,.12),vec3(.33,.27,.215),smoothstep(-.4,.9,e))*uAmb;
      wall*=.8+.35*exp(-pow(abs(a)-.9,2.)*1.5);wall+=vec3(1.,.55,.24)*uLampG*.12*exp(-3.*length(vec2(a+.75,e-.12)));
      float s=a>0.?a-2.05:a+2.05;float sh=smoothstep(.62,.55,abs(s))*smoothstep(-.3,-.24,e)*smoothstep(.62,.56,e);if(sh>0.){float r=fract(e*5.2);vec2 c=vec2(floor(a*38.),floor(e*5.2));float q=h21(c);vec3 bk=mix(vec3(.3,.09,.06),vec3(.08,.16,.2),step(.35,q));bk=mix(bk,vec3(.42,.35,.23),step(.62,q));bk=mix(bk,vec3(.08),step(.85,q));bk*=smoothstep(.0,.12,r)*smoothstep(.62+q*.3,.5+q*.3,r)*.9+.1;wall=mix(wall,bk*uAmb*.8,sh*.9);}
      float w=0.;for(int i=-1;i<=1;i++)w+=bar(a,float(i)*.52,.22,.022);float v=bar(e,.16,.47,.022);w*=v;w*=1.-.8*bar(e,.3,.006,.018);
      float b=0.;for(int i=-1;i<=1;i+=2)b+=bar(a,3.14159*float(i),.7,.05);w=max(w,b*bar(e,.3,.35,.03));
      gl_FragColor=vec4(mix(wall,outside(a,e),min(w,1.)),1.);}` });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(500, 48, 32), domeMat); dome.frustumCulled = false; dome.renderOrder = -10; scene.add(dome);
  const envScene = new THREE.Scene(); envScene.add(new THREE.Mesh(new THREE.SphereGeometry(5, 48, 32), domeMat));

  const setPlate = text => { const c = document.createElement('canvas'); c.width = 2048; c.height = 102; const x = c.getContext('2d'); x.fillStyle = '#c19a55'; x.fillRect(0, 0, 2048, 102); for (let i = 0; i < 700; i++) { x.fillStyle = `rgba(${Math.random() > .5 ? '255,235,190' : '80,50,10'},.05)`; x.fillRect(0, Math.random() * 102, 2048, 1); } let fs = 62; x.textAlign = 'center'; x.textBaseline = 'middle'; const T = text.toUpperCase(); do x.font = `${fs}px Marcellus, serif`; while (x.measureText(T).width > 1880 && (fs -= 3) > 20); x.fillStyle = 'rgba(255,240,205,.7)'; x.fillText(T, 1024, 55); x.fillStyle = '#2c1d08'; x.fillText(T, 1024, 53); for (const i of [30, 2018]) { x.beginPath(); x.arc(i, 51, 11, 0, 7); x.fillStyle = '#6d4f20'; x.fill(); }
    plateMat.map?.dispose(); plateMat.map = new THREE.CanvasTexture(c); plateMat.map.colorSpace = THREE.SRGBColorSpace; plateMat.map.anisotropy = 8; plateMat.needsUpdate = true; };
  const setPaper = t => { paperMat.map?.dispose(); paperMat.map = t; paperMat.color.set('#fff'); paperMat.needsUpdate = true; };
  return { spot, bulbMat, sky, dome, envScene, setPlate, setPaper };
}
