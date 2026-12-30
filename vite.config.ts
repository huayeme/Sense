import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  root: 'source/interface',
  plugins: [react()],
  build: {
    outDir: '../../dist/ui',
    lib: {
      entry: fileURLToPath(new URL('./source/interface/ui.ts', import.meta.url)),
      formats: ['es'],
      fileName: 'sense-ui',
    },
    rolldownOptions: {
      external: [/^react(?:-dom)?(?:\/|$)/, /^@base-ui\/react(?:\/|$)/],
    },
  },
});
