/** Paths reachable signed out: sign-in, the engine check (CI flow 01), dev screens and the offline demo round and its results, and join links (the join screen keeps the code and sends you to sign in). */
export function isPublicRoute(pathname: string): boolean {
  const p = pathname.replace(/\/+$/, '') || '/';
  return p === '/sign-in' || p === '/join' || p.startsWith('/join/') || p === '/engine-check' || p === '/round/demo' || p === '/round/demo-wolf' || p === '/round/demo/complete' || p.startsWith('/dev/');
}
