import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  root: path.resolve(__dirname, 'src/renderer'),
  base: './',
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: path.resolve(__dirname, 'dist/renderer'),
    // dist/renderer is cleaned by scripts/clean-renderer.mjs before each build.
    emptyOutDir: false,
    target: 'chrome128',
    cssCodeSplit: true,
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'src/renderer/index.html'),
        notification: path.resolve(__dirname, 'src/renderer/notification.html'),
        widget: path.resolve(__dirname, 'src/renderer/widget.html'),
      },
    },
  },
});
