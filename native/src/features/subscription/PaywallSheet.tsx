/**
 * Paywall sheet. App Review 3.1.2: plan cards with price sit right beside the CTA,
 * plus Restore and Terms / Privacy links. Savings are rounded down.
 */
import { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Button, Sheet, Text } from '../../ui';
import { color, font, radius, touch } from '../../theme/tokens';
import * as purchases from '../../services/purchases';
import type { PurchaseOffering, PurchasePackage } from './model';
import { PRIVACY_URL, PRO_FEATURES, PURCHASE_PENDING_MESSAGE, TERMS_URL, annualSavingsPercent, paywallHeadline } from './model';

// Purchases are iPhone only (services/purchases); Android has no Play products yet.
const CAN_BUY = Platform.OS === 'ios';

interface Props { visible: boolean; feature?: string; onClose: () => void; onUnlocked: () => void; onPending: () => void }

export function PaywallSheet({ visible, feature, onClose, onUnlocked, onPending }: Props) {
  const [offering, setOffering] = useState<PurchaseOffering | null>(null);
  const [loadingOffers, setLoadingOffers] = useState(false);
  const [plan, setPlan] = useState<'annual' | 'monthly'>('annual');
  const [busy, setBusy] = useState<'buy' | 'restore' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setMessage(null);
    setPending(false);
    setLoadingOffers(true);
    purchases.getOfferings().then(setOffering).finally(() => setLoadingOffers(false));
  }, [visible]);

  const head = paywallHeadline(feature);
  const monthly = offering?.monthly;
  const annual = offering?.annual;
  const chosen: PurchasePackage | undefined = plan === 'annual' ? annual ?? monthly : monthly ?? annual;
  const savings = monthly && annual ? annualSavingsPercent(monthly.price, annual.price) : 0;

  const buy = async () => {
    if (!chosen) return;
    setBusy('buy'); setMessage(null);
    const r = await purchases.purchasePackage(chosen.identifier);
    setBusy(null);
    if (r.pending) { setPending(true); onPending(); }
    else if (r.success) onUnlocked();
    else if (!r.cancelled) setMessage(r.error ?? 'Purchase failed');
  };
  const restore = async () => {
    setBusy('restore'); setMessage(null);
    const r = await purchases.restorePurchases();
    setBusy(null);
    if (r.pending) { setPending(true); onPending(); }
    else if (r.success) onUnlocked(); else setMessage(r.error ?? 'Restore failed');
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={head.title}>
      <Text muted>{head.subtitle}</Text>
      <ScrollView style={{ maxHeight: 220 }}>
        {PRO_FEATURES.map((f) => (
          <View key={f.label} style={styles.feature}>
            <Text style={{ color: color.forest, fontFamily: font.bold }}>✓</Text>
            <View style={{ flex: 1 }}>
              <Text>{f.label}</Text>
              <Text variant="caption" muted>Free: {f.free}</Text>
            </View>
          </View>
        ))}
      </ScrollView>

      {!CAN_BUY ? (
        <>
          <Text muted>MATCH Pro can't be bought in the Android app yet. If you already have Pro, sign in with that account.</Text>
          <Button label="Done" onPress={onClose} />
        </>
      ) : (
        <>
          <View style={styles.plans} testID="paywall-plans">
            {annual && <PlanCard selected={plan === 'annual'} onPress={() => setPlan('annual')} title="Yearly"
              price={annual.localizedPrice + ' / year'} badge={savings > 0 ? `Save ${savings}%` : undefined} />}
            {monthly && <PlanCard selected={plan === 'monthly'} onPress={() => setPlan('monthly')} title="Monthly"
              price={monthly.localizedPrice + ' / month'} />}
            {!annual && !monthly && (
              <Text muted>{loadingOffers ? 'Loading plans…' : "Plans can't be loaded right now. Check your connection and try again."}</Text>
            )}
          </View>

          {pending && <Text accessibilityLiveRegion="polite">{PURCHASE_PENDING_MESSAGE}</Text>}
          {message && <Text tone={color.loss} accessibilityLiveRegion="polite">{message}</Text>}
          {pending ? <Button label="Done" onPress={onClose} /> : (
            <Button label={chosen ? `Continue · ${chosen.localizedPrice}` : 'Continue'} onPress={buy}
              disabled={!chosen || busy !== null} loading={busy === 'buy'} />
          )}
          <Text variant="caption" muted style={{ textAlign: 'center' }}>
            Renews automatically until cancelled. Cancel any time in Settings.
          </Text>
        </>
      )}

      <View style={styles.links}>
        {CAN_BUY && <LinkButton label={busy === 'restore' ? 'Restoring…' : 'Restore purchases'} onPress={restore} disabled={busy !== null} />}
        <LinkButton label="Terms of Use" onPress={() => Linking.openURL(TERMS_URL).catch(() => {})} />
        <LinkButton label="Privacy Policy" onPress={() => Linking.openURL(PRIVACY_URL).catch(() => {})} />
      </View>
    </Sheet>
  );
}

function PlanCard({ selected, onPress, title, price, badge }: { selected: boolean; onPress: () => void; title: string; price: string; badge?: string }) {
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ selected }} accessibilityLabel={`${title}, ${price}${badge ? ', ' + badge : ''}`}
      onPress={onPress} style={[styles.plan, selected && styles.planOn]}>
      <Text style={{ fontFamily: font.bold }}>{title}</Text>
      <Text>{price}</Text>
      {badge && <Text variant="label" tone={color.forest}>{badge}</Text>}
    </Pressable>
  );
}

function LinkButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled} style={styles.link}>
      <Text variant="caption" style={{ textDecorationLine: 'underline' }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  feature: { flexDirection: 'row', gap: 10, paddingVertical: 6 },
  plans: { flexDirection: 'row', gap: 10 },
  plan: { flex: 1, minHeight: 72, padding: 12, borderRadius: radius.button, borderWidth: 2, borderColor: color.hairline, backgroundColor: color.surface, gap: 2 },
  planOn: { borderColor: color.forest, backgroundColor: color.limeTint },
  links: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap' },
  link: { minHeight: touch.min, minWidth: touch.min, justifyContent: 'center', paddingHorizontal: 8 },
});
