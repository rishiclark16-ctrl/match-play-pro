import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Text, Button, Card, HeroCard, HeroTile, Chip, ScoreMark, Money, Stepper, Sheet, ScreenHeader } from '../../ui';
import { color, space } from '../../theme/tokens';

export default function UiGallery() {
  const [open, setOpen] = useState(false);
  const [n, setN] = useState(4);
  return (
    <View style={{ flex: 1, backgroundColor: color.ground }}>
      <ScreenHeader title="UI kit" back />
      <ScrollView contentContainerStyle={{ padding: space.gutter, gap: space.section, paddingBottom: 60 }}>
        <HeroCard>
          <Text variant="label" tone={color.onForestMuted}>Hole</Text>
          <Text variant="display" tone={color.onForest}>7</Text>
          <Text variant="body" tone={color.onForestMuted}>Par 4 · 388 yds · SI 9</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
            <HeroTile style={{ flex: 1 }}><Text variant="caption" tone={color.onForestMuted}>Pot</Text><Text variant="score" tone={color.onForest}>$16</Text></HeroTile>
            <HeroTile lime style={{ flex: 1 }}><Text variant="caption" tone={color.forest}>You</Text><Text variant="score" tone={color.forest}>+$12</Text></HeroTile>
          </View>
        </HeroCard>
        <Card>
          <Text variant="label">Type</Text>
          <Text variant="title">Title 28 extrabold</Text>
          <Text variant="score">Score 30</Text>
          <Text variant="body">Body 16 semibold</Text>
          <Text variant="caption" muted>Caption 12 regular</Text>
        </Card>
        <Card>
          <Text variant="label">Score marks</Text>
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', marginTop: 6 }}>
            <ScoreMark strokes={2} par={4} /><ScoreMark strokes={3} par={4} /><ScoreMark strokes={4} par={4} />
            <ScoreMark strokes={5} par={4} /><ScoreMark strokes={6} par={4} /><ScoreMark par={4} />
          </View>
        </Card>
        <Card>
          <Text variant="label">Money</Text>
          <View style={{ flexDirection: 'row', gap: 16 }}>
            <Money amount={28} variant="score" /><Money amount={-28} variant="score" /><Money amount={0} variant="score" />
          </View>
        </Card>
        <Card style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View><Text variant="body">Jack T.</Text><Text variant="caption" muted>E · thru 7 · 1 shot</Text></View>
          <Text variant="score">{n}</Text>
          <Stepper onDecrement={() => setN(n - 1)} onIncrement={() => setN(n + 1)} />
        </Card>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Chip label="Skins" active /><Chip label="Nassau" /><Chip label="Match play" />
        </View>
        <Button label="Tee off" />
        <Button label="Forest button" variant="forest" />
        <Button label="Muted button" variant="muted" />
        <Button label="Open sheet" variant="lime" onPress={() => setOpen(true)} />
        <Sheet visible={open} onClose={() => setOpen(false)} title="Money"><Text variant="body">Sheet content</Text></Sheet>
      </ScrollView>
    </View>
  );
}
