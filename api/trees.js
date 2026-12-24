// Single trees with their measured height, from Meta's 1 m canopy height map (CC BY 4.0).
import { R, tiff, place, reply } from './_geo.js';
export async function GET(req) {
  const q = place(req); if (!q) return new Response('bad position', { status: 400 });
  try {
    const { lat, lon, m } = q, z = 10, N = 2 ** z, X = Math.floor((lon + 180) / 360 * N), Y = Math.floor((1 - Math.asinh(Math.tan(lat * R)) / Math.PI) / 2 * N); let k = ''; for (let i = z - 1; i >= 0; i--) k += ((X >> i) & 1) + 2 * ((Y >> i) & 1);
    const im = await (await tiff(`https://dataforgood-fb-data.s3.amazonaws.com/forests/v2/global/dinov3_global_chm_v2_ml3/chm/${k}.tif`)).getImage(), [ox, oy] = im.getOrigin(), r = im.getResolution()[0], cx = lon * 111319.4908, cy = Math.log(Math.tan(Math.PI / 4 + lat * R / 2)) * 6378137, c = Math.cos(lat * R), h = m / 2 / c;
    const x0 = Math.floor((cx - h - ox) / r), y0 = Math.floor((oy - cy - h) / r), n = Math.ceil(2 * h / r), a = Math.max(0, x0), b = Math.max(0, y0), w = Math.min(im.getWidth(), x0 + n) - a, hh = Math.min(im.getHeight(), y0 + n) - b;
    const [d] = await im.readRasters({ window: [a, b, a + w, b + hh] }), s = new Float32Array(w * hh), g = r * c, out = [];
    for (let y = 1; y < hh - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (d[i] < 2 || d[i] > 60) continue; let t = 0; for (let j = -1; j <= 1; j++) for (let l = -1; l <= 1; l++) { const v = d[i + j * w + l]; t += (v > 60 ? 0 : v) * (j || l ? 1 : 2); } s[i] = t / 10; }
    for (let y = 2; y < hh - 2; y++) for (let x = 2; x < w - 2; x++) { const i = y * w + x, v = s[i]; if (v < 2.4) continue; const e = Math.min(6, Math.max(2, Math.round((1.4 + v * .13) / g))); let top = true; for (let j = -e; j <= e && top; j++) for (let l = -e; l <= e; l++) { const Yy = y + j, Xx = x + l; if (Yy < 0 || Xx < 0 || Yy >= hh || Xx >= w || j * j + l * l > e * e) continue; const u = s[Yy * w + Xx]; if (u > v || (u === v && (j < 0 || (j === 0 && l < 0)))) { top = false; break; } } if (top) out.push([Math.round(((a + x + .5) * r + ox - cx) * c * 10), Math.round((cy - (oy - (b + y + .5) * r)) * c * 10), Math.round(v * 10)]); }
    out.sort((p, u) => u[2] - p[2]); return reply({ trees: out.slice(0, m > 1600 ? 32000 : 9000).flat() }); // decimetres east, south, high
  } catch (e) { console.error(String(e)); return new Response('no tree data', { status: 503 }); }
}
