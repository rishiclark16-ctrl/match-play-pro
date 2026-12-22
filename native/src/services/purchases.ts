/**
 * RevenueCat for the native app, ported from src/services/purchases.ts.
 * App user id = Supabase user id. After a purchase or restore we call the
 * `sync-subscription` edge function, which re-checks the entitlement with
 * RevenueCat server-side (the webhook stays the source of truth).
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
  const listener = (i: unknown) => cb(toCustomerInfo(i as SdkCustomerInfo));
  try { Purchases.addCustomerInfoUpdateListener(listener as never); } catch { return () => {}; }
  return () => { try { Purchases.removeCustomerInfoUpdateListener(listener as never); } catch { /* ignore */ } };
}

export async function purchasePackage(packageIdentifier: string): Promise<PurchaseResult> {
  if (!ensureConfigured()) return { success: false, error: 'Purchases are only available on iPhone' };
  try {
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
    return { success: customerInfo.isPro, customerInfo, error: customerInfo.isPro ? undefined : 'Purchase did not unlock Pro' };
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
    const customerInfo = toCustomerInfo((await Purchases.restorePurchases()) as unknown as SdkCustomerInfo);
    await syncSubscriptionToSupabase(customerInfo);
    if (customerInfo.isPro) track('subscription_restored');
    return customerInfo.isPro
      ? { success: true, customerInfo }
      : { success: false, customerInfo, error: 'No active MATCH Pro subscription found for this Apple ID' };
  } catch (e) {
    logger.error('Restore failed', e);
    return { success: false, error: e instanceof Error ? e.message : 'Restore failed' };
  }
}

export async function syncSubscriptionToSupabase(info: CustomerInfo): Promise<boolean> {
  try {
    const { error: refreshError } = await supabase.auth.refreshSession();
    if (refreshError) { logger.error('sync-subscription: session refresh failed', refreshError); return false; }
    const { error } = await supabase.functions.invoke('sync-subscription', {
      body: { isPro: info.isPro, activeSubscription: info.activeSubscription, expirationDate: info.expirationDate, willRenew: info.willRenew },
    });
    if (error) { logger.error('sync-subscription: edge function returned error', error); return false; }
    return true;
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
