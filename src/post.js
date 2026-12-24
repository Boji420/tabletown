// Image pipeline: HDR scene -> volumetric clouds and fog -> bloom -> lens blur, tone map, grain.
import * as THREE from 'three';
import { U } from './shade.js';
import { HALF, K } from './data.js';

function noise3D() {
  const N = 64, d = new Uint8Array(N ** 3), h = (x, y, z, p) => { const s = Math.sin(((x % p + p) % p) * 127.1 + ((y % p + p) % p) * 311.7 + ((z % p + p) % p) * 74.7 + p * 9.1) * 43758.5453; return s - Math.floor(s); };
  const cells = {}; for (const p of [4, 8, 16]) { const a = cells[p] = []; for (let z = 0; z < p; z++) for (let y = 0; y < p; y++) for (let x = 0; x < p; x++) a.push([h(x, y, z, p), h(x + 5, y, z + 3, p + .5), h(x, y + 7, z, p + .25)]); }
  const wor = (x, y, z, p) => { x *= p; y *= p; z *= p; const a = Math.floor(x), b = Math.floor(y), c = Math.floor(z); let m = 9; for (let k = -1; k < 2; k++) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const q = cells[p][((c + k + p) % p) * p * p + ((b + j + p) % p) * p + (a + i + p) % p], u = a + i + q[0] - x, v = b + j + q[1] - y, w = c + k + q[2] - z, D = u * u + v * v + w * w; if (D < m) m = D; } return 1 - Math.min(1, Math.sqrt(m)); };
  let i = 0; for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) d[i++] = 255 * Math.min(1, Math.max(0, wor(x / N, y / N, z / N, 4) * .62 + wor(x / N, y / N, z / N, 8) * .27 + wor(x / N, y / N, z / N, 16) * .13));
  const t = new THREE.Data3DTexture(d, N, N, N); t.format = THREE.RedFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}
const VS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
const DEPTH = `uniform sampler2D tDepth;uniform float uNear,uFar;float linD(vec2 u){float z=texture2D(tDepth,u).r*2.-1.;return 2.*uNear*uFar/(uFar+uNear-z*(uFar-uNear));}`;

