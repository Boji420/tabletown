// Cached front for the free Overpass API, so repeat visits are instant and one busy mirror does not matter.
import { overpassQuery } from '../src/data.js';
const HOSTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];

export async function GET(req) {
  const u = new URL(req.url, 'http://x'), lat = parseFloat(u.searchParams.get('lat')), lon = parseFloat(u.searchParams.get('lon'));
  if (!(Math.abs(lat) <= 85 && Math.abs(lon) <= 180)) return new Response('bad position', { status: 400 });
  const body = new URLSearchParams({ data: overpassQuery(lat, lon) });
  for (const h of HOSTS) try {
    const r = await fetch(h, { method: 'POST', body, headers: { 'User-Agent': 'tabletown/1.0', Accept: 'application/json' }, signal: AbortSignal.timeout(14000) });
    if (!r.ok) continue;
    const text = await r.text(), j = JSON.parse(text); if (j.remark && !j.elements.length) continue;
    const slim = JSON.stringify({ elements: j.elements.map(({ type, lat, lon, tags, geometry, members }) => ({ type, lat, lon, tags, geometry, members: members?.map(m => ({ type: m.type, role: m.role, geometry: m.geometry })) })) });
    const big = slim.length > 4e6; // stream large answers past the buffered-response limit
    return new Response(big ? new Blob([slim]).stream() : slim, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000' } });
  } catch { /* next mirror */ }
  return new Response('map servers busy', { status: 503 });
}
