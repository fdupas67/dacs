import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Configuration Vite : base './' pour que le build fonctionne servi depuis n'importe quel dossier.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { outDir: 'dist', chunkSizeWarningLimit: 4000 },
});
