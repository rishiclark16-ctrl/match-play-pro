/**
 * Pure AI Game Builder model (native port of src/pages/HouseGameBuilder.tsx,
 * HouseGameConfirm.tsx and HouseGameEdit.tsx; keep in step). No React Native imports,
 * so bun tests run it.
 */
import { PRIMITIVE_MAP } from '@/lib/houseGame/primitives';
import { suggestFormatName } from '@/lib/houseGame/suggestFormatName';
import { validateConfig, buildConfig } from '@/engine/HouseGameEngine';
import { isCustomPrimitive, type ActivePrimitive, type HouseGamePrimitive, type ParsedPrimitive, type PrimitiveValue } from '@/types/houseGame';

export type BuilderMode = { kind: 'personal' } | { kind: 'group'; groupId: string };

export const MIN_DESCRIPTION = 10;

export const EXAMPLES = [
  { label: 'Nassau', text: 'Nassau $5 with auto presses when 2 down, birdie earns a unit from everyone' },
  { label: 'Skins', text: 'Skins with carryovers, par 5s worth double, settle up at the end' },
  { label: 'Wolf', text: 'Wolf with 2x lone wolf payout, full handicaps, gimmes inside 2 feet' },
  { label: 'Match Play', text: 'Match play with 90% handicap, birdies pay a unit, no blood rule' },
];

export interface RuleState { checked: string[]; values: Record<string, PrimitiveValue> }

/** high/medium confidence start checked; low confidence starts unchecked; infeasible never. */
export function initialRules(parsed: ParsedPrimitive[]): RuleState {
  const values: Record<string, PrimitiveValue> = {};
  for (const p of parsed) if (p.value !== null && p.value !== undefined) values[p.id] = p.value;
  return {
    checked: parsed.filter(p => !p.infeasible && (p.confidence === 'high' || p.confidence === 'medium')).map(p => p.id),
    values,
  };
}

/** Rules from a saved format or house game, for the edit screen. */
export function rulesFromActive(active: ActivePrimitive[]): RuleState {
  const values: Record<string, PrimitiveValue> = {};
  for (const p of active) if (p.value !== null && p.value !== undefined) values[p.id] = p.value;
  return { checked: active.map(p => p.id), values };
}

/** Toggle a rule; switching a valued rule on fills its default value. */
export function toggleRule(s: RuleState, id: string): RuleState {
  if (s.checked.includes(id)) return { ...s, checked: s.checked.filter(x => x !== id) };
  const prim = PRIMITIVE_MAP[id];
  const values = prim && prim.valueType !== 'none' && !(id in s.values) ? { ...s.values, [id]: prim.defaultValue } : s.values;
  return { checked: [...s.checked, id], values };
}

export function setRuleValue(s: RuleState, id: string, v: PrimitiveValue): RuleState {
  return { ...s, values: { ...s.values, [id]: v } };
}

/** The saved active_primitives (custom rules keep their label/description). */
export function buildActive(s: RuleState, parsed: ParsedPrimitive[] = [], previous: ActivePrimitive[] = []): ActivePrimitive[] {
  const custom = new Map<string, { label?: string; description?: string; value: PrimitiveValue }>();
  for (const p of [...previous, ...parsed]) if (isCustomPrimitive(p)) custom.set(p.id, p);
  return s.checked.map(id => {
    const c = custom.get(id);
    if (c) return { id, custom: true as const, label: c.label, description: c.description, value: s.values[id] ?? c.value ?? null };
    return { id, value: s.values[id] ?? PRIMITIVE_MAP[id]?.defaultValue ?? null };
  });
}

export function checkRules(active: ActivePrimitive[]): string | null {
  if (active.length === 0) return 'Select at least one rule to save';
  const v = validateConfig(active);
  return v.valid ? null : v.errors[0] ?? 'Those rules don’t work together';
}

export function ruleWarnings(active: ActivePrimitive[]): string[] {
  return active.length ? buildConfig(active).warnings : [];
}

export interface ParsedSplit { found: HouseGamePrimitive[]; custom: ParsedPrimitive[]; infeasible: ParsedPrimitive[]; selectable: number }

export function splitParsed(parsed: ParsedPrimitive[]): ParsedSplit {
  return {
    found: parsed.filter(p => !isCustomPrimitive(p) && !p.infeasible).map(p => PRIMITIVE_MAP[p.id]).filter(Boolean) as HouseGamePrimitive[],
    custom: parsed.filter(p => isCustomPrimitive(p) && !p.infeasible),
    infeasible: parsed.filter(p => p.infeasible === true),
    selectable: parsed.filter(p => !p.infeasible).length,
  };
}

/** "3 of 4 selected" (low-confidence rules start off). */
export function selectedLabel(checked: number, selectable: number): string {
  return `${checked} of ${Math.max(selectable, checked)} selected`;
}

export function defaultName(mode: BuilderMode): string { return mode.kind === 'personal' ? 'My Format' : 'House Game'; }

export function suggestName(parsed: ParsedPrimitive[], description: string, mode: BuilderMode): string {
  return suggestFormatName(parsed, description, defaultName(mode));
}

/**
 * The paywall feature to show before building, or null. Group house games are Pro;
 * a free user gets one personal format (web: HouseGameBuilder freeUsageExhausted).
 */
export function builderGate(mode: BuilderMode, isPro: boolean, formatCount: number): string | null {
  if (isPro) return null;
  if (mode.kind === 'group') return 'House Game';
  return formatCount >= 1 ? 'AI Game Builder' : null;
}

/** Shown on a rule row's value: "$5", "2 ft", "90%"… */
export function valueLabel(p: HouseGamePrimitive, v: PrimitiveValue): string {
  if (v === null || v === undefined) return '';
  if (p.valueType === 'currency') return `$${v}`;
  const unit = p.valueConfig?.unit;
  return unit && unit !== '$' ? `${v}${unit === '%' ? '%' : ` ${unit}`}` : String(v);
}

/** Step a numeric value inside its config bounds. */
export function stepValue(p: HouseGamePrimitive, v: PrimitiveValue, dir: 1 | -1): PrimitiveValue {
  const cfg = p.valueConfig ?? {};
  const step = cfg.step ?? 1;
  const cur = typeof v === 'number' ? v : Number(v ?? p.defaultValue ?? 0) || 0;
  let next = Math.round((cur + dir * step) * 100) / 100;
  if (cfg.min !== undefined) next = Math.max(cfg.min, next);
  if (cfg.max !== undefined) next = Math.min(cfg.max, next);
  return next;
}

/** The first-time tour waits for the describe screen, and never competes with the paywall. */
export function wantsBuilderTour(s: { loading: boolean; gated: boolean; describing: boolean }): boolean {
  return !s.loading && !s.gated && s.describing;
}
