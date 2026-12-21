/** Paths reachable signed out: sign-in, the engine check (CI flow 01), dev screens and the offline demo round. */
export function isPublicRoute(pathname: string): boolean {
  const p = pathname.replace(/\/+$/, '') || '/';
  return p === '/sign-in' || p === '/engine-check' || p === '/round/demo' || p === '/round/demo-wolf' || p.startsWith('/dev/');
}
