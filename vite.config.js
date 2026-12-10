import { defineConfig } from 'vite';

// "./" makes the built game work both on GitHub Pages (under /wiki-museum/)
// and from the race server on your PC (at the top of http://localhost:8787).
// While developing, questions for the race server (/api/…) are passed on to
// it if it's running. changeOrigin makes the request carry Host localhost:8787
// instead of the dev page's own (localhost:5173), which the race server's
// Host check would refuse.
export default defineConfig({
  base: './',
  server: {
    proxy: { '/api': { target: 'http://localhost:8787', changeOrigin: true } },
  },
});
