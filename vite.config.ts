/// <reference types="vitest" />
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import path from 'node:path'
import { formatEnvErrors, validateBuildEnv } from './config/envRules'

export default defineConfig(({ command, mode, isPreview }) => {
  // Environment safety. The Vite MODE (chosen by the npm script) is the
  // independent source of truth for which environment this is; the VITE_*
  // values must agree with it or the build/dev server refuses to start.
  // Rules live in config/envRules.ts. This also keeps the existing guard that
  // refuses to bundle VITE_STUDENT_API_MODE=live (dev-only X-Dev-Student-Id
  // header); runtime also enforces it via assertLiveEnv().
  //
  // Skipped for `vite preview` (just serves an already-built dist) and for
  // Vitest (mode "test"; unit tests stub their own env).
  const envVars = loadEnv(mode, process.cwd(), 'VITE_')
  const isTest = Boolean(process.env.VITEST)
  if (command === 'serve' && !isPreview && !isTest && mode !== 'localdev') {
    throw new Error(
      `The dev server only runs in mode "localdev" (got "${mode}"). Use \`npm run dev\`. ` +
        'To check a DEV/PROD bundle, run `npm run build:dev` / `npm run build:prod` and `npm run preview`.'
    )
  }
  if (command === 'build' || (!isPreview && !isTest)) {
    const errors = validateBuildEnv(envVars, {
      command,
      mode,
      host: { cfPages: process.env.CF_PAGES, cfBranch: process.env.CF_PAGES_BRANCH }
    })
    if (errors.length > 0) throw new Error(formatEnvErrors(mode, errors))
  }

  return {
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'HireMeBot',
        short_name: 'HireMeBot',
        description: 'Track your job applications towards a brighter future',
        theme_color: '#2563eb',
        background_color: '#ffffff',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        scope: '/',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        // Precache the app shell only — never any /api/* response (private
        // student data must stay in the in-memory TanStack Query cache).
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        globIgnores: ['**/api/**'],
        navigateFallback: '/index.html',
        // Keep /api out of the SPA shell fallback AND out of every runtime
        // caching rule (see explicit NetworkOnly rule below).
        navigateFallbackDenylist: [/^\/api/, /^\/auth\/callback/],
        runtimeCaching: [
          {
            // Belt-and-suspenders: explicitly declare NetworkOnly for every
            // /api/* request so no future runtime rule can accidentally
            // start caching private dashboard responses in the SW storage.
            urlPattern: ({ url }) => url.pathname.startsWith('/api/'),
            handler: 'NetworkOnly'
          },
          {
            urlPattern: ({ url, request }) =>
              request.destination === 'image' && !url.pathname.startsWith('/api/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'images',
              expiration: { maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 30 }
            }
          }
        ]
      }
    })
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src')
    }
  },
  server: {
    port: 5173,
    host: true,
    // Dev-only reverse proxy. The backend has no CORS configuration (see
    // API.md), so the browser cannot call http://127.0.0.1:3000 directly
    // from http://localhost:5173. Routing /api through Vite avoids the
    // CORS preflight and lets `.env.local` leave VITE_API_BASE_URL empty.
    proxy: {
      '/api': {
        // Read through loadEnv so the value may live in .env.local /
        // .env.localdev.local (validated above), not only the shell.
        target: envVars.VITE_API_PROXY_TARGET || 'http://127.0.0.1:3000',
        changeOrigin: true
      }
    }
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    css: true
  }
  }
})
