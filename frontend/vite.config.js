import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In local development VITE_API_BASE_URL can stay empty: /api is proxied to
// the backend on port 5000. In production set VITE_API_BASE_URL to the
// deployed backend origin (no trailing slash, no /api suffix).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:5000',
    },
  },
});
