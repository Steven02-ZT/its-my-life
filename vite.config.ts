import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: '/its-my-life/',
  build: { rollupOptions: { input: ['index.html', '404.html'] } },
  server: { headers: { 'Cross-Origin-Opener-Policy': 'same-origin-allow-popups' } },
  preview: { headers: { 'Cross-Origin-Opener-Policy': 'same-origin-allow-popups' } },
  test: {
    environment: 'node',
  },
});
