/**
 * RevenueCat for the native app, ported from src/services/purchases.ts.
 * App user id = Supabase user id. After a purchase or restore we call the
 * `sync-subscription` edge function, which re-checks the entitlement with
 * RevenueCat server-side (the webhook stays the source of truth). When the
 * server didn't record it, the result is `pending`, never a claim of Pro.
 * Money only moves once RevenueCat is logged in as the signed-in user.
 * Never throws: every call returns a value or `{ success, error }`.
 */
import { Platform } from 'react-native';
import Purchases, { LOG_LEVEL } from 'react-native-purchases';
import { supabase } from '../supabase';
import { logger } from '@/lib/logger';
import { track } from './analytics';
import {
  REVENUECAT_IOS_KEY, toCustomerInfo, toOffering, purchaseErrorMessage,
  type CustomerInfo, type PurchaseOffering, type PurchaseResult, type SdkCustomerInfo, type SdkOffering,
} from '../features/subscription/model';

export { ENTITLEMENT_ID } from '../features/subscription/model';
export type { CustomerInfo, PurchaseOffering, PurchasePackage, PurchaseResult } from '../features/subscription/model';

let configured = false;
let currentUser: string | null = null;
/** Who RevenueCat should be. Differs from currentUser after a failed logIn/logOut. */
let wantedUser: string | null = null;

const supported = () => Platform.OS === 'ios';

function ensureConfigured(): boolean {
  if (!supported()) return false;
  if (configured) return true;
  try {
    if (__DEV__) Purchases.setLogLevel(LOG_LEVEL.WARN);
    Purchases.configure({ apiKey: REVENUECAT_IOS_KEY });
    configured = true;
  } catch (e) {
    logger.error('RevenueCat configure failed', e);
  }
  return configured;
}

/** Log RevenueCat in as this Supabase user, or out when null. Safe to call on every auth change. */
export async function identify(userId: string | null): Promise<boolean> {
  if (!ensureConfigured()) return false;
  wantedUser = userId;
  if (userId === currentUser) return true;
  try {
    if (userId) await Purchases.logIn(userId);
    else if (currentUser) await Purchases.logOut();
    currentUser = userId;
    return true;
  } catch (e) {
    logger.error('RevenueCat identify failed', e);
    return false;
  }
}

const NOT_IDENTIFIED = "We couldn't confirm your account with the App Store. Check your connection and try again.";

/**
 * Before any purchase or restore: RevenueCat must be the signed-in user. A failed
 * logIn leaves the previous user in the SDK (it even survives restarts), so ask the
 * SDK who it is and retry the logIn once.
 */
async function ensureSignedInUser(): Promise<boolean> {
  try {
    const { data } = await supabase.auth.getSession();
    const userId = data.session?.user.id;
    if (!userId) return false;
    wantedUser = userId;
    for (let attempt = 0; attempt < 2; attempt++) {
      if ((await Purchases.getAppUserID()) === userId) { currentUser = userId; return true; }
      try { await Purchases.logIn(userId); } catch (e) { logger.error('RevenueCat identify failed', e); }
    }
    const ok = (await Purchases.getAppUserID()) === userId;
    if (ok) currentUser = userId;
    return ok;
  } catch (e) {
    logger.error('RevenueCat identity check failed', e);
    return false;
  }
}

export async function getOfferings(): Promise<PurchaseOffering | null> {
  if (!ensureConfigured()) return null;
  try {
    const o = await Purchases.getOfferings();
    return toOffering(o.current as unknown as SdkOffering | null);
  } catch (e) {
    logger.error('Failed to get offerings', e);
    return null;
  }
}

export async function getCustomerInfo(): Promise<CustomerInfo | null> {
  if (!ensureConfigured()) return null;
  // Never read another account's entitlement: retry, else report nothing.
  if (wantedUser !== currentUser && !(await identify(wantedUser))) return null;
  try {
    return toCustomerInfo((await Purchases.getCustomerInfo()) as unknown as SdkCustomerInfo);
  } catch (e) {
    logger.error('Failed to get customer info', e);
    return null;
  }
}

