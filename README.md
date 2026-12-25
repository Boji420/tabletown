# Tabletown

Type any address and get that neighbourhood as a 1:1000 model on a desk, lit by its real sun and weather. Then fly the mail through it in a toy biplane.

`npm install`, then `npm run dev`.

- `src/overture.js`: the city itself from Overture Maps static tiles, and the true city centre
- `api/trees.js`: single trees from Meta's canopy height map. `api/sat.js`: ground and roof colour from Sentinel-2
- `src/data.js`: search (city list, Photon, Nominatim), backup maps (Overpass, OpenFreeMap), weather (Open-Meteo), terrain, sun position
- `src/ground.js`, `src/city.js`, `src/shade.js`: painting the slab, building the city, shaders
- `src/room.js`, `src/post.js`, `src/weatherfx.js`: desk, clouds and lens, rain, snow, lightning
- `src/world.js`: 4.4 km of city, measured trees and satellite land to the horizon, for flying at full scale
- `src/sky.js`, `src/cockpit.js`: physical sky, pilot's seat with working instruments
- `api/far.js`: cloud-free Sentinel-2 mosaic of the surroundings
- `src/game.js`: the flying game
- `src/assets.js`: loads the Blender models and facade tiles
- `models/build.py`: builds every model, facade tile and leaf sheet in Blender (`pip install bpy pillow numpy`). `models/tabletown.blend` opens in Blender 5.3
- `models/cities.cjs`: makes the world city list
- `api/osm.js`: cached map proxy, runs on Vercel

No keys and no paid services. Map data © OpenStreetMap contributors. City list from GeoNames, CC BY 4.0. Photographed wall, roof and ground surfaces from Poly Haven and ambientCG, CC0.
