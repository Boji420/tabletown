// Loads the Blender models and facade tiles, and gives them one shared material family.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { patch, depthMat, GROW } from './shade.js';
export const geo = {}, tex = {};
export const LEAF = 8;
const img = async u => { const r = await fetch(u); if (!r.ok) throw new Error(u); return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); };
export async function loadAssets() {
  const [gltf, col, nrm, msk, leaf, card, mc, mn] = await Promise.all([new GLTFLoader().loadAsync('/assets/models.glb'), ...['facade_col', 'facade_nrm', 'facade_msk', 'leaves', 'cards'].map(n => img(`/assets/${n}.png`)), img('/assets/mat_col.webp'), img('/assets/mat_nrm.webp')]);
  gltf.scene.traverse(o => { if (!o.isMesh) return; const g = o.geometry, n = g.attributes.position.count, p = g.attributes.uv1 || g.attributes.uv, a = new Float32Array(n), c = new Float32Array(n * 3), C = g.attributes.color, N = g.attributes.normal, P = g.attributes.position; g.computeBoundingBox(); const h = g.boundingBox.max.y, v = new THREE.Vector3(), w = new THREE.Vector3();
    for (let i = 0; i < n; i++) { a[i] = Math.round(p.getX(i) * 16); c[i * 3] = C.getX(i); c[i * 3 + 1] = C.getY(i); c[i * 3 + 2] = C.getZ(i);
      if (a[i] === LEAF) { v.fromBufferAttribute(P, i).sub(w.set(0, h * .55, 0)); v.y *= .8; v.normalize(); N.setXYZ(i, v.x, v.y * .8 + .25, v.z); } }
    g.setAttribute('aPart', new THREE.BufferAttribute(a, 1)); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.deleteAttribute('uv1'); geo[o.name] = g; });
  // slice the facade sheets into texture arrays, so every tile keeps its own mipmaps
  const px = 256, L = 20, data = im => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0); return x.getImageData(0, 0, im.width, im.height).data; }, A = data(col), B = data(nrm), M = data(msk), W = px * 5, a = new Uint8Array(px * px * 4 * L), b = new Uint8Array(px * px * 4 * L);
  for (let l = 0, o = 0; l < L; l++) for (let y = 0; y < px; y++) for (let x = 0; x < px; x++, o += 4) { const s = (((l / 5 | 0) * px + y) * W + l % 5 * px + x) * 4; a[o] = A[s]; a[o + 1] = A[s + 1]; a[o + 2] = A[s + 2]; a[o + 3] = M[s]; b[o] = B[s]; b[o + 1] = B[s + 1]; b[o + 2] = M[s + 1]; b[o + 3] = 255; }
  // photographed surfaces (Poly Haven, ambientCG, CC0), 16 to a sheet
  const S = 512, sheet = im => { const d = data(im), o = new Uint8Array(S * S * 64); for (let l = 0; l < 16; l++) for (let y = 0; y < S; y++) { const s = (((l >> 2) * S + y) * S * 4 + (l & 3) * S) * 4; o.set(d.subarray(s, s + S * 4), (l * S + y) * S * 4); } return o; };
  for (const [k, d, px, L] of [['fac', a, 256, 20], ['fan', b, 256, 20], ['mat', sheet(mc), S, 16], ['man', sheet(mn), S, 16]]) { const t = tex[k] = new THREE.DataArrayTexture(d, px, px, L); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; }
  { const t = tex.card = new THREE.Texture(card); t.flipY = false; t.anisotropy = 4; t.needsUpdate = true; }
  const t = tex.leaf = new THREE.Texture(leaf); t.flipY = false; t.anisotropy = 4; t.needsUpdate = true;
}
const VH = 'attribute float aPart;varying float vPt;varying vec3 vO,vWN;varying vec2 vU;';
const VB = 'vPt=aPart;vO=position;vWN=normal;vU=uv;\n#ifdef USE_INSTANCING\nvWN=normalize(mat3(instanceMatrix)*normal);\n#endif\n';
const ROUGH = 'float pt=floor(vPt+.5);roughnessFactor=pt<.5?.82:pt<1.5?.28:pt<2.5?.07:pt<4.5?.2:pt<5.5?.32:.75;';
const LAMPS = `float ptl=floor(vPt+.5);if(ptl>2.5&&ptl<3.5)totalEmissiveRadiance+=vec3(6.,5.4,4.)*uNight;else if(ptl>3.5&&ptl<4.5)totalEmissiveRadiance+=vec3(3.2,.1,.05)*uNight;else if(ptl>6.5&&ptl<7.5)totalEmissiveRadiance+=vec3(9.,5.4,2.4)*uNight;`;
// grow: 'rise' pops up with the ground, 'late' waits for the building beneath
export function assetMat(key, { grow = '', body = '', snow = .9, color = '', emit = '' } = {}) {
  const g = grow ? `{float dist=length(instanceMatrix[3].xz);${GROW}transformed*=max(${grow === 'late' ? 'smoothstep(.75,1.,gt)' : 'gk'},.001);}` : '';
  return patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .6, side: THREE.DoubleSide }), { vHead: VH, vBody: VB + '\n#ifdef USE_INSTANCING_COLOR\nif(aPart<.5||aPart>1.5)vColor.rgb=color;\n#endif\n' + body + g, fHead: VH.replace(/attribute[^;]*;/, ''),
    color: `float sn=smoothstep(.35,.8,vWN.y)*uSnow*${snow.toFixed(2)};diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.88,.91,.96),sn);${color}`, rough: ROUGH, normal: 'float ptm=floor(vPt+.5);metalnessFactor=ptm>4.5&&ptm<5.5?.85:0.;', emit: LAMPS + emit }, 'as' + key + grow);
}
const TB = VB + `\n#ifdef USE_INSTANCING_COLOR\nif(aPart<7.5)vColor.rgb=color;\n#endif\n{vec3 ip=instanceMatrix[3].xyz;float dist=length(ip.xz);${GROW}transformed*=max(gk,.001);transformed.xz+=(uWind*.03+vec2(.006))*(sin(uTime*2.2+ip.x*1.7+ip.z*1.1)+.35*sin(uTime*6.1+position.x*9.+ip.z))*transformed.y*transformed.y;}`;
const CUT = 'if(vPt>7.5&&texture2D(uLeaf,vU).a<.42)discard;';
export function treeMaterials() {
  const u = { uLeaf: { value: tex.leaf } };
  const m = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85, side: THREE.DoubleSide }), { uniforms: u, vHead: VH, vBody: TB, fHead: VH.replace(/attribute[^;]*;/, '') + 'uniform sampler2D uLeaf;', color: `
    if(vPt>7.5){vec4 lf=texture2D(uLeaf,vU);if(lf.a<.42)discard;diffuseColor.rgb*=pow(lf.rgb,vec3(1.6))*1.9;}
    float sn=smoothstep(.0,.65,vWN.y)*uSnow*(.55+.45*vn(vP.xz*9.+vP.y*7.));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.88,.91,.96),sn*.9);`,
    normal: 'if(vPt>7.5)normal=normalize(vNormal);', emit: 'totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.6,.3)*uNight*.12*smoothstep(1.,.1,vO.y);' }, 'tree');
  return { m, d: depthMat(VH, TB.replace(/#ifdef USE_INSTANCING_COLOR[^#]*#endif/, ''), 'treeD', { uniforms: u, head: VH.replace(/attribute[^;]*;/, '') + 'uniform sampler2D uLeaf;', body: CUT }) };
}
export function instances(name, list, mat, depth) { // list: {x,y,z,a,s,sy,c}
  if (!list.length) return null; const m = new THREE.InstancedMesh(geo[name], mat, list.length), d = new THREE.Object3D(), c = new THREE.Color();
  list.forEach((p, i) => { d.position.set(p.x, p.y, p.z); d.rotation.set(0, p.a || 0, 0); d.scale.setScalar(p.s || 1); if (p.sy) d.scale.y = p.sy; d.updateMatrix(); m.setMatrixAt(i, d.matrix); m.setColorAt(i, c.set(p.c ?? '#ffffff')); }); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; if (depth) m.customDepthMaterial = depth; return m;
}
