import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    proxy: {
      '/api': {
        target: process.env.CONTEXTURE_DEV_API ?? 'http://127.0.0.1:4780',
        changeOrigin: true,
      },
    },
  },
});
