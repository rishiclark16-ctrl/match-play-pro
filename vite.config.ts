import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { VitePWA } from "vite-plugin-pwa";
import { sentryVitePlugin } from "@sentry/vite-plugin";

// Generate a release version based on git commit or timestamp
const RELEASE_VERSION = process.env.SENTRY_RELEASE || `match-golf@${new Date().toISOString().split('T')[0]}-${Date.now()}`;

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
  },
  plugins: [
    // Native e2e (Maestro): let the test build reach the fake backend on 127.0.0.1.
    // Only when E2E_MOCK_BACKEND=1; production builds keep the strict CSP.
    process.env.E2E_MOCK_BACKEND === "1" && {
      name: "e2e-mock-backend-csp",
      transformIndexHtml: (html: string) =>
        html.replace("connect-src 'self'", "connect-src 'self' http://127.0.0.1:54321 ws://127.0.0.1:54321"),
    },
    react(),
    // Sentry source map upload - only in production builds with auth token
    mode === "production" && process.env.SENTRY_AUTH_TOKEN && sentryVitePlugin({
      org: process.env.SENTRY_ORG,
      project: process.env.SENTRY_PROJECT,
      authToken: process.env.SENTRY_AUTH_TOKEN,
      release: {
        name: RELEASE_VERSION,
      },
      sourcemaps: {
        // Upload source maps to Sentry
        filesToDeleteAfterUpload: ["./dist/**/*.map"],
      },
      // Disable telemetry
      telemetry: false,
    }),
    VitePWA({
      registerType: 'autoUpdate',
      // Disable auto-injection - we'll register manually only on web (not Capacitor)
      injectRegister: null,
      includeAssets: ['favicon.ico', 'favicon-512.png', 'splash.png', 'sw-custom.js'],
      manifest: {
        name: 'MATCH',
        short_name: 'MATCH',
        description: 'Live golf scoring with skins, Nassau, match play and more',
        theme_color: '#0A2F23',
        background_color: '#0A2F23',
        display: 'standalone',
        orientation: 'portrait',
        scope: '/',
        start_url: '/',
        icons: [
          {
            src: '/favicon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable'
          }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        // Import custom service worker for background sync
        importScripts: ['/sw-custom.js'],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-cache',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 365 // 1 year
              },
              cacheableResponse: {
                statuses: [0, 200]
              }
            }
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'gstatic-fonts-cache',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 365 // 1 year
              },
              cacheableResponse: {
                statuses: [0, 200]
              }
            }
          },
          {
            // Cache Supabase API calls with network-first strategy
            urlPattern: /^https:\/\/.*\.supabase\.co\/rest\/v1\/.*/i,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'supabase-api-cache',
              expiration: {
                maxEntries: 50,
                maxAgeSeconds: 60 * 5 // 5 minutes
              },
              networkTimeoutSeconds: 10,
              cacheableResponse: {
                statuses: [0, 200]
              }
            }
          }
        ]
      }
    })
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  define: {
    // Pass the release version to the client for Sentry initialization
    'import.meta.env.VITE_SENTRY_RELEASE': JSON.stringify(RELEASE_VERSION),
  },
  test: {
    exclude: ['tests/e2e/**', 'node_modules/**'],
  },
  build: {
    // Generate source maps for Sentry uploads (will be deleted after upload)
    sourcemap: mode === "production",
    rollupOptions: {
      output: {
        manualChunks: {
          // Split heavy vendor chunks
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          'vendor-ui': [
            '@radix-ui/react-dialog',
            '@radix-ui/react-dropdown-menu',
            '@radix-ui/react-tabs',
            '@radix-ui/react-switch',
            '@radix-ui/react-checkbox',
            '@radix-ui/react-tooltip',
          ],
          'vendor-motion': ['framer-motion'],
          // html5-qrcode is dynamically imported inside QRCodeScanner so it
          // ships in its own chunk on demand; no manual grouping needed.
          'vendor-supabase': ['@supabase/supabase-js'],
          'vendor-query': ['@tanstack/react-query'],
          'vendor-utils': ['date-fns', 'clsx', 'tailwind-merge', 'sonner'],
          // Sentry is not grouped here on purpose: lib/sentrySdk.ts and
          // lib/sentryReplay.ts are both dynamically imported after first paint,
          // and leaving Sentry ungrouped lets Rollup split Session Replay (the
          // biggest part) into its own chunk that loads a few seconds later.
          // PostHog is likewise only reached through a dynamic import.
          'vendor-posthog': ['posthog-js'],
          'vendor-capacitor': [
            '@capacitor/core',
            '@capacitor/app',
            '@capacitor/haptics',
            '@capacitor/push-notifications',
            '@capacitor/splash-screen',
            '@capacitor/status-bar',
            '@capacitor-community/apple-sign-in',
            '@capacitor-community/contacts',
            '@capacitor-community/keep-awake',
          ],
        },
      },
    },
  },
}));
