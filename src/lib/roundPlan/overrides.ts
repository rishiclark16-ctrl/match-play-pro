import type { DraftOverrides } from './types';

/** Review-screen choices accumulate: lists are unioned, maps merged, a new course resets the tee. */
export function mergeOverrides(prev: DraftOverrides, o: DraftOverrides): DraftOverrides {
  const union = <T,>(a?: T[], b?: T[]) => [...new Set([...(a ?? []), ...(b ?? [])])];
  return {
    ...prev,
    ...o,
    friendFor: { ...prev.friendFor, ...o.friendFor },
    dropGames: union(prev.dropGames, o.dropGames),
    dropKeys: union(prev.dropKeys, o.dropKeys),
    acknowledged: union(prev.acknowledged, o.acknowledged),
    swapGames: { ...prev.swapGames, ...o.swapGames },
    stakeFor: { ...prev.stakeFor, ...o.stakeFor },
    handicapFor: { ...prev.handicapFor, ...o.handicapFor },
    teamsFor: { ...prev.teamsFor, ...o.teamsFor },
    ...(o.course ? { teeName: o.teeName } : {}),
  };
}
