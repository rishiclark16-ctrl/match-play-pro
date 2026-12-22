/**
 * What a scanned (or shown) QR code means. Pure, tested.
 * The web app shows `…/join?code=X` (round) and `…/friends?add=X` (friend); its origin
 * inside the old app is capacitor://localhost, so only the query matters.
 */
export type QrTarget =
  | { kind: 'join'; code: string }
  | { kind: 'friend'; code: string }
  /** A bare code: whichever screen scanned it decides. */
  | { kind: 'code'; code: string };

const CODE = /^[A-Z0-9]{6}$/;
const clean = (v: string | null | undefined): string | null => {
  const c = (v ?? '').trim().toUpperCase();
  return CODE.test(c) ? c : null;
};

export function parseQr(text: string): QrTarget | null {
  const raw = (text ?? '').trim();
  const bare = clean(raw);
  if (bare) return { kind: 'code', code: bare };
  const m = /^[a-z][a-z0-9+.-]*:\/\/([^?#]*)(?:\?([^#]*))?/i.exec(raw);
  if (!m) return null;
  const params = new URLSearchParams(m[2] ?? '');
  const add = clean(params.get('add'));
  if (add) return { kind: 'friend', code: add };
  const segments = m[1].split('/').filter(Boolean);
  const at = segments.findIndex(s => s.toLowerCase() === 'join');
  if (at < 0) return null;
  const code = clean(params.get('code')) ?? clean(segments[at + 1]);
  return code ? { kind: 'join', code } : null;
}

/** QR contents. Custom scheme, so the phone's own camera opens the app too. */
export const joinQrValue = (code: string) => `matchgolf://join?code=${encodeURIComponent(code)}`;
export const friendQrValue = (code: string) => `matchgolf://friends?add=${encodeURIComponent(code)}`;
