import { defineConfig } from 'vite';

const world = `ws://127.0.0.1:${process.env.METAVILLE_PORT ?? 8797}`;

export default defineConfig({
  server: { host: '127.0.0.1', port: 5173, proxy: { '/ws': { target: world, ws: true } } },
  build: { chunkSizeWarningLimit: 3000 },
});
