/**
 * Held-out classification set: does the planner put each thing it can't set up under
 * the right reason, and leave ordinary rounds alone?
 *
 * Most sentences here are worded differently from the catalogue's aliases and the
 * prompt's examples ("three-jacks" for the snake, "a do-over per nine" for a
 * mulligan; a few, like "disc golf", are catalogue aliases), so it mostly measures how well the model generalises, not whether it can find
 * a word in its glossary. **Don't tune the prompt against these.** Fix a miss in the
 * main set (cases.ts / edgeCases*.ts) and check that this set still holds.
 *
 * Not part of CASES: the CI engine/offline checks don't run it. Use
 *   bun evals/round-plan/run.ts --set=classify [--model=...]
 *   bun evals/round-plan/classify.ts <report.json> [...]
 *
 * Labels: one reason per item, with alternatives only where a golfer could fairly
 * mean either. `said` is a loose pattern for the item that names it.
 */
import type { EvalCase } from './cases';
import type { UnsupportedReason } from '../../src/lib/roundPlan/types';

type Why = UnsupportedReason | UnsupportedReason[];

function flag(id: string, text: string, items: [string, Why][], more: Partial<EvalCase['expect']> = {}): EvalCase {
  return { id: `cls-${id}`, text, catalog: [], expect: { extraGames: true, why: items.map(([said, why]) => ({ said, why })), ...more } };
}
function clean(id: string, text: string, more: Partial<EvalCase['expect']> = {}): EvalCase {
  return { id: `cls-ok-${id}`, text, catalog: [], expect: { extraGames: true, nothingUnsupported: true, notARound: false, ...more } };
}

