/**
 * Side bets + presses + pushes for the scorecard. Keeps optimistic side bets and
 * presses on top of the loaded round, runs the auto-press check on the creator's
 * phone only (like web), and fires the score / finish notifications.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RoundData, UseRound } from '../../data/contracts';
import { useAuth } from '../../data';
import { buildPlayersWithScores } from '../../engine';
import { buildConfig } from '../results/engineBits';
import type { Press } from '@/types/golf';
import type { PropBet } from './sideBets';
import { findBirdiePresses, findNassauAutoPress, samePress } from './presses';
import { friendsToNotify, matchHeadline, pressPush, scorePushes } from './notifications';
import { acceptedFriendships, insertPress, insertPropBet, profileName, sendPush, setPropBetWinner } from './roundWrites';

export function useScorecardExtras(data: RoundData, setScore: UseRound['setScore'], saveGames: UseRound['saveGames'], hole: number) {
  const { userId } = useAuth();
  const [bets, setBets] = useState<PropBet[]>([]);
  const [presses, setPresses] = useState<Press[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [userName, setUserName] = useState<string | null>(null);
  useEffect(() => { if (userId) profileName(userId).then(setUserName); }, [userId]);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  const merged = useMemo<RoundData>(() => {
    // Server rows (refetched on realtime) win once they match the optimistic copy.
    const pendingBets = bets.filter(b => !data.propBets.some(x => x.id === b.id && x.winnerId === b.winnerId));
    const propBets = [...data.propBets.filter(b => !pendingBets.some(x => x.id === b.id)), ...pendingBets];
    const allPresses = [...data.presses, ...presses.filter(p => !data.presses.some(x => samePress(x, p)))];
    return { ...data, propBets, presses: allPresses, round: { ...data.round, presses: allPresses } };
  }, [data, bets, presses]);

  const pws = useMemo(() => buildPlayersWithScores(merged.round, merged.players, merged.scores), [merged]);
  const roundId = data.round.id;
  const isCreator = !!userId && (data.round as { createdBy?: string | null }).createdBy === userId;

  const addPress = useCallback((p: Press) => {
    setPresses(prev => (prev.some(x => samePress(x, p)) ? prev : [...prev, p]));
    insertPress(roundId, p);
  }, [roundId]);

  // Nassau auto-press: the creator's phone only, or every phone adds it.
  const autoKey = useRef('');
  useEffect(() => {
    if (!isCreator || !data.canScore) return;
    const r = findNassauAutoPress(merged.round, merged.scores, pws, merged.presses);
    if (!r) return;
    const key = `${r.press.startHole}:${r.press.initiatedBy}`;
    if (autoKey.current === key) return;
    autoKey.current = key;
    addPress(r.press);
    setNotice(`Auto-press! ${r.pressingName} is 2 down · $${r.stakes} from hole ${r.press.startHole}`);
    const push = pressPush(roundId, pws, r.pressingName, r.stakes, r.press.startHole);
    if (push) sendPush(push, roundId);
  }, [merged, pws, isCreator, data.canScore, addPress, roundId]);

  // House-game birdie press, from the hole on screen.
  const trigger = useMemo(() => {
    const h = data.round.games?.find(g => g.type === 'house');
    if (!h?.activePrimitives?.length) return null;
    try {
      return (buildConfig(h.activePrimitives) as { pressRules?: { trigger?: string } } | null)?.pressRules?.trigger ?? null;
    } catch { return null; }
  }, [data.round.games]);
  useEffect(() => {
    if (!isCreator || !trigger) return;
    const par = data.round.holeInfo.find(h => h.number === hole)?.par ?? 4;
    for (const p of findBirdiePresses(merged.round, trigger, hole, par, pws, merged.presses)) {
      addPress(p);
      const name = (pws.find(x => x.id === p.initiatedBy)?.name || 'Player').split(' ')[0];
      setNotice(`Birdie press! ${name} nets a birdie · $${p.stakes} from hole ${p.startHole}`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [merged.scores, hole, trigger, isCreator]);

  const scoreWithPush = useCallback((playerId: string, h: number, strokes: number | null) => {
    setScore(playerId, h, strokes);
    if (strokes == null || !userId) return;
    const par = data.round.holeInfo.find(x => x.number === h)?.par ?? 4;
    for (const p of scorePushes({ roundId, userId, userName, players: pws, hole: h, par, playerId, score: strokes })) sendPush(p, roundId);
  }, [setScore, userId, userName, pws, roundId, data.round.holeInfo]);

  const addBet = useCallback(async (b: PropBet) => {
    setBets(prev => [...prev, b]);
    const r = await insertPropBet(b);
    if (!r.ok) setBets(prev => prev.filter(x => x.id !== b.id));
    return r;
  }, []);

  const updateBet = useCallback(async (b: PropBet) => {
    const before = merged.propBets.find(x => x.id === b.id);
    setBets(prev => [...prev.filter(x => x.id !== b.id), b]);
    const r = await setPropBetWinner(b);
    if (!r.ok) setBets(prev => (before ? [...prev.filter(x => x.id !== b.id), before] : prev.filter(x => x.id !== b.id)));
    return r;
  }, [merged.propBets]);

  /** After a successful finish: match headline onto the games + push friends not in the round. */
  const afterFinish = useCallback(async () => {
    if (!userId || roundId.startsWith('demo')) return;
    const h = matchHeadline(data.round, pws, merged.scores);
    if (!h) return;
    saveGames(h.games).catch(() => {});
    const ids = friendsToNotify(userId, await acceptedFriendships(userId), pws);
    if (ids.length) {
      sendPush({ profileIds: ids, title: 'Match over ⛳', body: `${h.headline} at ${data.round.courseName}`,
        data: { roundId, route: `/round/${roundId}/complete` }, type: 'roundCompleted' }, roundId);
    }
  }, [userId, roundId, data.round, pws, merged.scores, saveGames]);

  return { data: merged, playersWithScores: pws, addBet, updateBet, setScore: scoreWithPush, afterFinish, notice, isCreator, userId };
}
