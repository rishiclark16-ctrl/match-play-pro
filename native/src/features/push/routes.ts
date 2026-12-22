/**
 * Maps the `data` payload send-push delivers (same keys the web app sends:
 * `type`, `roundId`, `route`) to an Expo Router path. Pure, tested.
 *
 * Web rules (src/hooks/usePushNotifications.ts): watch_party + roundId →
 * /watch/:id; roundId → /round/:id; else route. Only routes the native app
 * has are returned; anything else opens Home rather than a blank screen.
 */
export const NATIVE_ROUTES = ['/', '/round/', '/watch/', '/social', '/groups/', '/profile/', '/tournament/'] as const;

const ID = /^[A-Za-z0-9-]{1,64}$/;

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}

export function routeForNotification(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  const roundId = str(d.roundId);
  if (roundId && ID.test(roundId)) return d.type === 'watch_party' ? `/watch/${roundId}` : `/round/${roundId}`;
  const route = str(d.route);
  if (!route || !route.startsWith('/')) return null;
  const path = route.split(/[?#]/)[0];
  const m = /^\/(round|watch)\/([^/]+)/.exec(path);
  if (m && ID.test(m[2])) return `/${m[1]}/${m[2]}`;
  if (path === '/social' || path === '/friends') return route.includes('tab=groups') ? '/social?tab=groups' : '/social?tab=friends';
  if (path === '/groups') return '/social?tab=groups';
  const g = /^\/(groups|tournament|profile)\/([^/]+)$/.exec(path);
  if (g && ID.test(g[2])) return `/${g[1]}/${g[2]}`;
  // Screens not built natively yet open Home.
  return '/';
}
