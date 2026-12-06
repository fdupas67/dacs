import { existsSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Version de l'application, lue dans package.json et affichée dans l'interface
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8'));

/**
 * Composants tiers (écran « À propos ») : chaque bibliothèque de package.json avec la version
 * installée et la licence déclarée dans son propre package.json (node_modules).
 */
function thirdParty() {
  return Object.entries<string>(pkg.dependencies || {})
    .map(([name, range]) => {
      const file = new URL(`./node_modules/${name}/package.json`, import.meta.url);
      let version = range.replace(/^[\^~]/, '');
      let license = 'voir le paquet';
      if (existsSync(file)) {
        try {
          const meta = JSON.parse(readFileSync(file, 'utf-8'));
          version = meta.version || version;
          const l = meta.license ?? meta.licenses;
          license = typeof l === 'string' ? l : Array.isArray(l) ? l.map((x) => x?.type || x).join(' OR ') : l?.type || license;
        } catch {
          /* métadonnées illisibles : valeurs de package.json */
        }
      }
      return { name, version, license };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

// Configuration Vite : base './' pour que le build fonctionne servi depuis n'importe quel dossier.
export default defineConfig({
  base: './',
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(pkg.version), __THIRD_PARTY__: JSON.stringify(thirdParty()) },
  build: { outDir: 'dist', chunkSizeWarningLimit: 4000 },
  server: {
    port: 5173,
    strictPort: true,
    // Autorise l'accès via le nom Tailscale (MagicDNS) en plus de localhost, pour l'accès distant
    // iPhone/iPad en HTTPS via `tailscale serve`. Le point en préfixe couvre tout le tailnet.
    allowedHosts: ['.tail344cef.ts.net'],
  },
});
