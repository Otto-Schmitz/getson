import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Admin panel (CLAUDE.md §2). Screens land in Phase 8; this is scaffold only.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      // Forward API calls to the Fastify backend during dev.
      '/v1': 'http://localhost:3000',
    },
  },
});
