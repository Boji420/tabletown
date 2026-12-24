import { fromUrl } from 'geotiff';
export const R = Math.PI / 180;
export function utm(lat, lon) { // WGS84 -> zone, easting, northing
  const zone = Math.floor((lon + 180) / 6) % 60 + 1, l0 = (zone * 6 - 183) * R, a = 6378137, e2 = .00669438, ep = e2 / (1 - e2), p = lat * R, s = Math.sin(p), c = Math.cos(p), t = Math.tan(p) ** 2, n = a / Math.sqrt(1 - e2 * s * s), C = ep * c * c, A = c * (lon * R - l0);
  const m = a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * p - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * p) + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * p) - 35 * e2 ** 3 / 3072 * Math.sin(6 * p));
  return { zone, e: .9996 * n * (A + (1 - t + C) * A ** 3 / 6 + (5 - 18 * t + t * t + 72 * C) * A ** 5 / 120) + 5e5, n: .9996 * (m + n * Math.sqrt(t) * Math.sign(p || 1) * (A * A / 2 + (5 - t + 9 * C) * A ** 4 / 24)) + (lat < 0 ? 1e7 : 0) };
}
export const tiff = u => fromUrl(u, { blockSize: 65536, cacheSize: 60 });
export function place(req) { const u = new URL(req.url, 'http://x'), lat = parseFloat(u.searchParams.get('lat')), lon = parseFloat(u.searchParams.get('lon')), m = Math.min(1600, Math.max(200, parseFloat(u.searchParams.get('m')) || 1200)); return Math.abs(lat) <= 75 && Math.abs(lon) <= 180 ? { lat, lon, m } : null; }
export const reply = o => Response.json(o, { headers: { 'Cache-Control': 'public, max-age=86400, s-maxage=2592000, stale-while-revalidate=2592000' } });
