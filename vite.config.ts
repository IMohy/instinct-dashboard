import { defineConfig } from 'vite';

// The page is a single client app over a JSON API. Vite builds it into dist/,
// which server.js serves with zero runtime dependencies.
export default defineConfig({
  root: '.',
  publicDir: 'public',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    sourcemap: false,
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:3000',
      '/login': 'http://127.0.0.1:3000',
    },
  },
});
