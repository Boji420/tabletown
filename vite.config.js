const api = n => async (q, r) => { const a = await (await import(/* @vite-ignore */ `file://${process.cwd()}/api/${n}.js`)).GET({ url: q.originalUrl }); r.statusCode = a.status; r.setHeader('content-type', a.headers.get('content-type') || 'text/plain'); r.end(Buffer.from(await a.arrayBuffer())); };
export default {
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  server: { proxy: { '/terrain': { target: 'https://s3.amazonaws.com', changeOrigin: true, rewrite: p => '/elevation-tiles-prod/terrarium' + p.slice(8) } } },
  plugins: [{ name: 'api', configureServer(s) { for (const n of ['osm', 'weather', 'trees', 'sat', 'far']) s.middlewares.use('/api/' + n, api(n)); } }],
};
