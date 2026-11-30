import { defineConfig } from 'vite';

// O Spotify só aceita http em 127.0.0.1 (não "localhost"); fora disso, precisa de https.
export default defineConfig({
  base: './',
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
});
