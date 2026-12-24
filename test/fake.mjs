export function fake(lat0, lon0) {
  let s = 5; const R = () => (s = (s * 16807) % 2147483647) / 2147483647, kx = 111320 * Math.cos(lat0 * Math.PI / 180), P = (x, y) => ({ lat: lat0 + y / 110574, lon: lon0 + x / kx }), el = [];
  const way = (tags, pts, close) => el.push({ type: 'way', tags, geometry: (close ? [...pts, pts[0]] : pts).map(p => P(...p)) });
  const names = ['Alder Street', 'Station Road', 'Mill Lane', 'Harbour Street', 'King Street', 'Orchard Way', 'North Row', 'Bridge Street'];
  for (let i = -4; i <= 4; i++) { way({ highway: i % 3 ? 'residential' : 'secondary', name: names[(i + 8) % 8] }, [[i * 90, -400], [i * 90 + 12, 0], [i * 90, 400]]); way({ highway: i % 2 ? 'residential' : 'tertiary', name: names[(i + 5) % 8] }, [[-400, i * 90], [0, i * 90 + 8], [400, i * 90]]); }
  way({ natural: 'water' }, [[-400, -400], [-250, -400], [-160, -120], [-230, 60], [-400, 100]], true); way({ leisure: 'park' }, [[105, 100], [260, 100], [260, 175], [105, 175]], true); way({ amenity: 'parking' }, [[190, -160], [260, -160], [260, -110], [190, -110]], true);
  for (let i = -4; i < 4; i++) for (let j = -4; j < 4; j++) { if (i < -1 && j < 1) continue; if (i >= 1 && i < 3 && j === 1) continue; const X = i * 90, Y = j * 90;
    for (let a = 0; a < 4; a++) for (let b = 0; b < 2; b++) { const x = X + 17 + a * 17, y = Y + 18 + b * 34, w = 9 + R() * 6, d = 12 + R() * 10, tall = Math.hypot(i, j) < 2; const L = R() < .3; way({ building: tall ? 'yes' : 'house', ...(tall ? { 'building:levels': String(3 + R() * 7 | 0) } : {}), ...(R() < .3 ? { 'addr:street': names[a], 'addr:housenumber': String(3 + a * 2) } : {}) }, L ? [[x, y], [x + w, y], [x + w, y + d * .5], [x + w * .5, y + d * .5], [x + w * .5, y + d], [x, y + d]] : [[x, y], [x + w, y], [x + w, y + d], [x, y + d]], true); } }
  way({ building: 'yes', height: '95', name: 'Harbour Tower' }, [[20, 200], [50, 200], [50, 230], [20, 230]], true);
  for (const [n, k, x, y] of [['Lark Bakery', 'bakery', 40, 40], ['Corner Books', 'books', -60, 130], ['Pine Pharmacy', 'pharmacy', 130, -60], ['Dock Cafe', 'cafe', 210, 40], ['Moss Florist', 'florist', -40, 220], ['Reed Cycles', 'bicycle', 120, 210], ['Fern Deli', 'deli', 220, -210]]) el.push({ type: 'node', ...P(x, y), tags: { name: n, shop: k } });
  return { elements: el };
}
