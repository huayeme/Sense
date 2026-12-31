import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The site serves components/index.js before falling back to individual .ts files.
export default defineConfig({
  plugins: [react()],
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    outDir: 'source/interface/components',
    emptyOutDir: false,
    lib: { entry: 'source/interface/components/index.ts', formats: ['es'], fileName: () => 'index.js' },
  },
});
