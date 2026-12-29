import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

export default defineConfig({
  plugins: [react()],
  base: process.env.CAPACITOR_BUILD === 'true' ? './' : '/',
  resolve: {
    alias: {
      '@': resolve(__dirname, './src'),
      'axios': resolve(__dirname, './node_modules/axios'),
      'zod': resolve(__dirname, './node_modules/zod'),
      '@fastfood/api-client': resolve(__dirname, '../../packages/api-client/src/index.ts'),
      '@fastfood/shared-types': resolve(__dirname, '../../packages/shared-types/src/index.ts'),
      '@fastfood/utils': resolve(__dirname, '../../packages/utils/src/index.ts'),
      '@fastfood/ui': resolve(__dirname, '../../packages/ui/src/index.ts'),
    },
  },
  build: {
    target: 'es2020',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom', 'react-router-dom'],
          query: ['@tanstack/react-query', 'axios', 'zustand'],
          maps: ['leaflet', 'react-leaflet'],
          'three-engine': ['three'],
        },
      },
    },
  },
  server: {
    port: 5174,
    proxy: { '/v1': { target: 'http://localhost:5000', changeOrigin: true } },
  },
  define: {
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(
      process.env.ANDROID_VERSION_NAME || process.env.VITE_APP_VERSION || '1.0.0',
    ),
  },
});
