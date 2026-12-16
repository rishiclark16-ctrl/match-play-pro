import type { Standing, TournamentCard, TournamentSettings } from './types';

/** Stableford points for a net score on a par (double bogey or worse = 0). */
export function stablefordPoints(net: number, par: number): number {
  return Math.max(0, 2 + par - net);
}

/**
 * Splits the pot by place; tied players share the prizes of the places they cover.
 * Works in cents and always pays out the whole pot.
 */
export function payoutsFor(ranked: { place: number | null }[], pot: number, shares: number[]): number[] {
  const potCents = Math.round(pot * 100);
  const prize = shares.map(s => Math.floor(potCents * s));
  // Rounding leftovers go to first place so the pot is paid out exactly.
  const sum = prize.reduce((a, b) => a + b, 0);
  if (prize.length && sum < potCents && shares.reduce((a, b) => a + b, 0) >= 0.999) prize[0] += potCents - sum;
  const out = ranked.map(() => 0);
  let i = 0;
  while (i < ranked.length) {
    const place = ranked[i].place;
    if (place == null) break;
    let j = i;
    while (j < ranked.length && ranked[j].place === place) j++;
    const tied = j - i;
    let pool = 0;
    for (let p = place - 1; p < place - 1 + tied; p++) pool += prize[p] ?? 0;
    const each = Math.floor(pool / tied);
    for (let k = i; k < j; k++) out[k] = each + (k - i < pool - each * tied ? 1 : 0);
    i = j;
  }
  // Prizes for places nobody reached (fewer finishers than paid places) go to the leaders.
  const leaders = ranked.filter(r => r.place === 1).length;
  const left = potCents - out.reduce((a, b) => a + b, 0);
  if (leaders && left > 0) for (let k = 0; k < leaders; k++) out[k] += Math.floor(left / leaders) + (k < left % leaders ? 1 : 0);
  return out.map(c => c / 100);
}

/**
 * The tournament leaderboard from every card in every round. A player who hasn't
 * started is listed last with no position. Ties share a position ("T2") and split
 * the prize money for the places they cover.
 */
export function buildLeaderboard(cards: TournamentCard[], settings: TournamentSettings): Standing[] {
  const by = new Map<string, Standing & { par: number }>();
  for (const card of cards) {
    const s = by.get(card.entrantKey) ?? {
      entrantKey: card.entrantKey, name: card.name, position: '', place: null,
      holesPlayed: 0, gross: 0, net: 0, toPar: 0, points: 0, rankValue: 0, payout: 0, par: 0,
    };
    card.gross.forEach((g, h) => {
      if (g == null || g <= 0) return;
      const par = card.pars[h] ?? 4;
      const net = g - (card.strokes[h] ?? 0);
      s.holesPlayed++;
      s.gross += g;
      s.net += net;
      s.par += par;
      s.points += stablefordPoints(net, par);
    });
    by.set(card.entrantKey, s);
  }
  const list: Standing[] = [...by.values()].map(({ par, ...s }) => {
    s.toPar = settings.format === 'stableford' ? 0 : (settings.format === 'net' ? s.net : s.gross) - par;
    s.rankValue = settings.format === 'stableford' ? -s.points : s.toPar;
    return s;
  });
  const started = list
    .filter(s => s.holesPlayed > 0)
    .sort((a, b) => a.rankValue - b.rankValue || a.name.localeCompare(b.name));
  const waiting = list.filter(s => s.holesPlayed === 0).sort((a, b) => a.name.localeCompare(b.name));
  started.forEach(s => {
    s.place = started.findIndex(o => o.rankValue === s.rankValue) + 1;
    const tied = started.filter(o => o.rankValue === s.rankValue).length > 1;
    s.position = `${tied ? 'T' : ''}${s.place}`;
  });
  const ranked = [...started, ...waiting];
  const pot = settings.entryFee * list.length;
  if (pot > 0) payoutsFor(ranked, pot, settings.payouts).forEach((p, i) => { ranked[i].payout = p; });
  return ranked;
}
