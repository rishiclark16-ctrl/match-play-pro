/**
 * Push notifications for the native app.
 *
 * send-push (supabase/functions/send-push) talks to APNs and FCM directly with raw
 * device tokens from `device_tokens` (profile_id, token unique, platform,
 * last_seen_at). So we register the raw token from `getDevicePushTokenAsync()`
 * (APNs on iPhone, FCM on Android), NOT an Expo push token, into the same table
 * with the same upsert the Capacitor app uses (onConflict: token, so a phone
 * that changes account is reassigned). `platform` tells send-push which service
 * to use. An Android build without google-services.json gets no token.
 *
 * Permission is never asked at launch: call `requestPushPermission()` at a
 * moment that explains itself (after the first round is created, or the
 * "Enable" button in NotificationSettings). Nothing here throws.
 */
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { supabase } from '../supabase';
import { toPushPermission, type PushPermission } from './pushPermission';

export type PushResult = { success: true; error?: undefined } | { success: false; error: string };
export type { PushPermission };

const TOKEN_KEY = 'match.push.deviceToken';
const DENIED_AT_KEY = 'match.push.deniedAt';
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

function fail(e: unknown): PushResult {
  return { success: false, error: e instanceof Error ? e.message : String(e) };
}

/** send-push only speaks APNs. Flip to true once the deployed function sends FCM. */
export const ANDROID_PUSH_READY = false;

function platform(): 'ios' | 'android' | null {
  if (Platform.OS === 'ios') return 'ios';
  return Platform.OS === 'android' && ANDROID_PUSH_READY ? 'android' : null;
}

/** False where a registered token would never receive anything. */
export function pushSupported(): boolean {
  return platform() !== null;
}

/** Same id as `channel_id` in send-push's FCM message. */
const ANDROID_CHANNEL_ID = 'default';

/** Android 8+ shows pushes in a channel, and Android 13 only asks once one exists. */
async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
    name: 'MATCH',
    importance: Notifications.AndroidImportance.HIGH,
  });
}

/** Foreground pushes show a banner (and go to the list), no sound change. */
export function configureForegroundPresentation(): void {
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
  } catch {
    // web / unsupported: ignore
  }
}

export async function checkPushPermission(): Promise<PushPermission> {
  if (!platform()) return 'denied';
  try {
    const { status, canAskAgain } = await Notifications.getPermissionsAsync();
    return toPushPermission(Platform.OS, status, canAskAgain);
  } catch {
    return 'denied';
  }
}

/** Same 30-day back-off after a "no" as the web app's shouldPromptForPush. */
export async function shouldPromptForPush(): Promise<boolean> {
  if ((await checkPushPermission()) !== 'prompt') return false;
  try {
    const at = await AsyncStorage.getItem(DENIED_AT_KEY);
    return !at || Date.now() - Number(at) > THIRTY_DAYS_MS;
  } catch {
    return true;
  }
}

/** Fetch the raw APNs/FCM token and upsert it for this user. */
export async function registerDeviceToken(userId: string): Promise<PushResult> {
  const p = platform();
  if (!p) return { success: false, error: 'unsupported platform' };
  try {
    await ensureAndroidChannel();
    const { data: token } = await Notifications.getDevicePushTokenAsync();
    if (typeof token !== 'string' || !token) return { success: false, error: 'no token' };
    const { error } = await supabase
      .from('device_tokens')
      .upsert(
        { profile_id: userId, token, platform: p, last_seen_at: new Date().toISOString() },
        { onConflict: 'token' },
      );
    if (error) return { success: false, error: error.message };
    await AsyncStorage.setItem(TOKEN_KEY, token);
    return { success: true };
  } catch (e) {
    return fail(e);
  }
}

/** Ask (once it makes sense), then register. `success` = permission granted + saved. */
export async function requestPushPermission(userId: string): Promise<PushResult> {
  if (!platform()) return { success: false, error: 'unsupported platform' };
  try {
    await ensureAndroidChannel();
    const { status } = await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowBadge: true, allowSound: true },
    });
    if (status !== 'granted') {
      await AsyncStorage.setItem(DENIED_AT_KEY, String(Date.now()));
      return { success: false, error: 'permission denied' };
    }
    await AsyncStorage.removeItem(DENIED_AT_KEY);
    return await registerDeviceToken(userId);
  } catch (e) {
    return fail(e);
  }
}

/** Refresh last_seen_at / token on sign-in for users who already said yes. */
export async function refreshPushRegistration(userId: string): Promise<PushResult> {
  if ((await checkPushPermission()) !== 'granted') return { success: true };
  return registerDeviceToken(userId);
}

/**
 * Remove this phone's token. Call BEFORE supabase.auth.signOut(): the
 * device_tokens delete policy needs the signed-in user.
 */
export async function unregisterDeviceToken(): Promise<PushResult> {
  try {
    const token = await AsyncStorage.getItem(TOKEN_KEY);
    if (!token) return { success: true };
    const { error } = await supabase.from('device_tokens').delete().eq('token', token);
    await AsyncStorage.removeItem(TOKEN_KEY);
    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (e) {
    return fail(e);
  }
}
