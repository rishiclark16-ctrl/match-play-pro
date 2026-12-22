/**
 * App-wide offline banner (web OfflineBanner): "No connection · N scores queued",
 * then "Back online · Syncing…" until the queue empties. Sits under the status bar.
 */
import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { color, font } from '../theme/tokens';
import { bannerState, countQueued, QUEUE_PREFIX } from './offlineBannerModel';

async function queuedCount(): Promise<number> {
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter(k => k.startsWith(QUEUE_PREFIX));
    if (!keys.length) return 0;
    return countQueued(await AsyncStorage.multiGet(keys));
  } catch { return 0; }
}

export function OfflineBanner() {
  const insets = useSafeAreaInsets();
  const [online, setOnline] = useState(true);
  const [recent, setRecent] = useState(false);
  const [queued, setQueued] = useState(0);
  const wasOffline = useRef(false);

  useEffect(() => NetInfo.addEventListener(s => {
    const on = s.isConnected !== false && s.isInternetReachable !== false;
    if (!on) wasOffline.current = true;
    else if (wasOffline.current) { wasOffline.current = false; setRecent(true); setTimeout(() => setRecent(false), 3000); }
    setOnline(on);
  }), []);

  useEffect(() => {
    let alive = true;
    const tick = () => queuedCount().then(n => { if (alive) setQueued(n); });
    tick();
    const t = setInterval(tick, online ? 4000 : 2000);
    return () => { alive = false; clearInterval(t); };
  }, [online]);

  const state = bannerState(online, recent, queued);
  if (state.kind === 'hidden') return null;
  return (
    <View pointerEvents="none" accessibilityLiveRegion="polite" testID="offline-banner"
      style={{ position: 'absolute', top: 0, left: 0, right: 0, zIndex: 100, paddingTop: insets.top, paddingBottom: 8, paddingHorizontal: 16,
        backgroundColor: state.kind === 'offline' ? color.ink : color.forest }}>
      <Text style={{ color: color.onForest, fontSize: 14, fontFamily: font.semibold, textAlign: 'center' }}>{state.text}</Text>
    </View>
  );
}
