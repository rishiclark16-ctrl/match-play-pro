/** Legal and support pages: readable signed in or out. */
const LEGAL = ['/privacy-policy', '/terms-of-service', '/support'];

/** Paths reachable signed out: sign-in, the legal pages, the engine check (CI flow 01), dev screens and the offline demo round and its results, and join links (the join screen keeps the code and sends you to sign in). */
export function isPublicRoute(pathname: string): boolean {
  const p = pathname.replace(/\/+$/, '') || '/';
  return p === '/sign-in' || LEGAL.includes(p) || p === '/join' || p.startsWith('/join/') || p === '/engine-check' || p === '/round/demo' || p === '/round/demo-wolf' || p === '/round/demo/complete' || p.startsWith('/dev/');
}

/** Where the gate sends this visitor, or null to stay put. */
export function gateRedirect(args: { status: 'loading' | 'signed_in' | 'signed_out'; pathname: string; needsOnboarding: boolean }): '/sign-in' | '/' | '/onboarding' | null {
  const { status, pathname, needsOnboarding } = args;
  if (status === 'signed_out') return isPublicRoute(pathname) ? null : '/sign-in';
  if (status !== 'signed_in') return null;
  if (pathname === '/sign-in') return '/';
  // Public pages (a join link, the legal pages) are never interrupted.
  if (needsOnboarding && pathname !== '/onboarding' && !isPublicRoute(pathname)) return '/onboarding';
  return null;
}
