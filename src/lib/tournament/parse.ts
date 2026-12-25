import type { TournamentFormat } from './types';
import { DEFAULT_CONFIG, readConfig, type TournamentConfig } from './config';

/** What a spoken tournament setup turns into (AI or offline). Words only, no ids. */
export interface TournamentDraft {
  name: string | null;
  format: TournamentFormat;
  entryFee: number;
  fieldSize: number | null;
  config: TournamentConfig;
  /** Things that were said but aren't set up, in plain words. */
  notes: string[];
}

const WORD_NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, eight: 8, ten: 10, twelve: 12, sixteen: 16, twenty: 20, 'twenty-four': 24, thirty: 30, forty: 40, fifty: 50, hundred: 100 };
const n = (w: string | undefined) => (w == null ? NaN : /^\d/.test(w) ? Number(w) : WORD_NUM[w.toLowerCase()] ?? NaN);

/**
 * Offline reading of "Saturday Cup at Sonoma, 16 guys, net best ball, $20 in,
 * two flights, skins and closest to the pin on the par 3s". The AI planner
 * (plan-tournament) does this better; this is the fallback with no signal.
 */
export function parseTournament(text: string): TournamentDraft {
  const t = ` ${text.toLowerCase().replace(/[’']/g, "'")} `;
  const c: TournamentConfig = structuredClone(DEFAULT_CONFIG);
  const notes: string[] = [];

  const format: TournamentFormat = /stableford/.test(t) ? 'stableford' : /\bgross\b/.test(t) && !/\bnet\b/.test(t) ? 'gross' : 'net';

  const fee = /\$\s?(\d+(?:\.\d{1,2})?)\s*(?:in|entry|a (?:head|man|player|person)|each|buy[- ]?in)/.exec(t)
    ?? /(?:entry|buy[- ]?in)(?: fee)?(?: of| is)?\s*\$?\s?(\d+)/.exec(t)
    ?? /(\d+|[a-z-]+)\s*(?:bucks|dollars)\s*(?:in|a (?:head|man|player)|each)/.exec(t);
  const feeN = fee ? n(fee[1]) : NaN;
  const entryFee = Number.isFinite(feeN) ? Math.min(10000, feeN) : 0;

  const field = /(\d+|\w+)\s*(?:guys|players|golfers|people|man field|of us|ladies)/.exec(t);
  const fieldSize = field && Number.isFinite(n(field[1])) ? n(field[1]) : null;

  const flights = /(\d|two|three|four)\s*flights?/.exec(t);
  if (flights) c.flights = Math.min(4, Math.max(1, n(flights[1]) || 1));

  const pct = /(\d{2,3})\s*(?:%|percent)(?: of)?(?: handicaps?| hcp)?/.exec(t);
  if (pct) c.handicapPct = Math.min(100, Number(pct[1])) / 100;
  const cap = /(?:cap(?:ped)?|max(?:imum)?)(?: handicaps?)?(?: at| of)?\s*(\d{1,2})/.exec(t);
  if (cap) c.handicapCap = Number(cap[1]);

  if (/scramble/.test(t)) c.teams = { ...c.teams, mode: /two[- ]?(?:man|person)|2[- ]?(?:man|person)/.test(t) ? 'pairs' : 'group', scoring: 'scramble', counts: 1, alsoIndividual: false };
  else if (/(\d|two|three)\s*best balls?|best (\d|two|three) balls?/.test(t)) {
    const m = /(\d|two|three)\s*best balls?|best (\d|two|three) balls?/.exec(t)!;
    c.teams = { mode: 'group', scoring: 'best_ball', counts: n(m[1] ?? m[2]) || 2, alsoIndividual: false };
  } else if (/best ?ball|four[- ]?ball|better ball/.test(t)) c.teams = { mode: 'pairs', scoring: 'best_ball', counts: 1, alsoIndividual: /individual|and (?:stroke|medal)/.test(t) };
  else if (/team (?:total|aggregate)|aggregate/.test(t)) c.teams = { mode: 'group', scoring: 'aggregate', counts: 1, alsoIndividual: false };

  if (/ryder|presidents cup|team usa|us (?:vs?\.?|versus|against) (?:them|europe)/.test(t)) {
    c.ryder = { ...c.ryder, on: true };
    const sides = /\b([A-Z][\w']+(?: [A-Z][\w']+)?) (?:vs?\.?|versus|against) ([A-Z][\w']+(?: [A-Z][\w']+)?)/.exec(text);
    if (sides && !/^(us|them)$/i.test(sides[1])) c.ryder = { ...c.ryder, nameA: sides[1], nameB: sides[2] };
  }

  const skinsFee = /\$\s?(\d+)\s*(?:for |in )?(?:the )?skins|skins (?:for |at )?\$\s?(\d+)/.exec(t);
  if (/skins/.test(t)) c.skins = { fee: skinsFee ? Number(skinsFee[1] ?? skinsFee[2]) : 0, net: !/gross skins/.test(t) };

  const prize = (re: RegExp, after?: RegExp) => { const m = re.exec(t) ?? (after ? after.exec(t) : null); return m ? Number(m[1]) : 0; };
  if (/closest|ctp|nearest the pin|kp\b/.test(t)) {
    const hole = /(?:closest|ctp|nearest the pin)[^.,]*?(?:on|at) (?:hole |#|number )?(\d{1,2})\b/.exec(t);
    c.contests.push({ id: 'ctp', type: 'ctp', holes: hole ? [Number(hole[1])] : 'par3s', prize: prize(/\$\s?(\d+)\s*(?:for )?(?:the )?(?:closest|ctp)/, /(?:closest|ctp|nearest the pin)[^$.]{0,30}?(?:for |at )?\$\s?(\d+)/), winners: {} });
  }
  if (/long(?:est)? drive/.test(t)) {
    const hole = /long(?:est)? drive[^.,]*?(?:on|at) (?:hole |#|number )?(\d{1,2})\b/.exec(t);
    c.contests.push({ id: 'ld', type: 'long_drive', holes: [hole ? Number(hole[1]) : 18], prize: prize(/\$\s?(\d+)\s*(?:for )?(?:the )?long/, /long(?:est)? drive[^$.]{0,30}?(?:for |at )?\$\s?(\d+)/), winners: {} });
    if (!hole) notes.push('Long drive on 18 (say a hole to change it)');
  }
  if (/\b(bowling|darts|pool|poker|pickleball|tennis|fantasy football|disc golf|mini ?golf|putt-putt)\b/.test(t) && !/\bgolf (?:tournament|course)\b/.test(t)) notes.push('Not a golf tournament');
  if (/countback|match(?:ing)? cards/.test(t)) c.tiebreak = 'countback';
  if (/split ties|ties split/.test(t)) c.tiebreak = 'share';
  const series = /(?:counts? (?:toward|towards|for)|part of) (?:the |our )?([a-z0-9' ]{3,40}?)(?: season| league| series| order of merit)?(?:[,.]| and |$)/.exec(t);
  if (series) c.series = series[1].trim().replace(/\b\w/g, ch => ch.toUpperCase());

  for (const [re, what] of [[/calcutta|auction/, 'Calcutta (collect it off the app)'], [/alternate shot|foursomes/, 'Alternate shot (play it as a scramble or best ball)'], [/shotgun/, 'Shotgun start: set it in pairings'], [/mulligan/, 'Mulligans (house rule, not scored)'], [/cut after/, 'A cut (not supported yet)']] as [RegExp, string][]) if (re.test(text.toLowerCase())) notes.push(what);

  const named = /^\s*([A-Z][\w'&]*\s+(?:cup|classic|open|invitational|championship|outing))\b/i.exec(text.trim()) ?? /^\s*([A-Z][\w'&]*(?:\s+[A-Z0-9][\w'&]*){0,5})/.exec(text.trim());
  const nameMatch = /(?:called|named)\s+(?:the\s+)?([^,.]{3,60})/i.exec(text) ?? (named && /cup|classic|open|invitational|championship|trip|scramble|tournament|outing|member/i.test(named[1]) ? named : null);
  const name = nameMatch ? nameMatch[1].trim().slice(0, 80) : null;

  return { name, format, entryFee, fieldSize, config: readConfig(c), notes };
}
