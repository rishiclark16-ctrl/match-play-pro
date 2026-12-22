import { useEffect } from 'react';
import { supabase } from '../supabase';
import { broadcastWatchParty } from './roundPush';

const asked = new Set<string>();

/** Once a round has a score on a scorekeeper's or player's phone, tell the watch party (web: Scorecard.tsx). */
export function useWatchPartyBroadcast(ready: boolean, roundId: string, courseName: string | undefined, players: { name: string }[] | undefined) {
  useEffect(() => {
    if (!ready || !courseName || !players?.length || asked.has(roundId)) return;
    asked.add(roundId);
    broadcastWatchParty(supabase, roundId, courseName, players.map(p => p.name.split(' ')[0]));
  }, [ready, roundId, courseName, players]);
}
