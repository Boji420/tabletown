// Shared uniforms and the shader patches that make plain meshes react to hour, rain, snow and growth.
import * as THREE from 'three';
export const U = { uTime: { value: 0 }, uNight: { value: 0 }, uLit: { value: 0 }, uWet: { value: 0 }, uSnow: { value: 0 }, uRain: { value: 0 }, uGrow: { value: 1 }, uWind: { value: new THREE.Vector2() }, uCloud: { value: 0 }, uFlash: { value: 0 }, uReal: { value: 0 } };
export const NOISE = `
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){return vn(p)*.5+vn(p*2.1+7.)*.25+vn(p*4.3+3.)*.125+vn(p*8.7)*.0625;}
`;
const UNI = Object.entries(U).map(([k, v]) => `uniform ${v.value.isVector2 ? 'vec2' : 'float'} ${k};`).join('\n');
export function patch(mat, { vHead = '', vBody = '', fHead = '', color = '', rough = '', emit = '', normal = '', uniforms = {} }, key) {
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${UNI}\nvarying vec3 vP;\n${vHead}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${vBody}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n{vec4 q=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nq=instanceMatrix*q;\n#endif\nvP=(modelMatrix*q).xyz;}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${UNI}\nvarying vec3 vP;\n${NOISE}\n${fHead}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${color}`).replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${rough}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${normal}`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${emit}`);
  };
  mat.customProgramCacheKey = () => key; return mat;
}
export const GROW = `float gt=clamp(uGrow*2.-dist*.0125,0.,1.);float gk=gt<=0.?0.:1.+2.2*pow(gt-1.,3.)+1.2*pow(gt-1.,2.);`;
export function depthMat(vHead, vBody, key, frag) { // frag: { uniforms, head, body } for cut-out leaves
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = s => { Object.assign(s.uniforms, U, frag?.uniforms); if (frag) s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${frag.head}`).replace('#include <alphatest_fragment>', `#include <alphatest_fragment>\n${frag.body}`); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${UNI}\n${vHead}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${vBody}`); };
  m.customProgramCacheKey = () => key; return m;
}
