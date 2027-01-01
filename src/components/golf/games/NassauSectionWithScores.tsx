import { motion } from 'framer-motion';
import { AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Round, Player, Score, PlayerWithScores } from '@/types/golf';
import { NassauResult } from '@/lib/games/nassau';
import type { NassauPair } from '@/lib/games/pairs';
import type { StrokesPerHoleMap } from '@/lib/games/skins';
import { nassauLines } from '@/lib/games/nassauLines';
import { cn } from '@/lib/utils';
import { LiveDot, NetBadge, HoleDot, SPRING } from './shared';

export function NassauSectionWithScores({
  nassauGame,
  nassauResult,
  players,
  round,
  scores,
  strokes,
  pair,
  press,
  onPressClick,
}: {
  nassauGame: NonNullable<Round['games']>[number];
  nassauResult: NassauResult;
  players: PlayerWithScores[];
  round: Round;
  scores: Score[];
  /** Strokes the Nassau is played with; undefined = gross. */
  strokes?: StrokesPerHoleMap;
  /** The pair's bets, with its presses (rounds from 3.10 on). */
  pair?: NassauPair;
  /** Who can press now, and the hole it would start on. */
  press: { playerId: string; down: number; startHole: number } | null;
  onPressClick: (player: Player) => void;
}) {
  const [p1, p2] = players;

  // Build per-hole W/L/H for player 1 perspective
  const holeDots: ('W' | 'L' | 'H' | null)[] = Array.from({ length: round.holes }, (_, i) => {
    const h = i + 1;
    const s1 = scores.find(s => s.playerId === p1?.id && s.holeNumber === h);
    const s2 = scores.find(s => s.playerId === p2?.id && s.holeNumber === h);
    if (!s1 || !s2) return null;
    const n1 = s1.strokes - (strokes?.get(p1.id)?.get(h) ?? 0);
    const n2 = s2.strokes - (strokes?.get(p2.id)?.get(h) ?? 0);
    if (n1 < n2) return 'W';
    if (n1 > n2) return 'L';
    return 'H';
  });

  const hasAnyDots = holeDots.some(d => d !== null);

  const pressLines = pair ? nassauLines({ ...pair, bets: pair.bets.filter(b => b.pressedBy) }, players) : [];
  const presser = press && players.find(p => p.id === press.playerId);

  const segments = [
    { label: 'Front 9', segment: nassauResult.front9, show: true },
    { label: 'Overall', segment: nassauResult.overall, show: true },
    { label: 'Back 9', segment: nassauResult.back9, show: round.holes === 18 },
  ].filter(s => s.show);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 mb-0">
        <LiveDot />
        <span className="text-[15px] font-semibold text-[#0F1F17]">
          Nassau ${nassauGame.stakes}
        </span>
        {nassauGame.useNet && <NetBadge />}
      </div>

      {/* Three status cards */}
      <div className="grid grid-cols-3 gap-2">
        {segments.map(({ label, segment }) => {
          const isAllSquare = segment.margin === 0 || segment.winnerId === null;
          const leaderName = segment.winnerId
            ? players.find(p => p.id === segment.winnerId)?.name?.split(' ')[0] ?? ''
            : '';

          return (
            <motion.div
              key={label}
              layout
              transition={SPRING}
              className={cn(
                'rounded-[14px] p-2.5 text-center border',
                isAllSquare
                  ? 'bg-white border-[#E7E9E3]'
                  : 'bg-[#DCFCE7] border-[#14532D]/30',
              )}
            >
              <p className="text-[12px] font-bold text-[#5A6B61] mb-0.5">
                {label}
              </p>
              <p className="text-[12px] font-bold text-[#0F1F17] leading-tight truncate">
                {isAllSquare ? 'AS' : leaderName}
              </p>
              {!isAllSquare && (
                <p className="text-[11px] font-semibold text-[#14532D]">+{segment.margin}</p>
              )}
              {isAllSquare && (
                <p className="text-[12px] text-[#5A6B61]">All square</p>
              )}
              <p className="text-[11px] text-[#5A6B61] mt-0.5">
                {segment.holesPlayed > 0 ? `Thru ${segment.holesPlayed}` : '—'}
              </p>
            </motion.div>
          );
        })}
      </div>

      {/* Hole-by-hole dots */}
      {hasAnyDots && p1 && p2 && (
        <div className="space-y-1">
          <p className="text-[12px] font-semibold text-[#5A6B61]">
            {p1.name.split(' ')[0]} hole-by-hole
          </p>
          <div className="flex flex-wrap gap-1">
            {holeDots.map((dot, i) => (
              <div key={i} className="flex flex-col items-center gap-0.5">
                <HoleDot result={dot} />
                <span className="text-[10px] text-[#B4BDB7]">{i + 1}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Presses */}
      {pressLines.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {pressLines.map(line => (
            <span key={line.label} className="text-[12px] font-semibold px-2 py-0.5 bg-[#ECFCCB] text-[#14532D] rounded-full border border-[#BEF264]">
              {line.label} · {line.text}
            </span>
          ))}
        </div>
      )}
      {!pair && (round.presses?.length || 0) > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {round.presses?.map((press, i) => (
            <span
              key={press.id}
              className="text-[12px] font-semibold px-2 py-0.5 bg-[#ECFCCB] text-[#14532D] rounded-full border border-[#BEF264]"
            >
              Press #{i + 1} · h{press.startHole} · ${press.stakes}
            </span>
          ))}
        </div>
      )}

      {/* Press CTA */}
      {press && presser && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={SPRING}
          className="flex items-center justify-between px-3 py-2 bg-[#ECFCCB] rounded-[14px] border border-[#BEF264]"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-3.5 h-3.5 text-[#14532D] shrink-0" />
            <span className="text-xs text-[#14532D] font-medium">
              {presser.name.split(' ')[0]} is {press.down} down
            </span>
          </div>
          <Button
            className="min-h-11 text-[13px] font-bold px-4"
            onClick={() => onPressClick(presser)}
          >
            Press from hole {press.startHole}
          </Button>
        </motion.div>
      )}
    </div>
  );
}
