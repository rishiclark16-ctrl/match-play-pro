/** Header-safe values for the speech-to-text request, kept in step with native services/speechRequest.ts. */

/** Letters NFD can't split into a base letter and an accent. */
const FOLD: Record<string, string> = {
  'ł': 'l', 'Ł': 'L', 'ø': 'o', 'Ø': 'O', 'đ': 'd', 'Đ': 'D', 'ð': 'd', 'Ð': 'D', 'þ': 'th', 'Þ': 'Th',
  'æ': 'ae', 'Æ': 'Ae', 'œ': 'oe', 'Œ': 'Oe', 'ß': 'ss', 'ı': 'i', '’': "'", '‘': "'",
};

/**
 * HTTP headers can't carry "Łukasz": fetch can reject the whole request. The edge
 * function reads X-Player-Names as plain comma-separated text (no decoding) and its
 * body is the audio, so names are folded to ASCII. ASCII names go unchanged.
 * A name with no Latin letters is left out (it is only a recognition hint).
 */
export function headerNames(playerNames: string[]): string {
  return playerNames
    .map((n) => n
      .replace(/[\u0080-\uffff]/g, (c) => FOLD[c] ?? c)
      .normalize('NFD')
      .replace(/[^\x20-\x7e]|,/g, '')
      .trim())
    .filter(Boolean)
    .join(',');
}
