import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const apiUrl = env.VITE_API_URL ?? 'http://localhost:5000';

  return {
    plugins: [react()],
    // './' needed for Capacitor APK; web hosting uses root '/'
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
    server: {
      port: 5173,
      // Proxy only runs in dev (localhost) — in production the app calls VITE_API_URL directly
      proxy: {
        '/v1': {
          target: 'http://localhost:5000',
          changeOrigin: true,
        },
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            vendor: ['react', 'react-dom', 'react-router-dom'],
            query: ['@tanstack/react-query'],
            maps: ['leaflet', 'react-leaflet'],
            'three-engine': ['three'],
          },
        },
      },
    },
    // Expose VITE_API_URL and build-time app version cleanly
    define: {
      'import.meta.env.VITE_API_URL': JSON.stringify(apiUrl),
      'import.meta.env.VITE_APP_VERSION': JSON.stringify(
        env.ANDROID_VERSION_NAME || env.VITE_APP_VERSION || '1.0.0',
      ),
    },
  };
});