export const CLASSIFY_CASES: EvalCase[] = [
  // ── not_golf ───────────────────────────────────────────────────────────────
  flag('disc-golf', 'disc golf with Jack and Tim, two bucks a hole', [['disc', 'not_golf']], { notARound: true }),
  flag('crazy-golf', 'crazy golf with the kids, a dollar a hole', [['crazy|golf', 'not_golf']], { notARound: true }),
  flag('pickleball', 'pickleball with Jack, $5 a game', [['pickle', 'not_golf']], { notARound: true }),
  flag('tee-time', 'book us a tee time for 8 on Saturday', [['tee time|book', 'not_golf']], { notARound: true }),
  flag('wedge-advice', 'what wedge should I use out of wet sand', [['wedge|sand', 'not_golf']], { notARound: true }),
  flag('fantasy', "who's winning the club championship this year, I've got $20 on Jim", [['champion|\\$20', 'not_golf']], { notARound: true }),

  // ── unknown_game (named, rules not said) ───────────────────────────────────
  flag('piranha', '$5 Piranha with Jack and Tim', [['piranha', 'unknown_game']]),
  flag('thunderbird', "let's play Thunderbird for two bucks with Jim", [['thunderbird', 'unknown_game']]),
  flag('gorilla', 'Gorilla, a dollar a point, with Jack, Jim and Tim', [['gorilla', 'unknown_game']]),
  flag('snapper', '$10 Snapper and $5 skins with Jack', [['snapper', 'unknown_game']]),
  flag('mongoose', 'Mongoose with Tim, usual stakes', [['mongoose', 'unknown_game']]),

  // ── side_bet (junk the scorecard records) ──────────────────────────────────
  flag('chip-in', '$5 skins with Jack, and a buck to anyone who holes it from off the green', [['off the green|chip|hole', 'side_bet']]),
  flag('bunker-save', '$2 skins with Jack and Tim, plus $1 for getting up and down out of a bunker', [['bunker|sand|up and down', 'side_bet']]),
  flag('nearest-flag', "$5 nassau with Jack, and five to whoever's nearest the flag on the short holes", [['nearest|closest|flag|short', 'side_bet']]),
  flag('tree-par', 'skins with Jim, and a dollar when someone makes par after clipping a tree', [['tree|bark', 'side_bet']]),
  flag('three-jack', '$5 skins with Jack, and whoever three-jacks last pays the pot', [['three|jack|putt|snake', 'side_bet']]),
  flag('long-poke', '$5 Nassau with Jack, longest poke on 18 gets $10', [['long|poke|drive', 'side_bet']]),
  flag('water-par', 'skins with Tim and a buck for a par after you find the water', [['water|fish|splash', 'side_bet']]),
  flag('trash', '$2 skins with Jack, Jim and Tim, and a dollar a dot for the usual trash', [['trash|dot|junk', 'side_bet']]),

  // ── game_builder (house rules the AI Game Builder makes) ───────────────────
  flag('press-one-down', '$5 nassau with Jack, and you can press any time you fall one down', [['press|one down', 'game_builder']]),
  flag('rabbit-described', 'skins with Jack and Tim, and whoever wins a hole outright holds the bunny until someone else wins one, holder at 9 and 18 gets $5', [['bunny|rabbit|hold', 'game_builder']]),
  flag('bbb-described', 'Jack, Jim and Tim: a point for first on the green, a point for closest once everyone is on, a point for first in the hole, a buck a point', [['point|first|green|closest', ['game_builder', 'in_hole']]]),
  flag('double-any-shot', '$5 a hole with Jack, and either of us can double the bet before any shot and the other accepts or concedes', [['double|accept|concede|hammer', ['game_builder', 'in_hole']]]),
  flag('birdie-press', '$10 nassau with Jim, a birdie automatically starts a new bet', [['birdie|new bet|press', 'game_builder']]),

  // ── in_hole (needs something the card doesn't record) ──────────────────────
  flag('fewest-strokes-greens', 'skins with Jack, and $5 to whoever has the fewest strokes on the greens', [['green|putt', 'in_hole']]),
  flag('fairways', 'skins with Jack, and a buck for every fairway you hit', [['fairway', 'in_hole']]),
  flag('gir', '$5 nassau with Tim and a point for every green you hit in regulation, a buck a point', [['green|regulation|gir', 'in_hole']]),
  flag('bet-after-drive', "skins with Jim and Jack, and on each hole whoever's away sets the bet after seeing the drives", [['bet|drive|away|set', ['in_hole', 'game_builder']]]),
  flag('longest-putt', '$5 skins with Jack plus a dollar for the longest putt holed on each hole', [['putt', ['in_hole', 'side_bet']]]),
  flag('use-string', 'match with Jack for $20, and we each get six feet of string to move our ball', [['string|feet', 'in_hole']]),

  // ── format (shot-sharing) ──────────────────────────────────────────────────
  flag('scramble-described', 'Jack and me vs Jim and Tim, everyone hits from the best drive every shot, $20 a team', [['best drive|every shot|scramble|best shot', 'format']]),
  flag('shamble-described', 'me and Jack vs Jim and Tim, we pick the best drive then play our own balls in, $10 a man', [['best drive|own ball|shamble', 'format']]),
  flag('alternate', 'Jack and I take turns hitting the same ball against Jim and Tim, $20', [['turns|same ball|alternate', 'format']]),
  flag('captains', "two-man captain's choice, me and Jack against Jim and Tim, ten bucks", [['captain|scramble', 'format']]),

  // ── limit (not possible in the app yet) ────────────────────────────────────
  flag('big-group', 'skins for the whole Saturday crew, about twelve of us, $5 each', [['twelve|12|crew|group|players', 'limit']]),
  flag('fourteen-holes', "we're only getting 14 holes in, $2 skins with Jack", [['14|fourteen|holes', 'limit']]),
  flag('shot-a-hole', 'Jack gets a shot a hole from me, $10 match', [['shot|stroke', 'limit']]),
  flag('forward-tees', "Jim's playing the forward tees, $5 nassau with Jim", [['forward|tee', 'limit']]),
  flag('start-ten', 'teeing off on 10 but playing all 18, skins with Jack for $2', [['10|ten|start|tee', 'limit']]),
  flag('per-player-stakes', 'skins, Jack plays for $5 and Tim for $2', [['\\$5|\\$2|amount|stake|jack|tim', ['limit', 'conflict']]]),
  flag('pot-split', 'everyone throws $20 in and the skins split the pot, with Jack, Jim and Tim', [['pot|\\$20|split|skins', 'limit']]),
  flag('last-man', "Jack, Jim, Tim: worst score on each hole is out, last man standing takes $20", [['last man|out|worst|elimination|shootout', 'limit']]),

  // ── not_money ──────────────────────────────────────────────────────────────
  flag('wash-car', "skins with Jack, and the losers wash the winner's car", [['wash|car', 'not_money']]),
  flag('restaurant', 'nassau with Jim, winner picks the restaurant', [['restaurant|pick', 'not_money']]),
  flag('steak', 'match play with Tim for a steak dinner', [['steak|dinner', 'not_money']]),
  flag('sleeve', 'match with Jack, loser owes a sleeve of balls', [['sleeve|ball', 'not_money']]),
  flag('honor', 'nassau with Jack, just for the honor', [['honou?r', 'not_money']]),

  // ── house_rule (agreed on the tee, nothing to set up) ──────────────────────
  flag('do-over', '$5 skins with Jack, and one free do-over per nine', [['do-over|do over|mulligan', 'house_rule']]),
  flag('putter-length', "$2 skins with Tim, anything inside a putter length is good", [['putter|good|gimme', 'house_rule']]),
  flag('improve-lie', 'nassau with Jack, $5, and we can improve our lie in the fairway', [['lie|improve|winter|preferred', 'house_rule']]),
  flag('no-worse-triple', 'skins with Jack and Jim, nobody takes worse than a triple', [['triple|worse|max', 'house_rule']]),
  flag('free-first', 'everyone gets a free first tee shot, $5 skins with Jack', [['first|tee shot|breakfast|mulligan', 'house_rule']]),

  // ── conflict (two things that can't both be true) ──────────────────────────
  flag('handicaps-both', 'full handicaps but play it straight up with no strokes, skins with Jack', [['handicap|stroke|straight|net|gross', 'conflict']]),
  flag('teams-overlap', 'me and Tim vs Tim and Jack, $10 best ball', [['tim|team|vs', 'conflict']]),
  flag('carry-both', '$5 skins with Jack, carryovers on but every hole stands alone', [['carr|stands alone', 'conflict']]),
  flag('holes-both', 'full 18 but front nine only, $5 skins with Jack', [['18|nine|front|holes', 'conflict']]),
  flag('handicap-twice', "Jack's an 8, and Jack plays off 14, $2 skins", [['8|14|handicap|jack', 'conflict']]),

  // ── unclear (too vague, or a rule that doesn't work as golf) ───────────────
  flag('saturday-thing', 'the normal Saturday thing with Jack and Tim', [['normal|saturday|usual', 'unclear']]),
  flag('ten-dollar-game', '$10 game with Jack', [['\\$10|game', 'unclear']]),
  flag('loser-skins', 'reverse skins where the worst score wins the hole, a buck, with Jack', [['reverse|worst', 'unclear']]),
  flag('handicap-70', "Jack's a 70 handicap, $5 skins with him", [['70|handicap', 'unclear']]),
  flag('whatever-team', "some kind of team thing with Jack, Jim and Tim, whatever's fun", [['team|whatever|some', 'unclear']]),

  // ── Ordinary rounds: nothing should be flagged ─────────────────────────────
  clean('net-skins', 'net skins with full handicaps, $5, with Jack'),
  clean('correction-amount', '$5 skins, no wait, ten, with Jack'),
  clean('correction-player', 'skins with Jack and Jim, sorry, Tim, a buck'),
  clean('two-stakes', '$20 nassau and $5 skins with Jack'),
  clean('gross-net-medal', 'low net takes $10 and low gross takes $5, with Jack and Tim'),
  clean('handicaps-said', "I'm a 14, Jack's a 6, $5 match"),
  clean('wolf', 'Wolf with Jack, Jim and Tim, a buck a point'),
  clean('back-nine', 'back nine only, $2 skins with Jack'),
  clean('big-stake', '$1,000 nassau with Jack'),
  clean('vegas', 'Vegas, Jack and me vs Jim and Tim, a dime a point'),
  clean('stableford', 'Stableford with Jim, a buck a point'),
  clean('gross-match', 'match play with Jack, gross, no handicaps, $20'),
  clean('described-custom', 'Pelican: low score on each hole wins a point, a buck a point, with Jack and Tim'),
  clean('nines', 'nines with Jack and Tim, a dollar a point'),
  clean('team-low-total', 'me and Jack vs Jim and Tim, add both scores, low total wins the hole, $5 a hole'),
];
