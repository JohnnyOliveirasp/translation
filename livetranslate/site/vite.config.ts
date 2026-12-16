import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // dev: /api vai para a API local (npm run dev em api/, porta 4020) — só no `vite dev`, nunca no build
  server: { port: 5180, strictPort: true, proxy: { '/api': 'http://127.0.0.1:4020' } },
  preview: { port: 5181, strictPort: true },
});
