/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { fileURLToPath, URL } from 'node:url'

const INGEST = {
  '/ingest/static': { target: 'https://us-assets.i.posthog.com', changeOrigin: true, rewrite: (p: string) => p.replace(/^\/ingest/, '') },
  '/ingest/array': { target: 'https://us-assets.i.posthog.com', changeOrigin: true, rewrite: (p: string) => p.replace(/^\/ingest/, '') },
  '/ingest': { target: 'https://us.i.posthog.com', changeOrigin: true, rewrite: (p: string) => p.replace(/^\/ingest/, '') },
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const demo = !(env.VITE_SUPABASE_URL && env.VITE_SUPABASE_ANON_KEY)
  return {
  // Compile-time constant: when a backend is configured the demo adapter and all bundled sample/paid data are removed from the client.
  define: { __DEMO__: JSON.stringify(demo) },
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt', // never force a reload mid-session: see src/lib/pwa.ts
      includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        name: 'ProductRez',
        short_name: 'ProductRez',
        description: 'PM resume scorer, LaTeX resume writer, fresh daily PM jobs and a learning library.',
        theme_color: '#000000',
        background_color: '#000000',
        display: 'standalone',
        orientation: 'any',
        start_url: '/score',
        scope: '/',
        categories: ['productivity', 'business', 'education'],
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Score my resume', url: '/score', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
          { name: 'Fresh jobs', url: '/jobs', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
        ],
      },
      workbox: {
        navigateFallback: '/index.html',
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,mjs}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        // Never cache API traffic: jobs/resources are paywalled and must stay fresh.
        navigateFallbackDenylist: [/^\/functions\//, /^\/auth\//, /^\/api\//, /^\/ingest\//],
        runtimeCaching: [],
      },
    }),
  ],
  resolve: {
    alias: {
      '@scoring': fileURLToPath(new URL('./supabase/functions/_shared/scoring/index.ts', import.meta.url)),
      '@ats': fileURLToPath(new URL('./packages/ats-engine-v2/src/index.ts', import.meta.url)),
      '@latex': fileURLToPath(new URL('./supabase/functions/_shared/latex/index.ts', import.meta.url)),
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  // The manifest tells scripts/prerender.ts which files each prerendered page needs.
  build: { target: 'es2022', chunkSizeWarningLimit: 900, manifest: true },
  // Same PostHog proxy as vercel.json, so local runs can send analytics too (only builds with a backend do; see analytics.ts).
  server: { proxy: INGEST },
  preview: { proxy: INGEST },
  // Several tests run a real pdfLaTeX or Tectonic compile, which can take a few seconds on a busy machine.
  test: { include: ['tests/**/*.test.ts'], testTimeout: 30000 },
}
})
