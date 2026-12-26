import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Only names with this prefix reach the browser
  envPrefix: 'REACT_APP_',
  // The backend's email links expect port 3000, so do not move to another one
  server: { port: 3000, strictPort: true, open: true },
  preview: { port: 3000, strictPort: true },
  build: { outDir: 'build' },
});
