/**
 * The tours. Port of web AppTutorial, ScorecardTutorial and AIBuilderTutorial; the scorecard copy
 * is trimmed to what the native scorecard does (no keypad, no spoken hole commands).
 */
export interface TourStep { emoji: string; title: string; body: string; examples?: string[]; note?: string }

export const APP_STEPS: TourStep[] = [
  { emoji: '👋', title: 'Welcome to MATCH', body: "The scoring app for golfers who play for something. Here's a quick tour — takes 30 seconds." },
  { emoji: '⛳', title: 'Say it and play', body: 'Tap the mic and say your round: "Me, Jack and Sam at Pebble, $5 skins." MATCH sets up the course, players and games.' },
  { emoji: '🎙️', title: 'Voice scoring', body: 'On any hole, tap the mic and say the score — "birdie" or "5". Hands-free scoring, every hole.' },
  { emoji: '💰', title: 'Every game, automatic', body: 'Nassau, Skins, Wolf, Vegas, Match Play and more, all tracked at once. Presses happen on their own.' },
  { emoji: '🤝', title: 'Settle up instantly', body: 'Walk off 18 and MATCH shows exactly who owes who. One tap to settle. No math, no arguments.' },
  { emoji: '👥', title: 'Save your crew', body: 'Make a Golf Group for your regular game. Save your house rules once and use them every round.' },
];

export function scorecardSteps(playerNames: string[]): TourStep[] {
  const first = (i: number, fallback: string) => (playerNames[i] || '').split(' ')[0] || fallback;
  const p1 = first(0, 'Mike');
  const p2 = first(1, 'Tim');
  return [
    { emoji: '🎙️', title: 'Voice Scoring', body: 'Tap the mic and say player names with their scores', examples: [`"${p1} 5, ${p2} 4"`, `"birdie for ${p1}"`] },
    { emoji: '±', title: 'Quick Scores', body: 'Use the + and - buttons to adjust scores quickly. Hold a score to clear it.', note: 'Dots by a name show handicap strokes for this hole' },
    { emoji: '↔️', title: 'Navigate Holes', body: 'Swipe left or right, or tap the arrows to change holes' },
    { emoji: '🏆', title: 'Live Standings', body: "Live money sits at the bottom and Leaderboard shows the standings. See who's winning and by how much" },
    { emoji: '🎉', title: "You're All Set!", body: 'When all holes are scored, tap Finish to see results and settlements' },
  ];
}

export const AI_BUILDER_STEPS: TourStep[] = [
  { emoji: '⌨️', title: 'Describe your game', body: 'Type (or say) exactly how you play — bets, rules, handicap adjustments, anything. No forms. No dropdowns.',
    examples: ['"Nassau $5, auto press when 2 down, birdies pay everyone a unit"'] },
  { emoji: '✨', title: 'AI reads the rules', body: 'The AI breaks your description into individual scoring rules — Nassau, skins, presses, birdies — and lets you toggle each one.',
    examples: ['Nassau $5', 'Auto Press (2-down)', 'Birdie pays unit', 'Net scoring'] },
  { emoji: '📌', title: 'Save it, use anytime', body: 'Your saved format appears in the Games step every time you start a new round. One tap to load your whole game.' },
];
