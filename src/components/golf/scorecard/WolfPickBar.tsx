import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { AlertCircle, Crown } from 'lucide-react';
import type { Player, Round, Score, WolfPick } from '@/types/golf';
import {
  getWolfHoleContext,
  isWolfCatchUpHole,
  wolfPickNeededHoles,
} from '@/lib/games/wolf';
import { hapticMedium, hapticWarning } from '@/lib/haptics';
import { cn } from '@/lib/utils';

interface WolfPickBarProps {
  round: Round;
  players: Player[];
  scores: Score[];
  currentHole: number;
  /** Only scorekeepers record or change the pick. */
  canEdit: boolean;
  onSavePick: (gameId: string, pick: WolfPick) => Promise<{ success: boolean }>;
  onGoToHole?: (hole: number) => void;
}

const first = (name: string) => name.split(' ')[0] || name;
const money = (n: number) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;

/**
 * The wolf's pick for the current hole, on the scorecard. Shows who the wolf is (the
 * rotation, or last place on 17-18) and lets the scorekeeper record a partner, lone
 * wolf, or blind lone wolf (blind only before anyone has a score on the hole).
 * A scored hole with no pick is flagged: it doesn't count until the pick is in.
 * Renders nothing when the round has no Wolf game.
 */
export function WolfPickBar({ round, players, scores, currentHole, canEdit, onSavePick, onGoToHole }: WolfPickBarProps) {
  const game = round.games?.find(g => g.type === 'wolf');
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => { setEditing(false); }, [currentHole]);

  const seated = useMemo(() => [...players].sort((a, b) => a.orderIndex - b.orderIndex), [players]);
  const playable = !!game && (seated.length === 3 || seated.length === 4);

  const context = useMemo(() => {
    if (!game || !playable) return null;
    return getWolfHoleContext(seated, currentHole, game.wolfResults ?? [], game.stakes, game.carryover ?? false, {
      picks: game.wolfPicks ?? [],
      totalHoles: round.holes,
    });
  }, [game, playable, seated, currentHole, round.holes]);

  const pickNeeded = useMemo(
    () => (game && playable ? wolfPickNeededHoles(game, seated, scores, round.holeInfo ?? []) : []),
    [game, playable, seated, scores, round.holeInfo],
  );

  if (!game || !context) return null;

  const wolf = seated.find(p => p.id === context.wolfId);
  if (!wolf) return null;
  const hunters = seated.filter(p => p.id !== wolf.id);
  const holeScores = scores.filter(s => s.holeNumber === currentHole && seated.some(p => p.id === s.playerId));
  const anyScore = holeScores.length > 0;
  const thisHoleNeedsPick = pickNeeded.includes(currentHole);
  const otherNeeded = pickNeeded.filter(h => h !== currentHole);
  const catchUp = isWolfCatchUpHole(currentHole, round.holes);
  const decided = context.decisionMade;
  const showOptions = canEdit && (!decided || editing);
  const blindMult = game.blindWolfMultiplier ?? 2;
  const blindAllowed = !anyScore || (decided && context.isBlindWolf);
  const stake = game.stakes || 0;

  const save = async (partnerId: string | null, isBlindWolf: boolean) => {
    if (saving) return;
    if (isBlindWolf) hapticWarning(); else hapticMedium();
    setSaving(true);
    const res = await onSavePick(game.id, { holeNumber: currentHole, wolfId: wolf.id, partnerId, isBlindWolf });
    setSaving(false);
    if (res.success) setEditing(false);
  };

  const pickLabel = context.isBlindWolf
    ? `${first(wolf.name)} blind lone wolf`
    : context.isLoneWolf
      ? `${first(wolf.name)} lone wolf`
      : `${first(wolf.name)} + ${context.partnerName ?? ''}`;

  const isSelected = (partnerId: string | null, blind: boolean) =>
    decided && context.partnerId === partnerId && context.isBlindWolf === blind;

  return (
    <section
      aria-label={`Wolf, hole ${currentHole}`}
      data-testid="wolf-pick-bar"
      className="bg-card rounded-[20px] border border-border p-3.5 mb-2"
    >
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-[14px] bg-[#BEF264] flex items-center justify-center shrink-0">
          <Crown className="w-5 h-5 text-[#14532D]" aria-hidden />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[12px] font-semibold text-muted-foreground">
            Wolf · hole {currentHole}{context.carryovers > 0 ? ` · ${context.carryovers} carried` : ''}
          </p>
          <p className="text-[18px] font-extrabold text-foreground tracking-[-0.01em] truncate" data-testid="wolf-name">
            {first(wolf.name)} is the wolf
          </p>
        </div>
        {decided && canEdit && !editing && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="h-11 px-4 rounded-[14px] bg-muted text-[14px] font-semibold text-foreground shrink-0"
          >
            Change
          </button>
        )}
      </div>

      {catchUp && (
        <p className="mt-2 text-[13px] text-muted-foreground">
          Last place on points is the wolf on 17 and 18.
        </p>
      )}

      {decided && !editing && (
        <div
          data-testid="wolf-pick"
          className="mt-3 h-12 px-4 rounded-full bg-primary text-white text-[16px] font-bold flex items-center"
        >
          {pickLabel}
        </div>
      )}

      {thisHoleNeedsPick && (
        <div role="alert" className="mt-3 flex items-start gap-2 rounded-[14px] bg-[#FDECEA] px-3 py-2.5">
          <AlertCircle className="w-5 h-5 text-[#B42318] shrink-0 mt-0.5" aria-hidden />
          <p className="text-[14px] font-semibold text-[#B42318]">
            Pick needed. This hole doesn't count until the wolf's pick is in.
          </p>
        </div>
      )}

      {!decided && !canEdit && (
        <p className="mt-3 text-[14px] text-muted-foreground">Waiting for the scorekeeper to record the pick.</p>
      )}

      {showOptions && (
        <div className="mt-3 space-y-2">
          <p className="text-[13px] font-semibold text-muted-foreground">
            Partner{stake ? ` · ${money(stake * 2)} a man` : ''}
          </p>
          <div className={cn('grid gap-2', hunters.length === 3 ? 'grid-cols-3' : 'grid-cols-2')}>
            {hunters.map(h => (
              <motion.button
                key={h.id}
                type="button"
                whileTap={{ scale: 0.96 }}
                disabled={saving}
                onClick={() => save(h.id, false)}
                aria-pressed={isSelected(h.id, false)}
                className={cn(
                  'min-h-[52px] px-2 rounded-[14px] text-[16px] font-bold truncate transition-colors disabled:opacity-60',
                  isSelected(h.id, false) ? 'bg-primary text-white' : 'bg-muted text-foreground',
                )}
              >
                {first(h.name)}
              </motion.button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              disabled={saving}
              onClick={() => save(null, false)}
              aria-pressed={isSelected(null, false)}
              className={cn(
                'min-h-[56px] px-2 rounded-[14px] flex flex-col items-center justify-center border-2 transition-colors disabled:opacity-60',
                isSelected(null, false) ? 'bg-primary border-primary text-white' : 'bg-card border-foreground text-foreground',
              )}
            >
              <span className="text-[16px] font-bold">Lone wolf</span>
              {stake > 0 && <span className="text-[12px] font-semibold opacity-80">{money(stake * 4)} from each</span>}
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: blindAllowed ? 0.96 : 1 }}
              disabled={saving || !blindAllowed}
              onClick={() => save(null, true)}
              aria-pressed={isSelected(null, true)}
              className={cn(
                'min-h-[56px] px-2 rounded-[14px] flex flex-col items-center justify-center border-2 transition-colors disabled:cursor-not-allowed',
                isSelected(null, true) ? 'bg-primary border-primary text-white' : 'bg-card border-foreground text-foreground',
                !blindAllowed && 'border-border text-muted-foreground',
              )}
            >
              <span className="text-[16px] font-bold">Blind wolf</span>
              <span className="text-[12px] font-semibold opacity-80">
                {blindAllowed
                  ? (stake > 0 ? `${money(stake * 4 * blindMult)} from each` : 'Before tee shots')
                  : 'Only before tee shots'}
              </span>
            </motion.button>
          </div>
          {editing && (
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="w-full h-11 rounded-[14px] text-[14px] font-semibold text-muted-foreground"
            >
              Keep {pickLabel}
            </button>
          )}
        </div>
      )}

      {otherNeeded.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {otherNeeded.slice(0, 3).map(h => (
            <button
              key={h}
              type="button"
              onClick={() => onGoToHole?.(h)}
              className="h-11 px-4 rounded-full bg-[#FDECEA] text-[14px] font-semibold text-[#B42318]"
            >
              Hole {h} needs a pick
            </button>
          ))}
          {otherNeeded.length > 3 && (
            <span className="h-11 px-2 flex items-center text-[14px] font-semibold text-[#B42318]">
              +{otherNeeded.length - 3} more
            </span>
          )}
        </div>
      )}
    </section>
  );
}
