/** Name field + found rules + AI-created + can't-create + browse every rule. Shared by confirm and edit. */
import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Card, Text } from '../../ui';
import { color, font, radius, touch } from '../../theme/tokens';
import { CATEGORY_LABELS, CATEGORY_ORDER, PRIMITIVE_MAP, PRIMITIVES_BY_CATEGORY } from '@/lib/houseGame/primitives';
import type { ActivePrimitive, ParsedPrimitive } from '@/types/houseGame';
import { RuleRow } from './RuleRow';
import { setRuleValue, splitParsed, toggleRule, type RuleState } from './model';

export function NameField({ value, onChange, placeholder, label }: { value: string; onChange: (s: string) => void; placeholder: string; label: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text variant="label">{label}</Text>
      <TextInput testID="builder-name" accessibilityLabel={label} value={value} onChangeText={onChange} maxLength={40} placeholder={placeholder}
        placeholderTextColor={color.mutedText}
        style={{ minHeight: 56, backgroundColor: color.surface, borderRadius: radius.card, borderWidth: 1, borderColor: color.hairline, paddingHorizontal: 16, fontFamily: font.bold, fontSize: 17, color: color.ink }} />
    </View>
  );
}

export function RuleEditor({ rules, setRules, parsed = [], saved = [], warnings }: {
  rules: RuleState; setRules: (r: RuleState) => void; parsed?: ParsedPrimitive[]; saved?: ActivePrimitive[]; warnings: string[];
}) {
  const sp = splitParsed(parsed);
  const conf = new Map(parsed.map(p => [p.id, p.confidence]));
  const savedCustom = saved.filter(p => p.custom || p.id.startsWith('custom_'));
  const [open, setOpen] = useState<string | null>(null);
  const on = (id: string) => rules.checked.includes(id);
  const row = (id: string) => {
    const prim = PRIMITIVE_MAP[id];
    return prim ? (
      <RuleRow key={id} prim={prim} label={prim.label} description={prim.description} checked={on(id)} value={rules.values[id]}
        confidence={conf.get(id)} onToggle={() => setRules(toggleRule(rules, id))} onValue={v => setRules(setRuleValue(rules, id, v))} />
    ) : null;
  };
  return (
    <View style={{ gap: 10 }}>
      {warnings.length > 0 && (
        <Card testID="builder-warnings" style={{ backgroundColor: '#FEF3C7', gap: 4 }}>
          <Text style={{ fontFamily: font.bold }}>{warnings.length === 1 ? 'One selected rule has limited support' : `${warnings.length} selected rules have limited support`}</Text>
          {warnings.map(w => <Text key={w} variant="caption">• {w}</Text>)}
        </Card>
      )}
      {sp.found.length > 0 && <Text variant="label">Here's what we found</Text>}
      {sp.found.map(p => row(p.id))}
      {[...sp.custom, ...savedCustom].length > 0 && (
        <>
          <Text variant="label">AI-created rules</Text>
          <Text variant="caption" muted>Not in our standard library. Saved as reminders and shown at settle-up.</Text>
          {[...sp.custom, ...savedCustom].map(p => (
            <RuleRow key={p.id} label={p.label ?? p.id} description={p.description} checked={on(p.id)} onToggle={() => setRules(toggleRule(rules, p.id))} />
          ))}
        </>
      )}
      {sp.infeasible.length > 0 && (
        <>
          <Text variant="label">Can't be created · {sp.infeasible.length}</Text>
          <Card style={{ gap: 4 }}>
            {sp.infeasible.map(p => <Text key={p.id} variant="caption" muted>{p.label ?? p.id}{p.description ? `: ${p.description}` : ''}</Text>)}
          </Card>
        </>
      )}
      <Text variant="label">Want to add anything?</Text>
      {CATEGORY_ORDER.map(cat => {
        const prims = PRIMITIVES_BY_CATEGORY[cat];
        if (!prims?.length) return null;
        const count = prims.filter(p => on(p.id)).length;
        const expanded = open === cat;
        return (
          <View key={cat} style={{ gap: 8 }}>
            <Pressable testID={`builder-category-${cat}`} accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setOpen(expanded ? null : cat)}
              style={{ minHeight: touch.min, flexDirection: 'row', alignItems: 'center', backgroundColor: color.surface, borderRadius: radius.card, paddingHorizontal: 16 }}>
              <Text style={{ flex: 1, fontFamily: font.semibold }}>{CATEGORY_LABELS[cat]}</Text>
              <Text muted>{count ? `${count} on  ` : ''}{expanded ? '⌃' : '⌄'}</Text>
            </Pressable>
            {expanded && prims.map(p => row(p.id))}
          </View>
        );
      })}
    </View>
  );
}
