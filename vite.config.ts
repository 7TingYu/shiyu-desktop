import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const cspMeta =
  '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'self\'; style-src \'self\' \'unsafe-inline\'; img-src \'self\' data:; font-src \'self\'; connect-src \'self\'; media-src \'self\'">';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    {
      name: 'shiyu-production-csp',
      apply: 'build',
      transformIndexHtml(html) {
        return html.replace('<!--CSP-->', cspMeta);
      },
    },
  ],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'chrome130',
  },
});
