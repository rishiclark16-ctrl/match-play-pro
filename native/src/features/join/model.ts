/** Join-by-code rules. Keep in step with validateJoinCode in src/lib/validation.ts (which needs zod). */
export const CODE_LENGTH = 6;
export const cleanCode = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH);
export const isValidCode = (v: string) => /^[A-HJ-NP-Z2-9]{6}$/.test(v);
/** A pending code is only worth resuming for a little while. */
export const PENDING_TTL_MS = 60 * 60 * 1000;
export function parsePending(raw: string | null, now: number): string | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as { code?: string; at?: number };
    return p.code && isValidCode(p.code) && typeof p.at === 'number' && now - p.at < PENDING_TTL_MS ? p.code : null;
  } catch { return null; }
}
