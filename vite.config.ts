import { defineConfig } from 'vite';

export default defineConfig({
  // The match keeps live GPU state, so a manual refresh is safer than hot swapping modules.
  server: { hmr: false },
  // Hashed files live in /build and can be cached for ever; the baked art in /assets keeps its names.
  build: { target: 'es2022', assetsDir: 'build', assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
});
