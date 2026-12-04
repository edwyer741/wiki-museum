import { defineConfig } from 'vite';

// "./" makes the built game work both on GitHub Pages (under /wiki-museum/)
// and from the race server on your PC (at the top of http://localhost:8787).
export default defineConfig({
  base: './',
});
