# Tabletown

Type any address and get that neighbourhood as a 1:1000 model on a desk, lit by its real sun and weather. Then fly the mail through it in a toy biplane.

`npm install`, then `npm run dev`.

- `src/data.js`: search (Photon, Nominatim), map (Overpass, OpenFreeMap fallback), weather (Open-Meteo), terrain, sun position
- `src/ground.js`, `src/city.js`, `src/shade.js`: painting the slab, building the city, shaders
- `src/room.js`, `src/post.js`, `src/weatherfx.js`: desk, clouds and lens, rain, snow, lightning
- `src/game.js`: the flying game
- `api/osm.js`: cached map proxy, runs on Vercel

No keys and no paid services. Map data © OpenStreetMap contributors.
