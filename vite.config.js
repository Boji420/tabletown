import { GET } from './api/osm.js';
export default {
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  server: { proxy: { '/terrain': { target: 'https://s3.amazonaws.com', changeOrigin: true, rewrite: p => '/elevation-tiles-prod/terrarium' + p.slice(8) } } },
  plugins: [{ name: 'api', configureServer(s) { s.middlewares.use('/api/osm', async (q, r) => { const a = await GET({ url: q.originalUrl }); r.statusCode = a.status; r.setHeader('content-type', 'application/json'); r.end(Buffer.from(await a.arrayBuffer())); }); } }],
};
