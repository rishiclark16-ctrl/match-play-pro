/**
 * Pure parts of the speech-to-text request, kept in step with web
 * src/lib/speechProvider.ts (same edge function, same headers).
 */
export interface TranscriptResult { transcript: string; alternatives: string[]; confidence: number }

function jwtAlg(token: string): string | null {
  try {
    const part = token.split('.')[0].replace(/-/g, '+').replace(/_/g, '/');
    const pad = part + '='.repeat((4 - (part.length % 4)) % 4);
    return JSON.parse(atob(pad)).alg ?? null;
  } catch { return null; }
}

/** Letters NFD can't split into a base letter and an accent. */
const FOLD: Record<string, string> = {
  'ł': 'l', 'Ł': 'L', 'ø': 'o', 'Ø': 'O', 'đ': 'd', 'Đ': 'D', 'ð': 'd', 'Ð': 'D', 'þ': 'th', 'Þ': 'Th',
  'æ': 'ae', 'Æ': 'Ae', 'œ': 'oe', 'Œ': 'Oe', 'ß': 'ss', 'ı': 'i', '’': "'", '‘': "'",
};

/**
 * HTTP headers can't carry "Łukasz": fetch can reject the whole request. The edge
 * function reads X-Player-Names as plain comma-separated text (no decoding) and its
 * body is the audio, so names are folded to ASCII. ASCII names go unchanged, like
 * web. A name with no Latin letters is left out (it is only a recognition hint).
 */
export function headerNames(playerNames: string[]): string {
  return playerNames
    .map((n) => n
      .replace(/[^\x00-\x7f]/g, (c) => FOLD[c] ?? c)
      .normalize('NFD')
      .replace(/[^\x20-\x7e]|,/g, '')
      .trim())
    .filter(Boolean)
    .join(',');
}

/**
 * The edge relay rejects ES256 JWTs (Apple Sign-In), so like web: send the anon
 * key as Bearer and the user's token in X-User-Token when the alg isn't HS256.
 */
export function speechHeaders(accessToken: string, apiKey: string, contentType: string, playerNames: string[]): Record<string, string> {
  const alg = jwtAlg(accessToken);
  const useAnon = alg !== null && alg !== 'HS256';
  const headers: Record<string, string> = {
    Authorization: `Bearer ${useAnon ? apiKey : accessToken}`,
    'Content-Type': contentType,
    'X-Player-Names': headerNames(playerNames),
    apikey: apiKey,
  };
  if (useAnon) headers['X-User-Token'] = accessToken;
  return headers;
}

/** iOS/Android recordings from expo-audio's HIGH_QUALITY preset are AAC in .m4a. */
export function contentTypeForUri(uri: string): string {
  const ext = uri.split('?')[0].split('.').pop()?.toLowerCase();
  if (ext === 'm4a' || ext === 'mp4' || ext === 'aac') return 'audio/mp4';
  if (ext === 'webm') return 'audio/webm';
  if (ext === 'wav') return 'audio/wav';
  if (ext === '3gp') return 'audio/3gpp';
  return 'audio/mp4';
}

export async function errorMessage(res: { text: () => Promise<string> }): Promise<string> {
  const body = await res.text().catch(() => '');
  try { return JSON.parse(body).error || 'Transcription failed'; } catch { return 'Transcription failed'; }
}
