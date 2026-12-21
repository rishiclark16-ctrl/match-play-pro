/** Text a host sends to the other groups' hosts. */
export function tournamentInviteText(name: string, code: string): string {
  return [
    `You're in "${name}" on MATCH Golf.`,
    `Set up your group's round, then tap Tournament on the home screen, "I have a code", and enter ${code}.`,
    'Get the app: https://apps.apple.com/app/id6758272932',
  ].join('\n');
}

/** "+3", "E", "-2"; Stableford shows points. */
export function formatToPar(n: number): string {
  return n === 0 ? 'E' : n > 0 ? `+${n}` : `${n}`;
}
