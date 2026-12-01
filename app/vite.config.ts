/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// Everything the app needs is bundled: no CDNs, no API keys. The only
// backend is the optional AI nutrition coach (see src/lib/ai.ts).
// `base: './'` lets the same build run from any folder (GitHub Pages, Netlify, a phone).
export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      // A new version waits until the user taps "Update" (src/lib/updates.ts).
      registerType: 'prompt',
      // Registered by hand in src/lib/updates.ts, and only on the web: inside
      // the iOS/Android apps a service worker would only serve stale files.
      injectRegister: false,
      includeAssets: ['icon.svg'],
      // Exercise photos are precached too, so how-to images work offline.
      // Stripe's return page reads its query string: never answer it with the app.
      // The download page (ads link to it) always comes from the network, so a
      // phone that once opened the web app never gets an old copy of it.
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webp,woff2}'],
        globIgnores: ['descargar.html'],
        // AI Clip Studio lives in /clip-studio/ on the same site: never answer it with this app.
        navigateFallbackDenylist: [/stripe-return\.html/, /descargar\.html/, /\/clip-studio\//],
      },
      manifest: {
        name: 'Fitness Life',
        short_name: 'Fitness Life',
        description: 'Tu plan de fuerza, tus series y tu progreso. Funciona sin conexión.',
        lang: 'es',
        theme_color: '#0b0d10',
        background_color: '#0b0d10',
        display: 'standalone',
        start_url: './',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  // Android phones that never updated "Android System WebView" run an old
  // Chrome (Android 11 ships with 83): build for it, not just for new browsers.
  build: { target: ['es2019', 'chrome70', 'edge88', 'firefox78', 'safari14'] },
  server: { port: 5173, host: '0.0.0.0' },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
