// node models/cities.cjs <path to all-the-cities>: compact world city list (GeoNames, CC BY 4.0), biggest first
const c = require(process.argv[2]), fs = require('fs'); const l = c.filter(x => x.population >= 15000 && !/^PPLX/.test(x.featureCode)).sort((a, b) => b.population - a.population);
console.log(l.length, JSON.stringify(l.find(x => x.name === 'Sofia'))); fs.writeFileSync(__dirname + '/../public/assets/cities.txt', l.map(x => [x.name, x.country, x.loc.coordinates[1].toFixed(4), x.loc.coordinates[0].toFixed(4), Math.round(x.population / 1000)].join('|')).join('\n'));