/** Subscribe to entitlement changes (renewals, purchases on another device). Returns an unsubscribe. */
export function onCustomerInfo(cb: (info: CustomerInfo) => void): () => void {
  if (!ensureConfigured()) return () => {};
  const listener = (i: unknown) => { if (wantedUser === currentUser) cb(toCustomerInfo(i as SdkCustomerInfo)); };
  try { Purchases.addCustomerInfoUpdateListener(listener as never); } catch { return () => {}; }
  return () => { try { Purchases.removeCustomerInfoUpdateListener(listener as never); } catch { /* ignore */ } };
}

export async function purchasePackage(packageIdentifier: string): Promise<PurchaseResult> {
  if (!ensureConfigured()) return { success: false, error: 'Purchases are only available on iPhone' };
  try {
    if (!(await ensureSignedInUser())) return { success: false, error: NOT_IDENTIFIED };
    const offerings = await Purchases.getOfferings();
    const pkg = offerings.current?.availablePackages.find((p) => p.identifier === packageIdentifier);
    if (!pkg) return { success: false, error: 'That plan is not available right now' };
    const { customerInfo: raw } = await Purchases.purchasePackage(pkg);
    const customerInfo = toCustomerInfo(raw as unknown as SdkCustomerInfo);
    const synced = await syncSubscriptionToSupabase(customerInfo);
    if (customerInfo.isPro && !synced) {
      // Apple charged but our DB didn't record it yet; the webhook should catch up.
      logger.error('Purchase succeeded at Apple but Supabase sync failed', undefined, { data: { packageId: packageIdentifier } });
    }
    if (customerInfo.isPro) track('subscription_started', { package_id: packageIdentifier });
    if (!customerInfo.isPro) return { success: false, customerInfo, error: 'Purchase did not unlock Pro' };
    return { success: true, customerInfo, pending: !synced };
  } catch (e) {
    const msg = purchaseErrorMessage(e);
    if (msg === null) return { success: false, cancelled: true };
    logger.error('Purchase failed', e);
    return { success: false, error: msg };
  }
}

export async function restorePurchases(): Promise<PurchaseResult> {
  if (!ensureConfigured()) return { success: false, error: 'Purchases are only available on iPhone' };
  try {
    if (!(await ensureSignedInUser())) return { success: false, error: NOT_IDENTIFIED };
    const customerInfo = toCustomerInfo((await Purchases.restorePurchases()) as unknown as SdkCustomerInfo);
    const synced = await syncSubscriptionToSupabase(customerInfo);
    if (customerInfo.isPro) track('subscription_restored');
    return customerInfo.isPro
      ? { success: true, customerInfo, pending: !synced }
      : { success: false, customerInfo, error: 'No active MATCH Pro subscription found for this Apple ID' };
  } catch (e) {
    logger.error('Restore failed', e);
    return { success: false, error: e instanceof Error ? e.message : 'Restore failed' };
  }
}

/** True only when the server has the subscription as the phone does. */
export async function syncSubscriptionToSupabase(info: CustomerInfo): Promise<boolean> {
  try {
    const { error: refreshError } = await supabase.auth.refreshSession();
    if (refreshError) { logger.error('sync-subscription: session refresh failed', refreshError); return false; }
    const { data, error } = await supabase.functions.invoke('sync-subscription', {
      body: { isPro: info.isPro, activeSubscription: info.activeSubscription, expirationDate: info.expirationDate, willRenew: info.willRenew },
    });
    if (error) { logger.error('sync-subscription: edge function returned error', error); return false; }
    // `verified: false`: the server couldn't ask RevenueCat and wrote nothing.
    // `isPro: false`: it asked and found no entitlement. The webhook records it later.
    const res = data as { verified?: boolean; isPro?: boolean } | null;
    return res?.verified !== false && !(info.isPro && res?.isPro === false);
  } catch (e) {
    logger.error('sync-subscription: unexpected exception', e);
    return false;
  }
}

export async function presentCodeRedemptionSheet(): Promise<boolean> {
  if (!ensureConfigured()) return false;
  try { await Purchases.presentCodeRedemptionSheet(); return true; } catch (e) { logger.error('Code redemption sheet failed', e); return false; }
}

export async function managementUrl(): Promise<string | null> {
  return (await getCustomerInfo())?.managementUrl ?? null;
}
