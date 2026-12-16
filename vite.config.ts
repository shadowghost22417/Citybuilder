import { defineConfig } from 'vite';

// The built game goes to docs/ and is committed, so GitHub Pages can serve it
// with "Deploy from a branch" → main → /docs. Relative paths make it work under /<repo>/.
export default defineConfig({
  base: './',
  build: {
    outDir: 'docs',
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000,
  },
});
