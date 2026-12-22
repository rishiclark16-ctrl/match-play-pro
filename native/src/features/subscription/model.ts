/**
 * Pure subscription pieces for the native app (no React Native imports, so bun tests run them).
 *
 * TIER_LIMITS and PRO_FEATURES are copies: the web versions live in
 * src/hooks/useSubscription.ts (imports @capacitor/core) and
 * src/components/subscription/paywallCopy.ts (imports lucide-react), neither loadable here.
 * Keep them in step. annualSavingsPercent and paywallHeadline are copied for the same reason.
 */
import type { PropBetType } from '@/types/betting';

export const ENTITLEMENT_ID = 'Pro';
export const REVENUECAT_IOS_KEY = 'appl_xWFDfdKOsXHuszaTSfFxLzPiJGt'; // public SDK key
export const TERMS_URL = 'https://matchgolf.info/terms';
export const PRIVACY_URL = 'https://matchgolf.info/privacy';

export type SubscriptionTier = 'free' | 'pro';
export type GameType = 'stroke' | 'match' | 'skins' | 'nassau' | 'wolf' | 'bestball' | 'stableford' | 'vegas' | 'nines' | 'defender' | 'sixes' | 'quota' | 'rabbit';

export const TIER_LIMITS = {
  free: {
    maxPlayers: 4, maxFriends: 4, maxGroups: 1,
    availableGames: ['stroke', 'match', 'skins'] as GameType[],
    skinsCarryover: false,
    availablePropBets: ['ctp', 'longest_drive'] as PropBetType[],
    hasFullStats: false, hasSettlementTracking: false, hasRoundExport: false,
  },
  pro: {
    maxPlayers: 8, maxFriends: Infinity, maxGroups: Infinity,
    availableGames: ['stroke', 'match', 'skins', 'nassau', 'wolf', 'bestball', 'stableford', 'vegas', 'nines', 'defender', 'sixes', 'quota', 'rabbit'] as GameType[],
    skinsCarryover: true,
    availablePropBets: ['ctp', 'longest_drive', 'greenie', 'sandie', 'barkie', 'polie', 'arnie', 'ferret', 'snake', 'custom'] as PropBetType[],
    hasFullStats: true, hasSettlementTracking: true, hasRoundExport: true,
  },
} as const;
export type TierLimits = typeof TIER_LIMITS.free | typeof TIER_LIMITS.pro;

export const PRO_FEATURES = [
  { label: 'AI Game Builder: describe any game and MATCH sets it up', free: '1 saved format' },
  { label: 'Nassau, Wolf, Vegas, Stableford, Best Ball and 5 more', free: 'Stroke, Match and Skins' },
  { label: 'Up to 8 players, unlimited friends and groups', free: '4 players, 4 friends, 1 group' },
  { label: 'All prop bets and skins carryover', free: 'Closest to the pin, longest drive' },
  { label: 'Full stats and settlement tracking', free: 'Basic stats' },
];

export function paywallHeadline(feature?: string): { title: string; subtitle: string } {
  if (!feature || feature === 'Pro') return { title: 'Unlock the full experience', subtitle: 'Every game your group plays, every player, every dollar tracked.' };
  if (/house game|format/i.test(feature)) return { title: 'Build any game with AI', subtitle: "Describe your group's game in plain English. MATCH turns it into rules and keeps score." };
  if (/friend|group|player/i.test(feature)) return { title: 'Bring the whole crew', subtitle: 'Up to 8 players a round, unlimited friends and groups.' };
  return { title: 'Play ' + feature + ' with MATCH Pro', subtitle: 'Unlock every betting game and let MATCH handle the math.' };
}

/** Percent saved by paying yearly vs 12 months of monthly. Rounded down so it never overstates. */
export function annualSavingsPercent(monthly: number, annual: number): number {
  if (!(monthly > 0) || !(annual > 0)) return 0;
  return Math.max(0, Math.floor((1 - annual / (monthly * 12)) * 100));
}

export interface PurchasePackage {
  identifier: string; productId: string; localizedPrice: string; price: number; currencyCode: string;
}
export interface PurchaseOffering {
  identifier: string; availablePackages: PurchasePackage[]; monthly?: PurchasePackage; annual?: PurchasePackage;
}
export interface CustomerInfo {
  isPro: boolean; activeSubscription: string | null; expirationDate: string | null; willRenew: boolean; managementUrl: string | null;
}
/** `pending`: Apple says Pro but our server hasn't recorded it yet (the webhook will). */
export interface PurchaseResult { success: boolean; pending?: boolean; cancelled?: boolean; customerInfo?: CustomerInfo; error?: string }
export const PURCHASE_PENDING_MESSAGE = 'Your purchase is being confirmed. This usually takes a few seconds.';

/** Minimal shapes of the SDK objects we read (structural, so tests need no SDK). */
export interface SdkPackage { identifier: string; packageType?: string; product: { identifier: string; priceString: string; price: number; currencyCode: string } }
export interface SdkOffering { identifier: string; availablePackages: SdkPackage[]; monthly?: SdkPackage | null; annual?: SdkPackage | null }
export interface SdkEntitlement { isActive: boolean; productIdentifier: string; expirationDate: string | null; willRenew: boolean }
export interface SdkCustomerInfo { entitlements: { active: Record<string, SdkEntitlement | undefined> }; managementURL: string | null }

export function toPackage(p: SdkPackage): PurchasePackage {
  return { identifier: p.identifier, productId: p.product.identifier, localizedPrice: p.product.priceString, price: p.product.price, currencyCode: p.product.currencyCode };
}

export function toOffering(o: SdkOffering | null | undefined): PurchaseOffering | null {
  if (!o || !o.availablePackages?.length) return null;
  const find = (t: string) => o.availablePackages.find((p) => p.packageType === t);
  const monthly = o.monthly ?? find('MONTHLY');
  const annual = o.annual ?? find('ANNUAL');
  return {
    identifier: o.identifier,
    availablePackages: o.availablePackages.map(toPackage),
    monthly: monthly ? toPackage(monthly) : undefined,
    annual: annual ? toPackage(annual) : undefined,
  };
}

export function toCustomerInfo(info: SdkCustomerInfo): CustomerInfo {
  const pro = info.entitlements.active[ENTITLEMENT_ID];
  return {
    isPro: !!pro?.isActive,
    activeSubscription: pro?.productIdentifier ?? null,
    expirationDate: pro?.expirationDate ?? null,
    willRenew: pro?.willRenew ?? false,
    managementUrl: info.managementURL ?? null,
  };
}

/** Pro if RevenueCat says so on this phone, or the profile says so (webhook is the source of truth). */
export function resolveIsPro(rcPro: boolean | null, profileTier: string | null | undefined): boolean {
  return rcPro === true || profileTier === 'pro';
}

export function limitsFor(isPro: boolean): TierLimits {
  return isPro ? TIER_LIMITS.pro : TIER_LIMITS.free;
}

/** Message for a failed purchase; null when the golfer just cancelled. */
export function purchaseErrorMessage(e: unknown): string | null {
  const err = e as { userCancelled?: boolean; message?: string } | null;
  if (err?.userCancelled) return null;
  return err?.message || 'Purchase failed';
}
