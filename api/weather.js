// Backup weather for when Open-Meteo turns a visitor away. Answers in Open-Meteo's shape.
import tz from 'tz-lookup';
const code = s => { const h = /heavy/.test(s), l = /light/.test(s), sh = /showers/.test(s);
  if (/thunder/.test(s)) return 95; if (/snow/.test(s)) return sh ? 85 : h ? 75 : l ? 71 : 73; if (/sleet/.test(s)) return 67; if (/rain/.test(s)) return sh ? (h ? 82 : 80) : h ? 65 : l ? 61 : 63;
  if (/fog/.test(s)) return 45; if (/partly/.test(s)) return 2; if (/fair/.test(s)) return 1; return /cloudy/.test(s) ? 3 : 0; };
const offset = z => { const now = new Date(), p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: z, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(now).map(x => [x.type, +x.value])); return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - now) / 6e4) * 60; };
export async function GET(req) {
  const u = new URL(req.url, 'http://x'), lat = parseFloat(u.searchParams.get('lat')), lon = parseFloat(u.searchParams.get('lon'));
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return new Response('bad position', { status: 400 });
  try {
    const r = await fetch(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}`, { headers: { 'User-Agent': 'tabletown/1.0' }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error('met.no ' + r.status);
    const s = (await r.json()).properties.timeseries, now = Date.now(), t = s.filter(x => Date.parse(x.time) <= now).at(-1) || s[0], d = t.data.instant.details, n = t.data.next_1_hours || t.data.next_6_hours;
    return Response.json({ source: 'met.no', utc_offset_seconds: offset(tz(lat, lon)), current: { temperature_2m: d.air_temperature, weather_code: code(n?.summary?.symbol_code || ''), cloud_cover: d.cloud_area_fraction, wind_speed_10m: d.wind_speed, wind_direction_10m: d.wind_from_direction, snow_depth: 0 } }, { headers: { 'Cache-Control': 'public, max-age=300, s-maxage=600' } });
  } catch (e) { console.error(String(e)); return new Response('weather unavailable', { status: 503 }); }
}
