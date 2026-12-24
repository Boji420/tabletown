// Real ground and roof colour: the median of recent cloud-free summer passes of Sentinel-2 (Copernicus), 10 m a pixel.
import { utm, tiff, place, reply } from './_geo.js';
const S3 = 'https://sentinel-cogs.s3.us-west-2.amazonaws.com/';
export async function GET(req) {
  const q = place(req); if (!q) return new Response('bad position', { status: 400 });
  try {
    const { lat, lon, m } = q, u = utm(lat, lon), sq = ['ABCDEFGH', 'JKLMNPQR', 'STUVWXYZ'][(u.zone - 1) % 3][Math.floor(u.e / 1e5) - 1] + 'ABCDEFGHJKLMNPQRSTUV'[(Math.floor(u.n / 1e5) + (u.zone % 2 ? 0 : 5)) % 20], band = 'CDEFGHJKLMNPQRSTUVWXX'[Math.floor((lat + 80) / 8)], base = `sentinel-s2-l2a-cogs/${u.zone}/${band}/${sq}/`;
    const now = new Date(), Y = now.getUTCFullYear(), M = now.getUTCMonth() + 1, months = lat > 23 ? (M > 8 ? [[Y, 6], [Y, 7], [Y, 8]] : [[Y - 1, 6], [Y - 1, 7], [Y - 1, 8]]) : lat < -23 ? (M > 2 ? [[Y, 1], [Y, 2]] : [[Y - 1, 1], [Y - 1, 2]]) : [[Y - 1, 1], [Y - 1, 3], [Y - 1, 7], [Y - 1, 9], [Y - 1, 12]];
    const lists = await Promise.all(months.map(([y, mo]) => fetch(`${S3}?list-type=2&delimiter=/&prefix=${base}${y}/${mo}/`).then(r => r.text()).then(t => [...t.matchAll(/<Prefix>([^<]+_L2A\/)<\/Prefix>/g)].map(x => x[1])).catch(() => []))), all = lists.flat(); if (!all.length) throw new Error('no scenes ' + base);
    const step = Math.max(1, all.length / 11), pick = []; for (let i = 0; i < all.length && pick.length < 11; i += step) pick.push(all[Math.floor(i)]);
    const n = Math.round(m / 10), half = m / 2 + 70, k = Math.cos(lat * Math.PI / 180), pts = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const p = utm(lat - (j + .5 - n / 2) * 10 / 110574, lon + (i + .5 - n / 2) * 10 / 111320 / k); pts.push(p.e, p.n); }
    const got = (await Promise.all(pick.map(async s => { try { const im = await (await tiff(S3 + s + 'TCI.tif')).getImage(), [ox, oy] = im.getOrigin(), x0 = Math.max(0, Math.floor((u.e - half - ox) / 10)), y0 = Math.max(0, Math.floor((oy - u.n - half) / 10)), w = Math.min(im.getWidth() - x0, Math.ceil(half / 5)), h = Math.min(im.getHeight() - y0, Math.ceil(half / 5)); const d = await im.readRasters({ window: [x0, y0, x0 + w, y0 + h] }); return { d, ox, oy, x0, y0, w, h }; } catch { return null; } }))).filter(Boolean); if (got.length < 2) throw new Error('too few scenes');
    const out = Buffer.alloc(n * n * 3); for (let i = 0; i < n * n; i++) { const v = []; for (const g of got) { const x = Math.floor((pts[i * 2] - g.ox) / 10) - g.x0, y = Math.floor((g.oy - pts[i * 2 + 1]) / 10) - g.y0; if (x < 0 || y < 0 || x >= g.w || y >= g.h) continue; const o = y * g.w + x, c = [g.d[0][o], g.d[1][o], g.d[2][o]]; if (c[0] + c[1] + c[2] > 6) v.push(c); } if (!v.length) continue; v.sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2]); const c = v[Math.floor(v.length * .42)]; out[i * 3] = c[0]; out[i * 3 + 1] = c[1]; out[i * 3 + 2] = c[2]; }
    return reply({ n, scenes: got.length, rgb: out.toString('base64') });
  } catch (e) { console.error(String(e)); return new Response('no colour data', { status: 503 }); }
}
