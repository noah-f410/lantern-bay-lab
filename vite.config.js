import { defineConfig } from 'vite';

// Relative paths, so a build can be served from any folder.
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 1000 },
});
