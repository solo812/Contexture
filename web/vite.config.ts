import { defineConfig, searchForWorkspaceRoot } from 'vite';

export default defineConfig({
  server: {
    // The portal reads the shared relation vocabulary from the plugin, outside web/.
    fs: { allow: [searchForWorkspaceRoot(process.cwd()), '..'] },
    proxy: {
      '/api': {
        target: process.env.CONTEXTURE_DEV_API ?? 'http://127.0.0.1:4780',
        changeOrigin: true,
      },
    },
  },
});
