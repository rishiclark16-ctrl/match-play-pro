/**
 * Edge cases, second batch: how golfers actually talk (rambling voice, shorthand,
 * emoji, Spanish), odd amounts and handicaps, lopsided teams, too many games for the
 * group, and bets that aren't a round. Same shape and rules as edgeCases.ts.
 */
import type { EvalCase } from './cases';

const FOUR = ['Jack', 'Jim', 'Tim'];

export const EDGE_CASES_MORE: EvalCase[] = [
  // ── How it's said ──────────────────────────────────────────────────────────
  {
    id: 'edge-ramble', catalog: ['skins'],
    text: "um okay so uh we're gonna play at uh Pebble I think with Jack and um Tim and let's do like two dollar skins I guess",
    expect: { players: ['Jack', 'Tim'], games: [{ type: 'skins', stake: 2 }], course: { query: 'pebble' }, nothingUnsupported: true },
  },
  {
    id: 'edge-spanish', catalog: ['skins'], aiOnly: true,
    text: 'Skins a cinco dólares con Juan y Pedro',
    expect: { players: ['Juan', 'Pedro'], games: [{ type: 'skins', stake: 5 }], nothingUnsupported: true },
  },
  {
    id: 'edge-shorthand-2v2', catalog: ['fourball_match'], aiOnly: true,
    text: 'BB 2v2 me+jack v jim+tim $10/man',
    expect: { players: FOUR, games: [{ type: 'match', stake: 10, teamScoring: 'best', teams: [['me', 'Jack'], ['Jim', 'Tim']] }] },
  },
  {
    id: 'edge-emoji', catalog: ['skins'], aiOnly: true,
    text: 'skins 💰 $5 w/ Jack 🏌️',
    expect: { players: ['Jack'], games: [{ type: 'skins', stake: 5 }], nothingUnsupported: true },
  },
  {
    id: 'edge-duplicate-game', catalog: ['skins'],
    text: 'skins $5 with Jack and skins',
    expect: { players: ['Jack'], games: [{ type: 'skins', stake: 5 }] },
  },

  // ── Handicaps ──────────────────────────────────────────────────────────────
  {
    id: 'edge-scratch', catalog: ['nassau'], aiOnly: true,
    text: "I'm scratch, $5 nassau with Jack",
    expect: { players: ['Jack'], games: [{ type: 'nassau', stake: 5 }], userHandicap: 0 },
  },
  {
    id: 'edge-plus-handicap', catalog: ['skins'], aiOnly: true,
    text: "I'm a 10 and Jack's a plus two, a buck skins",
    expect: { players: ['Jack'], games: [{ type: 'skins', stake: 1 }], userHandicap: 10, nothingUnsupported: true },
  },
  {
    id: 'edge-three-quarter-handicaps', catalog: ['skins'], aiOnly: true,
    text: 'three quarter handicaps, $2 skins with Jack and Tim',
    expect: { players: ['Jack', 'Tim'], games: [{ type: 'skins', stake: 2 }], handicaps: { mode: 'percent', percent: 75 } },
  },

  // ── Amounts ────────────────────────────────────────────────────────────────
  {
    id: 'edge-fraction-stake', catalog: ['nassau'],
    text: '$2.50 nassau with Jack',
    expect: { players: ['Jack'], games: [{ type: 'nassau', stake: 2.5 }] },
  },
  {
    id: 'edge-zero-stake', catalog: ['nassau', 'beer_stakes'], aiOnly: true,
    text: 'nassau with Jack at the muni, no money, just for fun',
    expect: { players: ['Jack'], games: [{ type: 'nassau' }], why: [{ said: 'money|fun', why: 'not_money' }] },
    draft: { ready: true, games: ['nassau'], assumption: 'with no money' },
  },
  {
    id: 'edge-negative-stake', catalog: ['skins'], aiOnly: true,
    text: 'minus five dollar skins with Jack',
    expect: { players: ['Jack'], extraGames: true, why: [{ said: 'minus|negative', why: ['unclear', 'conflict'] }] },
  },
  {
    id: 'edge-5-5-10', catalog: ['nassau'], aiOnly: true,
    text: '5-5-10 nassau with Jack',
    expect: {
      players: ['Jack'], games: [{ oneOf: [{ type: 'nassau', stake: 5 }, { type: 'nassau', stake: 10 }, { type: 'custom' }] }],
      why: [{ said: '10|5-5-10', why: ['limit', 'unclear', 'conflict'] }],
    },
  },

  // ── Teams and player counts ────────────────────────────────────────────────
  {
    id: 'edge-uneven-teams', catalog: ['fourball_match'], aiOnly: true,
    text: 'me and Jack vs Jim, best ball match $10',
    expect: { players: ['Jack', 'Jim'], games: [{ type: 'match', stake: 10 }] },
    draft: { issue: 'player_count', fix: 'Leave out' },
  },
  {
    id: 'edge-too-many-games', catalog: ['skins', 'nassau', 'nines'],
    text: 'a buck skins, nassau and nines with Jack Jim and Tim at Sonoma',
    expect: { players: FOUR, games: [{ type: 'skins', stake: 1 }, { type: 'nassau', stake: 1 }, { type: 'nines', stake: 1 }] },
    draft: { issue: 'player_count', fix: 'Play Sixes instead', then: { swapGames: { nines: 'sixes' } }, ready: true },
  },
  {
    id: 'edge-tee-no-course', catalog: ['skins'],
    text: 'from the tips, skins $2 with Jack',
    expect: { players: ['Jack'], games: [{ type: 'skins', stake: 2 }], course: { tee: 'tips' } },
    draft: { issue: 'course', fix: 'Search' },
  },
  {
    id: 'edge-back-nine', catalog: ['skins'],
    text: 'back nine at the muni with Jack, $1 skins',
    expect: { players: ['Jack'], games: [{ type: 'skins', stake: 1 }], course: { holes: 9, nine: 'back' } },
  },

  // ── Not set up from a sentence ─────────────────────────────────────────────
  {
    id: 'edge-press-on-demand', catalog: ['nassau', 'custom_press'], aiOnly: true,
    text: '$5 nassau with Jack, you can press whenever you want',
    expect: { players: ['Jack'], games: [{ type: 'nassau', stake: 5 }], why: [{ said: 'press', why: ['game_builder', 'limit', 'in_hole'] }] },
  },
  {
    id: 'edge-rabbit-and-skins', catalog: ['rabbit', 'skins'],
    text: 'rabbit and $2 skins with Jack Jim and Tim at Sonoma',
    expect: { players: FOUR, games: [{ type: 'skins', stake: 2 }], why: [{ said: 'rabbit', why: 'game_builder' }] },
    draft: { notes: ['game_builder'], fix: 'Open the Game Builder', ready: true },
  },
  {
    id: 'edge-masters-bet', catalog: ['not_golf'], aiOnly: true,
    text: 'put $20 on Scheffler to win the Masters',
    expect: { noGames: true, notARound: true, why: [{ said: 'masters|scheffler', why: ['not_golf', 'unclear'] }] },
    draft: { notARound: true, ready: false },
  },
];
