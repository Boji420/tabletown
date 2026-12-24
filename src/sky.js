// A physically based sky: Rayleigh, Mie and ozone single scattering plus a cheap multiple-scattering term,
// baked to a small lookup whenever the sun moves. The haze, the fog and the reflections all read from it.
import * as THREE from 'three';
import { U, NOISE } from './shade.js';
const VS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
export const SKYMAP = `vec2 skyUV(vec3 d){float e=asin(clamp(d.y,-1.,1.))/1.5708;return vec2(atan(d.x,-d.z)/6.28319+.5,.5+.5*sign(e)*sqrt(abs(e)));}`;
export function makeSky(r) {
  const rt = new THREE.WebGLRenderTarget(256, 160, { type: THREE.HalfFloatType, depthBuffer: false }); rt.texture.wrapS = THREE.RepeatWrapping;
  const u = { uSun: { value: new THREE.Vector3(0, 1, 0) }, uTurb: { value: 1 }, uOver: { value: 0 }, uNight: U.uNight };
  const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, depthTest: false, depthWrite: false, fragmentShader: `varying vec2 vUv;uniform vec3 uSun;uniform float uTurb,uOver,uNight;
    const float R0=6371.,R1=6431.;const vec3 bR=vec3(5.8,13.5,33.1)*1e-3,bO=vec3(.65,1.881,.085)*1e-3;
    vec2 sph(vec3 o,vec3 d,float r){float b=dot(o,d),c=dot(o,o)-r*r,h=b*b-c;if(h<0.)return vec2(-1.);h=sqrt(h);return vec2(-b-h,-b+h);}
    vec3 dens(float h){return vec3(exp(-h/8.),exp(-h/1.2)*uTurb,max(0.,1.-abs(h-25.)/15.));}
    vec3 ext(vec3 t){return exp(-(bR*t.x+vec3(4.4e-3)*t.y+bO*t.z));}
    void main(){float e=(vUv.y-.5)*2.;e=sign(e)*e*e*1.5708;float a=(vUv.x-.5)*6.28319;vec3 d=vec3(sin(a)*cos(e),sin(max(e,.002)),-cos(a)*cos(e));d=normalize(d);vec3 o=vec3(0.,R0+.35,0.);float L=sph(o,d,R1).y;vec2 g=sph(o,d,R0);if(g.x>0.)L=min(L,g.x);
      float mu=dot(d,uSun),pR=.0596831*(1.+mu*mu),gg=.78,pM=.1193662*((1.-gg*gg)*(1.+mu*mu))/((2.+gg*gg)*pow(1.+gg*gg-2.*gg*mu,1.5));vec3 sR=vec3(0),sM=vec3(0),ms=vec3(0),od=vec3(0);float t=0.;
      for(int i=0;i<28;i++){float f=(float(i)+.5)/28.,f0=float(i)/28.,f1=float(i+1)/28.;float t0=L*f0*f0,t1=L*f1*f1,dt=t1-t0;vec3 p=o+d*(L*f*f);float h=length(p)-R0;vec3 k=dens(h)*dt;od+=k;float sg=sph(p,uSun,R0).x;vec3 so=vec3(0);float sl=sph(p,uSun,R1).y;for(int j=0;j<7;j++){float g0=(float(j)+.5)/7.;vec3 q=p+uSun*sl*g0*g0;so+=dens(max(0.,length(q)-R0))*sl*2.*g0/7.;}vec3 T=ext(od+so)*(sg>0.?smoothstep(-.12,.0,dot(normalize(p),uSun)):1.);sR+=T*k.x;sM+=T*k.y;ms+=ext(od+so*.35)*(k.x*bR+k.y*4e-3)*smoothstep(-.22,.1,uSun.y);}
      vec3 c=21.*(sR*bR*pR+sM*4e-3*pM)+ms*1.55;c*=mix(vec3(1.02,.93,1.02),vec3(1.),smoothstep(.0,.32,uSun.y));float l=dot(c,vec3(.25,.6,.15));c=mix(c,vec3(.93,.98,1.05)*l*(.75+.35*max(d.y,0.)),uOver*.88);c*=1.-uOver*.42;
      c+=vec3(.006,.0095,.021)*(1.+.8*exp(-max(d.y,0.)*6.))+vec3(.05,.03,.014)*uNight*exp(-max(d.y,0.)*9.)*(.6+uOver);gl_FragColor=vec4(c,1.);}` });
  const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat), sc = new THREE.Scene(), cam = new THREE.Camera(); q.frustumCulled = false; sc.add(q);
  const du = { tSky: { value: rt.texture }, uSun: u.uSun, uOver: u.uOver, uNight: U.uNight, uTime: U.uTime, uDisc: { value: new THREE.Color() }, uMoon: { value: new THREE.Vector3(0, 1, 0) }, uGround: { value: new THREE.Color() } };
  const domeMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: du, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position.z=gl_Position.w*.999999;}', fragmentShader: `varying vec3 d;uniform sampler2D tSky;uniform vec3 uSun,uDisc,uMoon,uGround;uniform float uOver,uNight,uTime;${NOISE}${SKYMAP}
    void main(){vec3 n=normalize(d);vec3 c=texture2D(tSky,skyUV(vec3(n.x,max(n.y,.001),n.z))).rgb;if(n.y<0.)c=mix(c,uGround,smoothstep(0.,-.06,n.y));float s=dot(n,uSun);c+=uDisc*(smoothstep(.99996,.99999,s)*60.+pow(max(s,0.),1800.)*1.2);
      if(uNight>.2&&n.y>0.){vec3 p=n*170.;vec3 i=floor(p);float h=h21(i.xy+i.z*17.3);vec3 f=fract(p)-.5;float st=step(.985,h)*smoothstep(.34,.0,length(f))*(.35+3.*pow(fract(h*917.),7.))*(.75+.25*sin(uTime*3.+h*900.));c+=st*uNight*(1.-uOver)*smoothstep(0.,.25,n.y)*.55;float m=dot(n,uMoon);c+=uNight*(1.-uOver*.9)*(smoothstep(.99990,.99994,m)*vec3(2.6,2.7,2.9)*(.75+.35*vn(n.xy*420.))+pow(max(m,0.),700.)*.09);}
      gl_FragColor=vec4(c,1.);}` });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(500, 64, 40), domeMat); dome.frustumCulled = false; dome.renderOrder = -10; dome.visible = false;
  const env = new THREE.Scene(); env.add(new THREE.Mesh(new THREE.SphereGeometry(5, 64, 40), domeMat));
  return { tex: rt.texture, u, du, dome, env, bake() { const p = r.getRenderTarget(); r.setRenderTarget(rt); r.render(sc, cam); r.setRenderTarget(p); } };
}
