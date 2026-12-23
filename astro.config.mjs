import { defineConfig } from 'astro/config';
import node from '@astrojs/node';
try { process.loadEnvFile('.env'); } catch { /* On Railway the settings come from the dashboard. */ }

export default defineConfig({
  output: 'server',
  // Nothing people send is larger than a phone photo.
  adapter: node({ mode: 'standalone', bodySizeLimit: 5_000_000 }),
  devToolbar: { enabled: false },
  // The middleware compares Origin with the address the person typed, which also covers chefs' own domains.
  security: { checkOrigin: false },
  build: { inlineStylesheets: 'never' },
  vite: { build: { assetsInlineLimit: 0 }, server: { allowedHosts: ['.localhost'] } },
});
