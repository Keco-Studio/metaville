import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const at = `127.0.0.1:${process.env.METAVILLE_PORT ?? 8797}`, page = (name: string): string => fileURLToPath(new URL(name, import.meta.url));

export default defineConfig({
  server: { host: '127.0.0.1', port: 5173, proxy: { '/ws': { target: `ws://${at}`, ws: true }, '/api/': { target: `http://${at}` }, '/admin/api': { target: `http://${at}` } } },
  build: { chunkSizeWarningLimit: 3000, rollupOptions: { input: [page('index.html'), page('willow.html'), page('admin.html'), page('signin.html'), page('join.html'), page('me.html'), page('system.html')] } },
});
