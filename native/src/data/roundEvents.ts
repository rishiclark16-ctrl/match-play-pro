/** Tells round lists that stay mounted (Home) that rounds changed, e.g. one was deleted. */
const listeners = new Set<() => void>();

export function onRoundsChanged(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function roundsChanged(): void {
  listeners.forEach(fn => fn());
}
