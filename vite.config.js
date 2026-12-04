import { defineConfig } from 'vite';

// "./" makes the built game work both on GitHub Pages (under /wiki-museum/)
// and from the race server on your PC (at the top of http://localhost:8787).
// While developing, questions for the race server (/api/…) are passed on to
// it if it's running.
export default defineConfig({
  base: './',
  server: {
    proxy: { '/api': 'http://localhost:8787' },
  },
});
