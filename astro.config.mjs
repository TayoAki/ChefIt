import { defineConfig } from 'astro/config';
import vercel from '@astrojs/vercel';
import node from '@astrojs/node';
try { process.loadEnvFile('.env'); } catch { /* On Vercel the settings come from the dashboard. */ }

export default defineConfig({
  output: 'server',
  // Vercel in production. ADAPTER=node builds a plain Node server for tests or another host.
  adapter: process.env.ADAPTER === 'node' ? node({ mode: 'standalone' }) : vercel({ maxDuration: 120 }),
  devToolbar: { enabled: false },
  // The middleware compares Origin with the address the person typed, which also covers chefs' own domains.
  security: { checkOrigin: false },
  build: { inlineStylesheets: 'never' },
  vite: { build: { assetsInlineLimit: 0 }, server: { allowedHosts: ['.localhost'] } },
});
