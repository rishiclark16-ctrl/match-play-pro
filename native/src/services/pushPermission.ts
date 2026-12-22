/** Pure mapping of expo-notifications' permission answer (testable without React Native). */
export type PushPermission = 'granted' | 'denied' | 'prompt';

export function toPushPermission(os: string, status: string, canAskAgain: boolean): PushPermission {
  if (status === 'granted') return 'granted';
  // Android 13+ answers "denied" before anyone has been asked (notifications are off
  // until then), with canAskAgain still true. On iOS "denied" is final.
  if (status === 'denied') return os === 'android' && canAskAgain ? 'prompt' : 'denied';
  return 'prompt';
}
