/**
 * Native subscription state + paywall opener.
 * Pro = RevenueCat Pro entitlement on this phone OR profiles.subscription_tier = 'pro'.
 * Mount <SubscriptionProvider> inside <AuthProvider> (root layout). It renders the paywall itself,
 * so any screen can call usePaywall().open('Nassau').
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../data';
import { supabase } from '../../supabase';
import * as purchases from '../../services/purchases';
import { limitsFor, resolveIsPro, type TierLimits } from './model';
import { PaywallSheet } from './PaywallSheet';

export interface SubscriptionState {
  loading: boolean;
  isPro: boolean;
  limits: TierLimits;
  refresh: () => Promise<void>;
}
interface PaywallApi { open: (feature?: string) => void; close: () => void; visible: boolean }

const SubCtx = createContext<SubscriptionState | null>(null);
const PaywallCtx = createContext<PaywallApi | null>(null);

export function SubscriptionProvider({ children }: { children: React.ReactNode }) {
  const { status, userId } = useAuth();
  const [rcPro, setRcPro] = useState<boolean | null>(null);
  const [tier, setTier] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [paywall, setPaywall] = useState<{ visible: boolean; feature?: string }>({ visible: false });

  const refresh = useCallback(async () => {
    if (!userId) { setRcPro(null); setTier(null); return; }
    const [info, profile] = await Promise.all([
      purchases.getCustomerInfo(),
      supabase.from('profiles').select('subscription_tier').eq('id', userId).maybeSingle().then((r) => r, () => ({ data: null })),
    ]);
    setRcPro(info ? info.isPro : null);
    setTier((profile.data as { subscription_tier?: string } | null)?.subscription_tier ?? null);
  }, [userId]);

  useEffect(() => {
    if (status === 'loading') return; // don't report "not Pro" before auth finishes (P3.27 bug)
    let live = true;
    setLoading(true);
    purchases.identify(userId).then(() => refresh()).finally(() => { if (live) setLoading(false); });
    const off = purchases.onCustomerInfo((i) => setRcPro(i.isPro));
    return () => { live = false; off(); };
  }, [status, userId, refresh]);

  const isPro = resolveIsPro(rcPro, tier);
  const sub = useMemo<SubscriptionState>(() => ({ loading: loading || status === 'loading', isPro, limits: limitsFor(isPro), refresh }),
    [loading, status, isPro, refresh]);
  const api = useMemo<PaywallApi>(() => ({
    visible: paywall.visible,
    open: (feature) => setPaywall({ visible: true, feature }),
    close: () => setPaywall({ visible: false }),
  }), [paywall.visible]);

  return (
    <SubCtx.Provider value={sub}>
      <PaywallCtx.Provider value={api}>
        {children}
        <PaywallSheet visible={paywall.visible} feature={paywall.feature} onClose={api.close}
          onUnlocked={() => { setRcPro(true); refresh(); api.close(); }} onPending={refresh} />
      </PaywallCtx.Provider>
    </SubCtx.Provider>
  );
}

const FREE: SubscriptionState = { loading: false, isPro: false, limits: limitsFor(false), refresh: async () => {} };

/** Subscription state. Outside a provider it reads as free (never throws). */
export function useSubscription(): SubscriptionState { return useContext(SubCtx) ?? FREE; }

/** Open the paywall from anywhere: `usePaywall().open('Nassau')`. */
export function usePaywall(): PaywallApi {
  return useContext(PaywallCtx) ?? { visible: false, open: () => {}, close: () => {} };
}
