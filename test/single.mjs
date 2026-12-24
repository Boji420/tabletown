// One self-contained HTML file: node test/single.mjs
import { build } from 'esbuild'; import fs from 'fs';
const r = await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'esm', write: false, outdir: 'x', loader: { '.woff2': 'dataurl', '.woff': 'empty' }, define: { 'import.meta.env.DEV': 'false' } });
const js = r.outputFiles.find(f => f.path.endsWith('.js')).text.replace(/<\/script/g, '<\\/script'), css = r.outputFiles.find(f => f.path.endsWith('.css')).text;
fs.writeFileSync('dist/tabletown.html', fs.readFileSync('index.html', 'utf8').replace('</head>', () => `<style>${css}</style></head>`).replace('<script type="module" src="/src/main.js"></script>', () => `<script type="module">${js}</script>`)); console.log((fs.statSync('dist/tabletown.html').size / 1e6).toFixed(1) + ' MB');
