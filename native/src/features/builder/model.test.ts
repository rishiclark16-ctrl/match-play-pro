import { describe, expect, it, mock } from 'bun:test';
import * as shim from '../../shims/logger';

// bun resolves web files with the web tsconfig: swap the web logger for the native shim.
mock.module('../../../../src/lib/logger', () => shim);
mock.module('@/lib/logger', () => shim);
const { builderGate, buildActive, checkRules, initialRules, rulesFromActive, selectedLabel, splitParsed, suggestName, toggleRule, wantsBuilderTour } = await import('./model');
import type { ParsedPrimitive } from '@/types/houseGame';

const PARSED: ParsedPrimitive[] = [
  { id: 'format_nassau', value: null, confidence: 'high' },
  { id: 'settlement_unit_value', value: 5, confidence: 'high' },
  { id: 'press_auto_x_down', value: 2, confidence: 'high' },
  { id: 'bonus_birdie_unit', value: null, confidence: 'low' },
  { id: 'custom_beer', value: null, confidence: 'medium', custom: true, label: 'Loser buys beer', description: 'x' },
  { id: 'custom_drone', value: null, confidence: 'high', custom: true, label: 'Drone', infeasible: true },
];

describe('builder model', () => {
  it('low confidence and infeasible start unchecked', () => {
    const s = initialRules(PARSED);
    expect(s.checked).toEqual(['format_nassau', 'settlement_unit_value', 'press_auto_x_down', 'custom_beer']);
    expect(selectedLabel(s.checked.length, splitParsed(PARSED).selectable)).toBe('4 of 5 selected');
  });
  it('splits found, custom, infeasible', () => {
    const sp = splitParsed(PARSED);
    expect(sp.found.map(p => p.id)).toEqual(['format_nassau', 'settlement_unit_value', 'press_auto_x_down', 'bonus_birdie_unit']);
    expect(sp.custom.map(p => p.id)).toEqual(['custom_beer']);
    expect(sp.infeasible.map(p => p.id)).toEqual(['custom_drone']);
  });
  it('builds active primitives with values and custom metadata', () => {
    const a = buildActive(initialRules(PARSED), PARSED);
    expect(a.find(p => p.id === 'settlement_unit_value')?.value).toBe(5);
    expect(a.find(p => p.id === 'custom_beer')).toMatchObject({ custom: true, label: 'Loser buys beer' });
    expect(checkRules(a)).toBeNull();
    expect(checkRules([])).toBe('Select at least one rule to save');
  });
  it('toggle on fills the default value', () => {
    const s = toggleRule({ checked: [], values: {} }, 'press_auto_x_down');
    expect(s.checked).toEqual(['press_auto_x_down']);
    expect(s.values.press_auto_x_down).not.toBeUndefined();
    expect(toggleRule(s, 'press_auto_x_down').checked).toEqual([]);
  });
  it('edit loads saved rules', () => {
    expect(rulesFromActive([{ id: 'format_nassau', value: null }, { id: 'settlement_unit_value', value: 5 }]))
      .toEqual({ checked: ['format_nassau', 'settlement_unit_value'], values: { settlement_unit_value: 5 } });
  });
  it('suggests a name from the formats', () => {
    expect(suggestName(PARSED, '$5 nassau', { kind: 'personal' })).toContain('Nassau');
  });
  it('gates: group is Pro, free gets one personal format', () => {
    expect(builderGate({ kind: 'group', groupId: 'g' }, false, 0)).toBe('House Game');
    expect(builderGate({ kind: 'personal' }, false, 0)).toBeNull();
    expect(builderGate({ kind: 'personal' }, false, 1)).toBe('AI Game Builder');
    expect(builderGate({ kind: 'group', groupId: 'g' }, true, 9)).toBeNull();
  });
});

describe('builder tour', () => {
  it('only on a loaded, ungated describe screen', () => {
    const base = { loading: false, gated: false, describing: true };
    expect(wantsBuilderTour(base)).toBe(true);
    for (const off of [{ loading: true }, { gated: true }, { describing: false }]) expect(wantsBuilderTour({ ...base, ...off })).toBe(false);
  });
});
