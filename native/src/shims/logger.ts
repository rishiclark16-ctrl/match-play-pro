/**
 * Native stand-in for src/lib/logger.ts (which loads the web Sentry SDK).
 * Same API: console in development, Sentry in production.
 */
import { addBreadcrumb, captureException, captureMessage } from '../services/sentry';

interface LogOptions {
  data?: Record<string, unknown>;
  /** Send to Sentry in production. Errors are sent unless this is false. */
  report?: boolean;
}

const isDev = () => typeof __DEV__ !== 'undefined' && __DEV__;

export const logger = {
  debug(message: string, options?: LogOptions) {
    if (isDev()) console.log(`[DEBUG] ${message}`, options?.data ?? '');
    if (options?.data) addBreadcrumb('debug', message, options.data);
  },
  info(message: string, options?: LogOptions) {
    if (isDev()) console.info(`[INFO] ${message}`, options?.data ?? '');
    if (options?.data) addBreadcrumb('info', message, options.data);
    if (options?.report && !isDev()) captureMessage(message, 'info');
  },
  warn(message: string, options?: LogOptions) {
    if (isDev()) console.warn(`[WARN] ${message}`, options?.data ?? '');
    addBreadcrumb('warning', message, options?.data);
    if (options?.report && !isDev()) captureMessage(message, 'warning');
  },
  error(message: string, error?: unknown, options?: LogOptions) {
    if (isDev()) console.error(`[ERROR] ${message}`, error, options?.data ?? '');
    // Breadcrumb first, so the report below carries it.
    addBreadcrumb('error', message, {
      error: error instanceof Error ? error.message : (error as { message?: string } | undefined)?.message ?? String(error),
      ...options?.data,
    });
    if (isDev() || options?.report === false) return;
    if (error instanceof Error) captureException(error, { message, ...options?.data });
    else captureMessage(message, 'error');
  },
  action(action: string, data?: Record<string, unknown>) {
    if (isDev()) console.info(`[ACTION] ${action}`, data ?? '');
    addBreadcrumb('user', action, data);
  },
  api(method: string, endpoint: string, status?: number, data?: Record<string, unknown>) {
    addBreadcrumb('http', `${method} ${endpoint} ${status ?? ''}`, { method, endpoint, status, ...data });
  },
};

export default logger;
