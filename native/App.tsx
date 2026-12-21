import { ScrollView, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { runGoldenRounds } from './src/engine/goldenRounds';

export default function App() {
  const results = runGoldenRounds();
  const passed = results.filter(r => r.ok).length;
  return (
    <ScrollView contentContainerStyle={{ padding: 24, paddingTop: 80 }}>
      <StatusBar style="dark" />
      <Text style={{ fontSize: 28, fontWeight: '700' }}>Engine check</Text>
      <Text style={{ fontSize: 17, marginVertical: 12 }}>{passed}/{results.length} golden rounds match</Text>
      {results.map(r => (
        <View key={r.name} style={{ paddingVertical: 8 }}>
          <Text style={{ fontSize: 16, color: r.ok ? '#14532D' : '#B42318' }}>{r.ok ? '✓' : '✗'} {r.name}</Text>
        </View>
      ))}
    </ScrollView>
  );
}
