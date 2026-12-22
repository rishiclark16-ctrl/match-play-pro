/**
 * Side bets (prop bets / junk) for the native scorecard. Pure: no React Native.
 * Templates, labels and penalty rule come from the web app (`@/types/betting`);
 * the free/Pro split is the subscription model's TIER_LIMITS (same as web).
 */
import { PROP_BET_TEMPLATES, getPropBetLabel, isPenaltyPropBet, type PropBet, type PropBetType } from '@/types/betting';
import { TIER_LIMITS } from '../subscription/model';

export { getPropBetLabel, isPenaltyPropBet };
export type { PropBet, PropBetType };

export interface BetTemplate { type: PropBetType; label: string; icon: string; description: string; pro: boolean; penalty: boolean }

/** Every template, in web order, with whether it needs Pro. */
export function betTemplates(): BetTemplate[] {
  const free = TIER_LIMITS.free.availablePropBets as readonly string[];
  return PROP_BET_TEMPLATES.map(t => ({
    type: t.type, label: t.label, icon: t.icon, description: t.description,
    pro: !free.includes(t.type), penalty: t.category === 'negative',
  }));
}

export function canUseBet(type: PropBetType, isPro: boolean): boolean {
  const list = (isPro ? TIER_LIMITS.pro : TIER_LIMITS.free).availablePropBets as readonly string[];
  return list.includes(type);
}

/** The question on the "who" step (web PropBetSheet wording). */
export function whoPrompt(type: PropBetType): string {
  return isPenaltyPropBet(type) ? 'Who 3-putted?' : 'Who won it?';
}

/** "Sam wins $2 from each" / "Sam pays $2 each". */
export function outcomeLine(type: PropBetType, name: string, stakes: number): string {
  const amt = `$${Number.isInteger(stakes) ? stakes : stakes.toFixed(2)}`;
  return isPenaltyPropBet(type) ? `${name} pays ${amt} each` : `${name} wins ${amt} from each`;
}

let counter = 0;
function uuid(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  // RFC4122-shaped fallback (Hermes has no crypto.randomUUID on older builds).
  const hex = (n: number) => Math.floor(Math.random() * 16 ** n).toString(16).padStart(n, '0');
  counter = (counter + 1) % 4096;
  return `${hex(8)}-${hex(4)}-4${hex(3)}-${(8 + Math.floor(Math.random() * 4)).toString(16)}${counter.toString(16).padStart(3, '0')}-${hex(12)}`;
}

export function newPropBet(args: { roundId: string; type: PropBetType; holeNumber: number; stakes: number; winnerId?: string | null; description?: string | null; createdBy?: string | null; id?: string }): PropBet {
  return {
    id: args.id ?? uuid(), roundId: args.roundId, type: args.type, holeNumber: args.holeNumber,
    stakes: args.stakes, description: args.description?.trim() || null, winnerId: args.winnerId ?? null,
    createdBy: args.createdBy ?? null, createdAt: new Date(),
  };
}

/** The `prop_bets` row web inserts (usePropBets.addPropBet). Keep in step. */
export function propBetRow(b: PropBet) {
  return {
    id: b.id, round_id: b.roundId, type: b.type, hole_number: b.holeNumber, stakes: b.stakes,
    description: b.description || null, winner_id: b.winnerId || null, created_by: b.createdBy || null,
  };
}

/** Validation before saving: plain-English error or null. */
export function betError(type: PropBetType, stakes: number, description: string): string | null {
  if (!Number.isFinite(stakes) || stakes <= 0) return 'Pick an amount';
  if (stakes > 500) return 'Max $500 a bet';
  if (type === 'custom' && !description.trim()) return 'Say what the bet is';
  return null;
}
