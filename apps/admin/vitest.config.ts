import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

export default defineConfig({
  plugins: [react()],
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
  test: {
    environment: 'node',
    include: ['src/**/*.spec.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.spec.{ts,tsx}', 'src/**/*.test.{ts,tsx}', 'src/**/*.d.ts', 'src/main.tsx'],
      thresholds: {
        lines: 60,
      },
    },
  },
});
