/**
 * Mount once in the root layout (inside AuthProvider):
 *   usePushNotifications(user?.id ?? null)
 * - foreground pushes show a banner
 * - taps (warm or cold start) open the screen in `data` (routes.ts)
 * - refreshes the device token when a user who already allowed pushes signs in
 * Sign-out: call `unregisterDeviceToken()` from services/push before signOut().
 */
import { useEffect, useRef } from 'react';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { configureForegroundPresentation, refreshPushRegistration } from '../../services/push';
import { routeForNotification } from './routes';

configureForegroundPresentation();

function open(response: Notifications.NotificationResponse | null) {
  const path = routeForNotification(response?.notification.request.content.data);
  if (path) router.push(path as never);
}

export function usePushNotifications(userId: string | null): void {
  const handledCold = useRef(false);

  useEffect(() => {
    if (!userId) return;
    void refreshPushRegistration(userId);
    if (!handledCold.current) {
      handledCold.current = true;
      Notifications.getLastNotificationResponseAsync().then(open).catch(() => {});
    }
    let sub: { remove(): void } | null = null;
    try {
      sub = Notifications.addNotificationResponseReceivedListener(open);
    } catch {
      // unsupported platform
    }
    return () => sub?.remove();
  }, [userId]);
}
