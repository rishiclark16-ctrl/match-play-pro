import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { AlertCircle, ChevronRight, Crown, Flag, Info, Loader2, Pencil, UserRound, WifiOff } from 'lucide-react';
import { RuleOptionsCard } from '@/components/golf/RuleOptionsCard';
import { formatHandicap } from '@/lib/handicapUtils';
import { cn } from '@/lib/utils';
import { fdPrimaryCta, fdCard } from '@/components/golf/setupStyles';
import { CtaFooter, SectionLabel } from '@/components/golf/setupUi';
import { PaywallModal } from '@/components/subscription/PaywallModal';
import { canTeeOff, type DraftOverrides, type RoundDraft } from '@/lib/roundPlan/buildDraft';
import { GAME_LABEL, STAKE_UNIT, TEAM_SCORING_LABEL, stakeLabel } from '@/lib/roundPlan/games';
import { capture } from '@/lib/posthog';
import { describeSpec } from '@/lib/games/custom/describe';
import type { FriendLike } from '@/lib/roundPlan/names';
import type { DraftFix, DraftNote, PlanGameType, UnsupportedReason } from '@/lib/roundPlan/types';
import type { GameConfig } from '@/types/golf';
import { CourseSheet, FriendSheet, HandicapSheet, StakeSheet, TeamSheet, TeeSheet } from './PlaySheets';

/** A row of one-tap fixes; the first is the suggested one. */
export function FixChips({ fixes, onFix, tone = 'loss' }: { fixes: DraftFix[]; onFix: (f: DraftFix) => void; tone?: 'loss' | 'neutral' }) {
  if (!fixes.length) return null;
  return (
    <div className="mt-2.5 flex flex-wrap gap-2 pl-[26px]">
      {fixes.map((f, i) => (
        <button
          key={f.label}
          onClick={() => onFix(f)}
          data-testid="fix-chip"
          className={cn(
            'min-h-[44px] rounded-full px-4 text-[14px] font-bold',
            i === 0 && tone === 'loss' ? 'bg-foreground text-background' : 'border-2 border-border bg-card text-foreground',
          )}
        >
          {f.label}
        </button>
      ))}
    </div>
  );
}

const NOTE_HEADING: Record<UnsupportedReason, string> = {
  not_golf: 'Not golf',
  unknown_game: 'New to MATCH',
  side_bet: 'Add during the round',
  game_builder: 'Build it once',
  in_hole: 'Can’t score it yet',
  format: 'Can’t score it yet',
  limit: 'Not yet',
  not_money: 'No money',
  house_rule: 'Agreed on the tee',
  conflict: 'Check',
  unclear: 'Check',
};

