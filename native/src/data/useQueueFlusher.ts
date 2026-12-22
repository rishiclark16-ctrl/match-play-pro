/** App-wide: replays every round's queued scores on reconnect and on foreground. */
import { useEffect } from 'react';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { flushAllRounds } from './queueFlusher';
import { scoreFlushDeps } from './scoreSender';

export function useQueueFlusher() {
  useEffect(() => {
    const run = () => { flushAllRounds(scoreFlushDeps).catch(() => {}); };
    run();
    const net = NetInfo.addEventListener(s => { if (s.isConnected) run(); });
    const app = AppState.addEventListener('change', s => { if (s === 'active') run(); });
    return () => { net(); app.remove(); };
  }, []);
}
