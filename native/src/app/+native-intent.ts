import { redirectPath } from '../features/links/deepLinks';

/** Every incoming link, cold start or warm, passes through here before routing. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    return redirectPath(path);
  } catch {
    return path;
  }
}