/** Things said that weren't set up, each with why and what to do instead. Never blocks. */
export function NotSetUp({ notes, onFix }: { notes: DraftNote[]; onFix: (f: DraftFix, code: string) => void }) {
  if (!notes.length) return null;
  return (
    <section aria-label="Not set up">
      <SectionLabel>Not set up</SectionLabel>
      <ul className={cn(fdCard, 'divide-y divide-border overflow-hidden')} data-testid="not-set-up">
        {notes.map(n => (
          <li key={`${n.why}:${n.said}`} className="px-4 py-3">
            <p className="text-[12px] font-semibold text-muted-foreground pl-[26px]">{NOTE_HEADING[n.why]}</p>
            <p className="flex gap-2.5 text-[15px] leading-snug text-foreground">
              <Info className="mt-0.5 h-4 w-4 flex-shrink-0 text-primary" /> {n.message}
            </p>
            <FixChips fixes={n.fixes} onFix={f => onFix(f, n.why)} tone="neutral" />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The game a key names, for the amount sheet's title and unit. */
function gameForKey(key: string, games: GameConfig[], keys: Record<string, string>) {
  const game = games.find(g => keys[g.id] === key) ?? null;
  const type = (game?.type ?? (key.startsWith('custom:') ? 'custom' : key)) as PlanGameType;
  const name = game?.spec?.name ?? (key.startsWith('custom:') ? key.slice(7).replace(/^./, c => c.toUpperCase()) : GAME_LABEL[type] ?? key);
  const unit = game?.type === 'custom' && game.spec
    ? (game.spec.payout === 'per_segment' ? 'a bet' : game.spec.scoring === 'holes' ? 'a hole' : 'a point')
    : game?.type === 'sixes' && game.sixesPayout === 'per_hole' ? 'a hole up, a man'
      : STAKE_UNIT[type]?.unit ?? 'a point';
  return { game, name, unit };
}

type SheetState =
  | null | 'tee' | 'course'
  | { friend: string; current: string | null }
  | { stake: string }
  | { teams: string }
  | { handicap: string };

function gameDetail(g: GameConfig, names: Map<string, string>): string | null {
  const bits: string[] = [];
  if (g.carryover) bits.push('carryovers');
  if (g.autoPress) bits.push('auto presses');
  if (g.modifiedStableford) bits.push('modified');
  if (g.type === 'match' && g.matchPlayFormat === 'fourball') bits.push(TEAM_SCORING_LABEL[g.teamScoring ?? 'best']);
  const teams = g.matchPlayTeams ?? (g.type === 'bestball' && g.teams && g.teams.length === 2 ? g.teams : null);
  if (teams) bits.push(teams.map(t => t.playerIds.map(id => names.get(id) ?? '?').join(' & ')).join(' vs '));
  if (g.useNet === false) bits.push('gross');
  return bits.length ? bits.join(' · ') : null;
}

interface PlayReviewProps {
  draft: RoundDraft;
  friends: FriendLike[];
  creating: boolean;
  failure: string | null;
  onUpdate: (o: DraftOverrides) => void;
  onEdit: () => void;
  onTeeOff: () => void;
}

const hasStake = (g: GameConfig) => g.type === 'custom' || !!STAKE_UNIT[g.type as PlanGameType];

export function PlayReview({ draft, friends, creating, failure, onUpdate, onEdit, onTeeOff }: PlayReviewProps) {
  const navigate = useNavigate();
  const [sheet, setSheet] = useState<SheetState>(null);
  const [paywallFor, setPaywallFor] = useState<string | null>(null);

  const runFix = (f: DraftFix, code: string) => {
    capture('ai_round_fix', { code, fix: f.open ?? 'apply' });
    if (f.apply) onUpdate(f.apply);
    switch (f.open) {
      case 'edit': onEdit(); break;
      case 'course': setSheet('course'); break;
      case 'stake': if (f.target) setSheet({ stake: f.target }); break;
      case 'handicap': setSheet({ handicap: f.target ?? '' }); break;
      case 'teams': if (f.target) setSheet({ teams: f.target }); break;
      case 'paywall': setPaywallFor('More players'); break;
      case 'builder': navigate('/my-formats/new', { state: { prefillDescription: f.target ?? '' } }); break;
      case 'tournament': navigate('/tournament/new'); break;
    }
  };
  const stakeSheet = sheet && typeof sheet === 'object' && 'stake' in sheet ? gameForKey(sheet.stake, draft.games, draft.gameKeys) : null;
  const teamsSheet = sheet && typeof sheet === 'object' && 'teams' in sheet ? gameForKey(sheet.teams, draft.games, draft.gameKeys) : null;
  const handicapOf = sheet && typeof sheet === 'object' && 'handicap' in sheet ? draft.players.find(p => p.spoken.toLowerCase() === sheet.handicap) : undefined;
  const ready = canTeeOff(draft);
  const firstNames = new Map(draft.players.map(p => [p.key, p.name.split(' ')[0]]));
  const loc = draft.course?.candidate.location;

  return (
    <>
      <div className="flex-1 overflow-y-auto px-5 pb-48 space-y-[14px]">
        <button onClick={onEdit} className="w-full text-left rounded-[18px] bg-muted px-4 py-3 flex items-start gap-3">
          <span className="flex-1 text-[15px] leading-snug text-foreground">“{draft.text}”</span>
          <Pencil className="mt-0.5 h-4 w-4 flex-shrink-0 text-muted-foreground" aria-label="Edit what you said" />
        </button>
        {draft.source === 'local' && (
          <p className="flex items-center gap-2 text-[13px] text-muted-foreground">
            <WifiOff className="h-3.5 w-3.5" /> Set up offline from your words. Check the details
          </p>
        )}

        {/* What blocks the round comes first, where it's seen */}
        {draft.issues.length > 0 && (
          <section className="rounded-[20px] border border-loss/30 bg-loss/[0.05] p-4 space-y-4" aria-live="polite" data-testid="draft-issues">
            {draft.issues.map((i, n) => (
              <div key={i.key ?? n}>
                <p className="flex gap-2.5 text-[15px] font-semibold leading-snug text-loss">
                  <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" /> {i.message}
                </p>
                <FixChips fixes={i.fixes ?? []} onFix={f => runFix(f, i.code ?? 'other')} />
              </div>
            ))}
          </section>
        )}

        {/* Course */}
        {draft.course ? (
          <section className="rounded-[28px] bg-primary text-primary-foreground p-5">
            <button onClick={() => setSheet('course')} className="w-full text-left">
              <p className="text-[12px] font-semibold text-on-forest-muted">{[loc?.city, loc?.state].filter(Boolean).join(', ') || 'Course'}</p>
              <p className="mt-1 text-[26px] font-extrabold leading-tight tracking-[-0.03em]">{draft.course.name}</p>
            </button>
            <div className="mt-4 flex flex-wrap gap-2">
              {draft.tee && (
                <button onClick={() => setSheet('tee')} className="h-11 rounded-full bg-gold text-gold-foreground px-3.5 text-[14px] font-bold flex items-center gap-1.5">
                  <Flag className="h-3.5 w-3.5" /> {draft.tee.tee_name} tees <ChevronRight className="h-3.5 w-3.5" />
                </button>
              )}
              <span className="h-9 rounded-full bg-white/10 px-3.5 text-[14px] font-semibold flex items-center">{draft.holes} holes</span>
              {draft.slope && <span className="h-9 rounded-full bg-white/10 px-3.5 text-[14px] font-semibold flex items-center tabular-nums">{draft.slope} / {draft.rating}</span>}
            </div>
          </section>
        ) : (
          <button onClick={() => setSheet('course')} className={cn(fdCard, 'w-full p-5 text-left border-2 border-dashed border-loss/40')}>
            <p className="text-[18px] font-bold text-foreground">Pick the course</p>
            <p className="mt-1 text-[14px] text-muted-foreground">{draft.courseChoices.length ? `${draft.courseChoices.length} possible matches` : 'Search for it'}</p>
          </button>
        )}

        {/* Players */}
        <section>
          <SectionLabel>Players · {draft.players.length}</SectionLabel>
          <div className={cn(fdCard, 'divide-y divide-border overflow-hidden')}>
            {draft.players.map(p => (
              <div key={p.key} className="px-4 py-3">
                <div className="flex items-center gap-3">
                  <span className={cn('h-10 w-10 rounded-[12px] flex items-center justify-center text-[14px] font-bold',
                    p.kind === 'guest' ? 'bg-muted text-muted-foreground' : 'bg-primary text-primary-foreground')}>
                    {p.kind === 'guest' ? <UserRound className="h-4 w-4" /> : p.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()}
                  </span>
                  <button
                    disabled={p.kind === 'you'}
                    onClick={() => setSheet({ friend: p.spoken, current: p.profileId })}
                    className="flex-1 min-w-0 min-h-[44px] text-left flex flex-col justify-center"
                  >
                    <span className="block text-[16px] font-semibold text-foreground truncate">{p.name}{p.kind === 'you' && ' (you)'}</span>
                    <span className="block text-[13px] text-muted-foreground truncate">
                      {p.kind === 'guest' ? 'Guest' : p.kind === 'friend' ? 'Friend' : 'You'}
                      {p.saidAs && ` · you said “${p.saidAs}”`}
                    </span>
                  </button>
                  <button
                    onClick={() => setSheet({ handicap: p.spoken.toLowerCase() })}
                    aria-label={`${p.name}: ${p.handicap != null ? `handicap ${formatHandicap(p.handicap)}` : 'no handicap'}. Change it`}
                    className="min-h-[44px] min-w-[44px] text-right text-[15px] font-bold tabular-nums text-primary underline decoration-primary/30 underline-offset-4"
                  >
                    {p.handicap != null ? formatHandicap(p.handicap) : 'Add'}
                  </button>
                </div>
                {p.alternatives.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-2 pl-[52px]">
                    {p.alternatives.map(a => (
                      <button key={a.profileId} onClick={() => onUpdate({ friendFor: { [p.spoken.toLowerCase()]: a.profileId } })}
                        className="h-9 rounded-full border-2 border-primary px-3 text-[14px] font-semibold text-primary">
                        {a.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Games */}
        <section>
          <SectionLabel>Games</SectionLabel>
          <div className={cn(fdCard, 'divide-y divide-border overflow-hidden')}>
            {draft.games.map(g => {
              const type = g.type as PlanGameType;
              const detail = gameDetail(g, firstNames);
              // A custom game shows its rules exactly as they will be scored.
              const rules = g.type === 'custom' && g.spec
                ? describeSpec(g.spec, key => firstNames.get(key) ?? '?', 0).filter(l => l !== 'Net scores' && l !== 'Gross scores')
                : null;
              return (
                <div key={g.id} className={cn('px-4 py-3 flex gap-3', rules ? 'items-start' : 'items-center')}>
                  <span className="flex-1 min-w-0">
                    <span className="block text-[16px] font-semibold text-foreground">{g.spec?.name ?? GAME_LABEL[type] ?? g.type}</span>
                    {detail && !rules && <span className="block text-[13px] text-muted-foreground truncate">{detail}</span>}
                    {rules && (
                      <ul className="mt-1 space-y-0.5" data-testid="custom-rules">
                        {rules.map(line => (
                          <li key={line} className="flex gap-2 text-[13px] leading-snug text-muted-foreground">
                            <span className="mt-[7px] h-1 w-1 flex-shrink-0 rounded-full bg-primary" />{line}
                          </li>
                        ))}
                      </ul>
                    )}
                  </span>
                  {hasStake(g) && draft.gameKeys[g.id] ? (
                    <button
                      onClick={() => setSheet({ stake: draft.gameKeys[g.id] })}
                      aria-label={`Change the ${g.spec?.name ?? GAME_LABEL[type] ?? g.type} amount`}
                      className="-my-2 min-h-[44px] max-w-[48%] text-right text-[15px] font-bold text-primary tabular-nums underline decoration-primary/30 underline-offset-4"
                    >
                      {g.stakes > 0 ? stakeLabel(g) : 'No money'}
                    </button>
                  ) : g.stakes > 0 && <span className="text-[15px] font-bold text-primary tabular-nums">{stakeLabel(g)}</span>}
                </div>
              );
            })}
            {draft.needsPro.map(t => (
              <button key={t} onClick={() => setPaywallFor(t)} className="w-full px-4 py-3 flex items-center gap-3 text-left">
                <Crown className="h-4 w-4 text-primary" />
                <span className="flex-1 text-[16px] font-semibold text-foreground">{GAME_LABEL[t]}</span>
                <span className="text-[13px] font-bold text-primary">Unlock with Pro</span>
              </button>
            ))}
            {!draft.games.length && !draft.needsPro.length && (
              <p className="px-4 py-3 text-[15px] text-muted-foreground">Stroke play, no money</p>
            )}
          </div>
        </section>

        <RuleOptionsCard types={draft.games.map(g => g.type)} value={draft.ruleOptions} onChange={rules => onUpdate({ rules })} />

        <NotSetUp notes={draft.notes} onFix={runFix} />

        {/* Decided for you */}
        {draft.assumptions.length > 0 && (
          <section>
            <SectionLabel>We assumed</SectionLabel>
            <ul className="space-y-2">
              {draft.assumptions.map((a, n) => (
                <li key={n} className="flex gap-2.5 text-[14px] leading-snug text-foreground">
                  <span className="mt-[7px] h-1.5 w-1.5 flex-shrink-0 rounded-full bg-primary" /> {a.message}
                </li>
              ))}
            </ul>
          </section>
        )}
        {failure && <p className="text-[14px] font-semibold text-loss">{failure}</p>}
      </div>

      <CtaFooter>
        {draft.needsPro.length > 0 && draft.issues.length === 0 ? (
          <div className="space-y-2">
            <motion.button whileTap={{ scale: 0.98 }} onClick={() => setPaywallFor(draft.needsPro[0])} className={fdPrimaryCta}>
              <Crown className="h-5 w-5 text-gold" /> Unlock {draft.needsPro.map(t => GAME_LABEL[t]).join(' & ')}
            </motion.button>
            <button onClick={() => onUpdate({ dropGames: draft.needsPro })} className="w-full h-11 text-[15px] font-semibold text-foreground">
              Start without {draft.needsPro.length > 1 ? 'them' : GAME_LABEL[draft.needsPro[0]]}
            </button>
          </div>
        ) : (
          <motion.button whileTap={{ scale: 0.98 }} onClick={onTeeOff} disabled={!ready || creating} className={fdPrimaryCta}>
            {creating ? <Loader2 className="h-5 w-5 animate-spin" /> : ready ? 'Tee off' : 'Sort out the red items to start'}
          </motion.button>
        )}
      </CtaFooter>

      <TeeSheet
        open={sheet === 'tee'} onOpenChange={o => !o && setSheet(null)} tees={draft.teeChoices} current={draft.tee?.tee_name ?? null}
        onPick={name => { setSheet(null); onUpdate({ teeName: name }); }}
      />
      <CourseSheet
        open={sheet === 'course'} onOpenChange={o => !o && setSheet(null)}
        initialQuery={draft.courseQuery ?? draft.course?.name ?? ''} choices={draft.courseChoices}
        onPick={c => { setSheet(null); onUpdate({ course: c }); }}
      />
      {sheet && typeof sheet === 'object' && 'friend' in sheet && (
        <FriendSheet
          open onOpenChange={o => !o && setSheet(null)} spoken={sheet.friend} friends={friends} current={sheet.current}
          onPick={id => { const k = sheet.friend.toLowerCase(); setSheet(null); onUpdate({ friendFor: { [k]: id } }); }}
        />
      )}
      {stakeSheet && sheet && typeof sheet === 'object' && 'stake' in sheet && (
        <StakeSheet
          open onOpenChange={o => !o && setSheet(null)} title={`${stakeSheet.name} amount`} unit={stakeSheet.unit}
          current={stakeSheet.game?.stakes ?? null}
          onPick={amount => { const k = sheet.stake; setSheet(null); onUpdate({ stakeFor: { [k]: amount } }); }}
        />
      )}
      {teamsSheet && sheet && typeof sheet === 'object' && 'teams' in sheet && (
        <TeamSheet
          open onOpenChange={o => !o && setSheet(null)} title={`${teamsSheet.name} teams`}
          players={draft.players.map(p => ({ key: p.key, name: p.name }))}
          onPick={teams => { const k = sheet.teams; setSheet(null); onUpdate({ teamsFor: { [k]: teams } }); }}
        />
      )}
      {handicapOf && (
        <HandicapSheet
          open onOpenChange={o => !o && setSheet(null)} name={handicapOf.kind === 'you' ? 'Your' : `${handicapOf.name.split(' ')[0]}'s`}
          current={handicapOf.handicap}
          onPick={h => { const k = handicapOf.spoken.toLowerCase(); setSheet(null); onUpdate({ handicapFor: { [k]: h } }); }}
        />
      )}
      <PaywallModal open={!!paywallFor} onOpenChange={o => !o && setPaywallFor(null)} feature={paywallFor ? GAME_LABEL[paywallFor as PlanGameType] ?? paywallFor : undefined} />
    </>
  );
}
