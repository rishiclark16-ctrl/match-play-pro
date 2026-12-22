/**
 * Where a `matchgolf://` (or https) link goes. Native copy of `routeForDeepLink` in
 * src/hooks/useDeepLinks.ts (that file imports react-router and Capacitor): keep in step.
 * Two differences: ids and codes keep their case, and `?add=` is kept for friend links.
 */
export function routeForDeepLink(link: string): string | null {
  const m = /^([a-z][a-z0-9+.-]*):\/\/([^?#]*)(?:\?([^#]*))?/i.exec(link);
  if (!m) return null;
  const web = /^https?$/i.test(m[1]);
  // A custom scheme puts the first segment in the host; a web link's host is dropped.
  const segments = m[2].split('/').filter(Boolean);
  if (web) segments.shift();
  const params = new URLSearchParams(m[3] ?? '');
  const [first = '', id] = segments;
  switch (first.toLowerCase()) {
    case '': case 'home': return '/';
    case 'round': return id ? `/${['round', ...segments.slice(1)].join('/')}` : null;
    case 'tournament': return id ? `/tournament/${id}` : null;
    case 'join': {
      const code = id || params.get('code');
      return code ? `/join?code=${encodeURIComponent(code)}` : '/join';
    }
    case 'friends': {
      const add = params.get('add');
      return `/social?tab=friends${add ? `&add=${encodeURIComponent(add)}` : ''}`;
    }
    case 'groups': return id ? `/groups/${id}` : '/social?tab=groups';
    case 'profile': return id ? `/profile/${id}` : '/profile';
    case 'stats': return '/stats';
    case 'play': return '/play';
    case 'new': case 'new-round': return '/new-round';
    default: return null;
  }
}

/** For Expo Router's +native-intent: rewrite the links we know, leave every other path alone. */
export function redirectPath(path: string): string {
  if (!/^(matchgolf|https?):\/\//i.test(path)) return path;
  return routeForDeepLink(path) ?? path;
}
