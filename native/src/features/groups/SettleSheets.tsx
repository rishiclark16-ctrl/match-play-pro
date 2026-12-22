/** One player's tab (head to head, round history) and the settle-up sheet. */
import { useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { supabase } from '../../supabase';
import { formatMoney } from '../../engine';
import { Button, Card, Money, Sheet, Text } from '../../ui';
import { color, font } from '../../theme/tokens';
import { shortDate } from '../social/feed';
import { headToHead, payUrl, recordSettlement, type Balance, type Payment, type PayMethod, type Tab } from './ledger';

export function SettleSheet({ groupId, payment, names, onClose, onSettled }: {
  groupId: string; payment: Payment; names: (id: string) => string; onClose: () => void; onSettled: () => void;
}) {
  const [busy, setBusy] = useState<PayMethod | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pay = async (method: PayMethod) => {
    setBusy(method); setError(null);
    const url = payUrl(method, names(payment.to), payment.amount);
    // Nothing is recorded if the payment app can't be opened.
    if (url && !(await Linking.openURL(url).then(() => true, () => false))) {
      setBusy(null);
      setError(`Couldn't open ${method === 'venmo' ? 'Venmo' : 'Cash App'}. Is it installed?`);
      return;
    }
    const ok = await recordSettlement(supabase, groupId, payment, method);
    setBusy(null);
    if (ok) onSettled(); else setError('Settlement failed. Please try again.');
  };
  return (
    <Sheet visible onClose={onClose} title="Settle up">
      <Text testID="settle-summary">{`${names(payment.from)} pays ${names(payment.to)} ${formatMoney(payment.amount, { signed: false })}`}</Text>
      {error && <Text accessibilityRole="alert" tone={color.loss} accessibilityLiveRegion="polite">{error}</Text>}
      <Button testID="settle-venmo" label="Venmo" variant="muted" loading={busy === 'venmo'} disabled={busy !== null} onPress={() => pay('venmo')} />
      <Button testID="settle-cashapp" label="Cash App" variant="muted" loading={busy === 'cashapp'} disabled={busy !== null} onPress={() => pay('cashapp')} />
      <Button testID="settle-cash" label="Mark as paid in cash" variant="forest" loading={busy === 'cash'} disabled={busy !== null} onPress={() => pay('cash')} />
    </Sheet>
  );
}

export function PlayerSheet({ player, tab, onClose, onSettle }: {
  player: Balance; tab: Tab; onClose: () => void; onSettle?: () => void;
}) {
  const others = tab.balances.filter((b) => b.profileId !== player.profileId);
  const rounds = tab.entries.filter((e) => e.profileId === player.profileId).sort((a, b) => b.date.localeCompare(a.date));
  return (
    <Sheet visible onClose={onClose} title={player.name}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10 }}>
        <Money amount={player.net} variant="score" />
        <Text variant="caption" muted>{`${player.rounds} ${player.rounds === 1 ? 'round' : 'rounds'} played`}</Text>
      </View>
      <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ gap: 8 }}>
        {others.length > 0 && (
          <Card testID="player-h2h">
            <Text variant="label">Head to head</Text>
            {others.map((o) => {
              const h = headToHead(tab.entries, player.profileId, o.profileId);
              return (
                <View key={o.profileId} accessible style={{ flexDirection: 'row', alignItems: 'center', minHeight: 40, gap: 8 }}>
                  <Text style={{ flex: 1 }} numberOfLines={1}>{o.name}</Text>
                  <Text variant="caption" muted>{`${h.wins}W – ${h.losses}L`}</Text>
                  <Money amount={h.net} />
                </View>
              );
            })}
          </Card>
        )}
        {rounds.map((e) => {
          const games = Object.entries(e.games).filter(([, v]) => v !== 0).map(([g, v]) => `${g}: ${formatMoney(v)}`).join(' · ');
          return (
            <Card key={e.id}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Text style={{ flex: 1, fontFamily: font.bold }} numberOfLines={1}>{e.courseName ?? 'Round'}</Text>
                <Money amount={e.amount} />
              </View>
              <Text variant="caption" muted>{[shortDate(e.date), games].filter(Boolean).join(' · ')}</Text>
            </Card>
          );
        })}
      </ScrollView>
      {onSettle && <Button testID="player-settle" label={`Settle up · ${formatMoney(Math.abs(player.net), { signed: false })}`} variant="primary" onPress={onSettle} />}
    </Sheet>
  );
}
