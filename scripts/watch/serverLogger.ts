/** Console-only stand-in for src/lib/logger.ts in the watch-api bundle (no Sentry on the server). */
const log = (level: 'log' | 'warn' | 'error') => (message: string, ...rest: unknown[]) => console[level](message, ...rest);
export const logger = { debug: log('log'), info: log('log'), warn: log('warn'), error: log('error') };
export default logger;
