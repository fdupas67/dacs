import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Version de l'application, lue dans package.json et affichée dans l'interface
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8'));

// Configuration Vite : base './' pour que le build fonctionne servi depuis n'importe quel dossier.
export default defineConfig({
  base: './',
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: { outDir: 'dist', chunkSizeWarningLimit: 4000 },
  server: {
    port: 5173,
    strictPort: true,
  },
});