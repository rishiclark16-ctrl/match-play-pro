import { createRoot } from "react-dom/client";
import { registerSW } from "virtual:pwa-register";
import { initSentry } from "./lib/sentry";
import { initPostHog } from "./lib/posthog";
import { logger } from "./lib/logger";
import App from "./App.tsx";
import "./index.css";

// Error tracking and analytics. Both SDKs load after the first paint (see
// lib/sentry.ts and lib/posthog.ts); errors and events from before then are
// queued, not lost. initSentry() also starts catching uncaught errors now.
initSentry();
initPostHog();

// Register service worker only on web (not in Capacitor native app)
// Capacitor's WKWebView doesn't support ServiceWorkerRegistration
const isCapacitor = !!(window as unknown as { Capacitor?: unknown }).Capacitor ||
                    window.location.protocol === 'capacitor:';

if (!isCapacitor && 'serviceWorker' in navigator) {
  registerSW({
    onRegistered(registration) {
      if (registration) {
        logger.info('Service Worker registered');
      }
    },
    onRegisterError(error) {
      logger.error('Service Worker registration failed', error);
    },
  });
}

// Global error handlers for uncaught errors. Sentry reports these itself (its
// own handlers, or initSentry's queue before the SDK has loaded), so they're
// logged here without a second report.
window.addEventListener('error', (event) => {
  logger.error('Uncaught error', event.error, { report: false });
});

window.addEventListener('unhandledrejection', (event) => {
  logger.error('Unhandled promise rejection', event.reason, { report: false });
});

createRoot(document.getElementById("root")!).render(<App />);
