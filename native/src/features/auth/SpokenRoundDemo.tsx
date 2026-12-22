import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '../../ui';
import { color, font } from '../../theme/tokens';
import { DEMOS, HOLD_MS, TYPE_MS } from './demos';
import { useReduceMotion } from './useReduceMotion';

/** A spoken round typing itself out and the round MATCH sets up from it. Static with Reduce Motion. */
export function SpokenRoundDemo() {
  const reduce = useReduceMotion();
  const [index, setIndex] = useState(0);
  const [typed, setTyped] = useState(0);
  const demo = DEMOS[index];
  const still = reduce !== false;
  const done = still || typed >= demo.said.length;

  useEffect(() => {
    if (still) return;
    if (typed < demo.said.length) {
      const t = setTimeout(() => setTyped(n => n + 1), TYPE_MS);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => { setTyped(0); setIndex(i => (i + 1) % DEMOS.length); }, HOLD_MS);
    return () => clearTimeout(t);
  }, [typed, demo.said.length, still]);

  return (
    <View style={styles.card} accessible accessibilityRole="image"
      accessibilityLabel={`Example: "${demo.said}" sets up ${demo.chips.join(', ')}`}>
      <View style={styles.row}>
        <View style={styles.mic}><View style={styles.micHead} /><View style={styles.micStem} /></View>
        <Text style={styles.said}>“{still ? demo.said : demo.said.slice(0, typed)}{done ? '”' : '|'}</Text>
      </View>
      <View style={styles.chips}>
        {done ? demo.chips.map(chip => (
          <View key={chip} style={styles.chip}><Text style={styles.chipText}>{chip}</Text></View>
        )) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 24, borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)', backgroundColor: 'rgba(255,255,255,0.12)', padding: 16, gap: 12 },
  row: { flexDirection: 'row', gap: 12 },
  mic: { width: 36, height: 36, borderRadius: 18, backgroundColor: color.lime, alignItems: 'center', justifyContent: 'center' },
  micHead: { width: 9, height: 15, borderRadius: 5, backgroundColor: color.forest },
  micStem: { width: 2, height: 4, backgroundColor: color.forest },
  said: { flex: 1, minHeight: 44, paddingTop: 6, color: color.onForest, fontFamily: font.semibold, fontSize: 16, lineHeight: 22 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, minHeight: 30 },
  chip: { height: 30, borderRadius: 15, paddingHorizontal: 12, backgroundColor: color.surface, justifyContent: 'center' },
  chipText: { fontFamily: font.bold, fontSize: 13, color: color.ink },
});
