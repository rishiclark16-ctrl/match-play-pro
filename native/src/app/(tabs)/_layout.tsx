import { Tabs } from 'expo-router';
import { color, font } from '../../theme/tokens';

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: color.forest,
      tabBarInactiveTintColor: color.mutedText,
      tabBarLabelStyle: { fontFamily: font.semibold, fontSize: 12 },
      tabBarStyle: { backgroundColor: color.surface, borderTopColor: color.hairline },
    }}>
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="stats" options={{ title: 'Stats' }} />
      <Tabs.Screen name="social" options={{ title: 'Social' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
    </Tabs>
  );
}
