import { defineConfig } from 'vite';
import { copyFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

// The login page is plain HTML served outside the app bundle, and it asks for
// /styles.css and /themes.css by name. Emit them next to it, or a built server
// hands the first screen a 404 and an unstyled form.
function loginStyles() {
  return {
    name: 'login-styles',
    closeBundle() {
      mkdirSync('dist', { recursive: true });
      for (const file of ['styles.css', 'themes.css']) {
        copyFileSync(resolve('src', file), resolve('dist', file));
      }
    },
  };
}

// The page is a single client app over a JSON API. Vite builds it into dist/,
// which server.js serves with zero runtime dependencies.
export default defineConfig({
  root: '.',
  publicDir: 'public',
  plugins: [loginStyles()],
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