export function makePost(r, scene, camera) {
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), qs = new THREE.Scene(), qc = new THREE.Camera(); quad.frustumCulled = false; qs.add(quad);
  const T = (o = {}) => new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false, ...o });
  const rtS = T({ depthBuffer: true, samples: 4 }); rtS.depthTexture = new THREE.DepthTexture(2, 2, THREE.UnsignedIntType);
  const rtC = T(), rtM = T(), chain = Array.from({ length: 5 }, () => T());
  const sh = (u, f) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: f, depthTest: false, depthWrite: false, toneMapped: false });
  const v = x => ({ value: x }), nf = { tDepth: v(rtS.depthTexture), uNear: v(1), uFar: v(1) };
  const cloud = sh({ ...nf, tN: v(noise3D()), uInv: v(new THREE.Matrix4()), uCam: v(new THREE.Vector3()), uFwd: v(new THREE.Vector3()), uSun: v(new THREE.Vector3(0, 1, 0)), uSunC: v(new THREE.Color()), uAmbC: v(new THREE.Color()), uBase: v(15), uCloud: U.uCloud, uFog: v(0), uFogTop: v(5), uOpen: v(1), uOpenP: v(new THREE.Vector2()), uDrift: v(new THREE.Vector2()), uFlash: U.uFlash, uNight: U.uNight, uFr: v(0), uGrow: U.uGrow }, `
    precision highp sampler3D;varying vec2 vUv;uniform sampler3D tN;uniform mat4 uInv;uniform vec3 uCam,uFwd,uSun,uSunC,uAmbC;uniform float uBase,uCloud,uFog,uFogTop,uOpen,uFlash,uNight,uFr,uGrow;uniform vec2 uOpenP,uDrift;${DEPTH}
    const float TH=11.;
    float dens(vec3 p,bool fine){float t=(p.y-uBase)/TH;if(t<0.||t>1.)return 0.;vec2 a=abs(p.xz);float ed=max(a.x,a.y)/${HALF.toFixed(1)};vec3 q=vec3(p.xz+uDrift,p.y*1.25).xzy*.0125;float n=texture(tN,q).r;float n2=texture(tN,q*2.7+.3).r;
      float cov=uCloud*uGrow*mix(1.,smoothstep(${(14*K).toFixed(1)},${(40*K).toFixed(1)},length(p.xz-uOpenP)),uOpen*.93);float s=smoothstep(0.,.13,t)*smoothstep(1.,.3,t);float d=n*.75+n2*.3-(.98-cov*.66)-(1.-s)*.3-smoothstep(.8,1.06,ed)*.55;
      if(d>0.&&fine)d-=.09*(1.-texture(tN,q*7.+uDrift.xyx*.01).r);return clamp(d*4.5,0.,1.);}
    vec2 box(vec3 o,vec3 i,vec3 a,vec3 b){vec3 t0=(a-o)*i,t1=(b-o)*i,m=min(t0,t1),M=max(t0,t1);return vec2(max(max(m.x,m.y),max(m.z,0.)),min(min(M.x,M.y),M.z));}
    void main(){vec4 w=uInv*vec4(vUv*2.-1.,1.,1.);vec3 rd=normalize(w.xyz/w.w-uCam),ri=1./rd;float md=linD(vUv)/max(dot(rd,uFwd),.01);float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+uFr*.618);vec3 C=vec3(0);float A=1.;float mu=dot(rd,uSun),ph=.55+.75*pow(.5+.5*mu,6.);
      if(uFog>.01){vec2 b=box(uCam,ri,vec3(-${HALF}.,0.,-${HALF}.),vec3(${HALF}.,uFogTop,${HALF}.));b.y=min(b.y,md);if(b.y>b.x){float st=(b.y-b.x)/12.;for(int i=0;i<12;i++){vec3 p=uCam+rd*(b.x+(float(i)+j)*st);float e=smoothstep(${HALF}.,${HALF-8}.,max(abs(p.x),abs(p.z)));float d=uFog*uGrow*e*exp(-p.y/uFogTop*2.6)*(.35+1.3*texture(tN,vec3(p.x+uDrift.x,p.y*2.,p.z+uDrift.y)*.018).r)*.12;float a=1.-exp(-d*st);C+=A*a*(uAmbC*1.05+uSunC*.22*ph+vec3(.22,.12,.05)*uNight*exp(-p.y*.7));A*=1.-a;}}}
      if(uCloud>.02){vec2 b=box(uCam,ri,vec3(-${HALF+1}.,uBase,-${HALF+1}.),vec3(${HALF+1}.,uBase+TH,${HALF+1}.));b.y=min(b.y,md);if(b.y>b.x){float st=min((b.y-b.x)/34.,3.2);float t=b.x+j*st;vec3 cc=vec3(0);float ca=1.;for(int i=0;i<34;i++){if(ca<.03||t>b.y)break;vec3 p=uCam+rd*t;float d=dens(p,true);if(d>.01){float l=0.;for(int k=1;k<4;k++)l+=dens(p+uSun*float(k)*1.15,false);float T=exp(-l*.85)*.85+.15*exp(-l*.2);float hgt=(p.y-uBase)/TH;vec3 L=uSunC*T*ph*1.15+uAmbC*(.45+.65*hgt)+vec3(.12,.06,.025)*uNight*(1.-hgt)+uFlash*vec3(2.2,2.4,3.2)*exp(-length(p.xz-uOpenP*-.5)*.06);float a=1.-exp(-d*st*.75);cc+=ca*a*L;ca*=1.-a;}t+=st;}float near=smoothstep(1.,9.,b.x+ (1.-ca));C+=A*cc;A*=ca;}}
      gl_FragColor=vec4(C,A);}`);
  const comp = sh({ tS: v(rtS.texture), tC: v(rtC.texture), on: v(1), px: v(new THREE.Vector2()) }, `varying vec2 vUv;uniform sampler2D tS,tC;uniform float on;uniform vec2 px;void main(){vec3 c=texture2D(tS,vUv).rgb;if(on>.5){vec4 k=texture2D(tC,vUv)*.28;for(int i=0;i<4;i++){float a=float(i)*1.5708+.6;k+=texture2D(tC,vUv+vec2(cos(a),sin(a))*px*1.6)*.18;}c=c*k.a+k.rgb;}gl_FragColor=vec4(min(c,vec3(40.)),1.);}`);
  const down = sh({ t: v(null), px: v(new THREE.Vector2()), first: v(0) }, `varying vec2 vUv;uniform sampler2D t;uniform vec2 px;uniform float first;void main(){vec3 c=vec3(0);for(int x=0;x<2;x++)for(int y=0;y<2;y++){vec3 s=texture2D(t,vUv+(vec2(x,y)*2.-1.)*px).rgb;if(first>.5){float l=max(s.r,max(s.g,s.b));s*=max(l-1.05,0.)/(l+.4);}c+=s;}gl_FragColor=vec4(c*.25,1.);}`);
  const up = sh({ t: v(null), px: v(new THREE.Vector2()) }, `varying vec2 vUv;uniform sampler2D t;uniform vec2 px;void main(){vec3 c=texture2D(t,vUv).rgb*.25;for(int i=0;i<8;i++){float a=float(i)*.7854;c+=texture2D(t,vUv+vec2(cos(a),sin(a))*px*1.4).rgb*.09375;}gl_FragColor=vec4(c*.85,1.);}`); up.blending = THREE.AdditiveBlending; up.transparent = true;
  const fin = sh({ ...nf, t: v(rtM.texture), tB: v(chain[0].texture), px: v(new THREE.Vector2()), uFocus: v(100), uLens: v(1), uExp: v(1), uFr: v(0), uTaps: v(44) }, `varying vec2 vUv;uniform sampler2D t,tB;uniform vec2 px;uniform float uFocus,uLens,uExp,uFr;uniform int uTaps;${DEPTH}
    float coc(vec2 u){float d=linD(u);return clamp(abs(1./uFocus-1./d)*uFocus*uLens,0.,1.);}
    vec3 aces(vec3 c){c=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*c;c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081);return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*c,0.,1.);}
    void main(){float c0=coc(vUv),d0=linD(vUv);vec3 s=texture2D(t,vUv).rgb;float w=1.;float mx=17.*c0+1.5;if(uLens>.01){float R=17.;float an=.4;for(int i=0;i<uTaps;i++){float r=sqrt((float(i)+.5)/float(uTaps))*R;an+=2.39996;vec2 u=vUv+vec2(cos(an),sin(an))*r*px;float c=coc(u);if(linD(u)>d0)c=min(c,c0*2.);float k=smoothstep(r-1.5,r+1.5,c*R+.0);s+=texture2D(t,u).rgb*k;w+=k;}s/=w;}
      s+=texture2D(tB,vUv).rgb*.32;vec2 q=vUv-.5;s*=1.-dot(q,q)*.75;s=aces(s*uExp);s=mix(s*12.92,1.055*pow(max(s,1e-4),vec3(1./2.4))-.055,step(.0031308,s));float n=fract(sin(dot(gl_FragCoord.xy+uFr*13.,vec2(12.9898,78.233)))*43758.5453);gl_FragColor=vec4(s+(n-.5)*.018,1.);}`);
  let W = 2, H = 2; const pass = (m, rt) => { quad.material = m; r.setRenderTarget(rt); r.render(qs, qc); };
  return {
    cloud: cloud.uniforms, fin: fin.uniforms,
    resize(w, h) { W = w; H = h; rtS.setSize(w, h); rtM.setSize(w, h); rtC.setSize(Math.ceil(w / 2), Math.ceil(h / 2)); chain.forEach((c, i) => c.setSize(Math.max(2, w >> i + 1), Math.max(2, h >> i + 1))); },
    render() {
      r.autoClear = true; r.setRenderTarget(rtS); r.render(scene, camera); r.autoClear = false;
      nf.uNear.value = camera.near; nf.uFar.value = camera.far;
      const c = cloud.uniforms, on = c.uCloud.value > .02 || c.uFog.value > .01; c.uFr.value = fin.uniforms.uFr.value = (c.uFr.value + 1) % 64;
      if (on) { c.uInv.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse); c.uCam.value.setFromMatrixPosition(camera.matrixWorld); camera.getWorldDirection(c.uFwd.value); pass(cloud, rtC); }
      comp.uniforms.on.value = +on; comp.uniforms.px.value.set(2 / W, 2 / H); pass(comp, rtM);
      let src = rtM; chain.forEach((t, i) => { down.uniforms.t.value = src.texture; down.uniforms.px.value.set(.5 / src.width, .5 / src.height); down.uniforms.first.value = +!i; pass(down, t); src = t; });
      for (let i = 4; i > 0; i--) { up.uniforms.t.value = chain[i].texture; up.uniforms.px.value.set(1 / chain[i].width, 1 / chain[i].height); pass(up, chain[i - 1]); }
      fin.uniforms.px.value.set(H / 900 / W, H / 900 / H).multiplyScalar(1); pass(fin, null);
    },
  };
}
