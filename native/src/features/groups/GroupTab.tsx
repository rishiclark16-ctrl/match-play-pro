/** The group's running tab: where you stand, settle up, and the rounds (web GroupLedgerView). */
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { supabase } from '../../supabase';
import { formatMoney } from '../../engine';
import { Button, Card, HeroCard, HeroTile, Money, Text } from '../../ui';
import { color, font, touch } from '../../theme/tokens';
import { shortDate } from '../social/feed';
import { useLoad } from '../social/hooks';
import { Action, Notice, SectionLabel } from '../social/parts';
import { loadTab, minimumSettlements, recordSettlement, type Balance, type Payment } from './ledger';
import { PlayerSheet, SettleSheet } from './SettleSheets';

export function GroupTab({ groupId, groupName, userId }: { groupId: string; groupName: string; userId: string }) {
  const tab = useLoad(groupId, () => loadTab(supabase, groupId));
  const [player, setPlayer] = useState<Balance | null>(null);
  const [payment, setPayment] = useState<Payment | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const data = tab.data;
  if (!data) return (
    <>
      <SectionLabel>Running tab</SectionLabel>
      {tab.failed ? <Notice title="Couldn't load the tab" body="Check your signal." onRetry={tab.reload} /> : <Notice title="Loading…" />}
    </>
  );
  const { balances } = data;
  const plan = minimumSettlements(balances);
  const name = (id: string) => (id === userId ? 'You' : balances.find((b) => b.profileId === id)?.name ?? 'Unknown');
  const mine = balances.find((b) => b.profileId === userId)?.net ?? 0;
  const pot = data.entries.filter((e) => e.amount > 0).reduce((sum, e) => sum + e.amount, 0);
  const owing = balances.filter((b) => b.net < 0);

  const settleAll = async () => {
    setBusy(true); setError(null);
    let ok = true;
    for (const p of plan) if (!(ok = await recordSettlement(supabase, groupId, p, 'cash'))) break;
    await tab.reload();
    setBusy(false); setConfirming(false);
    if (!ok) return setError('Failed to settle. Try again.');
    const others = balances.map((b) => b.profileId).filter((id) => id !== userId);
    if (others.length) supabase.functions.invoke('send-push', {
      body: { profileIds: others, title: 'All square ⛳', body: `${groupName} tab is settled. For now.`, data: { route: '/groups' }, type: 'tabSettled' },
    }).catch(() => undefined);
  };
  const paymentFor = (id: string) => plan.find((p) => p.from === id) ?? null;

  return (
    <>
      {balances.length > 0 && (
        <HeroCard>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <HeroTile lime style={{ flex: 1.3 }}>
              <Text variant="label" tone={color.forest}>Your tab</Text>
              <Text testID="group-your-tab" variant="score" tone={mine < 0 ? color.loss : color.forest} numberOfLines={1} adjustsFontSizeToFit>
                {Math.abs(mine) < 0.005 ? 'Even' : formatMoney(mine)}
              </Text>
            </HeroTile>
            <HeroTile style={{ flex: 1 }}>
              <Text variant="label" tone={color.onForestMuted}>Rounds</Text>
              <Text variant="score" tone={color.onForest}>{`${data.history.length}`}</Text>
            </HeroTile>
            <HeroTile style={{ flex: 1 }}>
              <Text variant="label" tone={color.onForestMuted}>Total pot</Text>
              <Text variant="score" tone={color.onForest} numberOfLines={1} adjustsFontSizeToFit>{`$${pot.toFixed(0)}`}</Text>
            </HeroTile>
          </View>
        </HeroCard>
      )}

      {owing.length > 0 && !confirming && (
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Text>Settle up all</Text>
            <Text variant="caption" muted numberOfLines={1}>{`${owing.map((b) => b.name.split(' ')[0]).join(', ')} owe${owing.length === 1 ? 's' : ''}`}</Text>
          </View>
          <Action testID="group-settle-all" label="Settle all" onPress={() => setConfirming(true)} />
        </Card>
      )}
      {confirming && (
        <Card style={{ gap: 8 }}>
          <Text accessibilityRole="header" style={{ fontFamily: font.bold }}>Settle all debts?</Text>
          <Text variant="caption" muted>This records these payments and zeroes every balance.</Text>
          {plan.map((p, i) => <Text key={i} variant="caption">{`${name(p.from)} → ${name(p.to)} ${formatMoney(p.amount, { signed: false })}`}</Text>)}
          <Button testID="group-settle-all-confirm" label="Settle all" variant="forest" loading={busy} onPress={settleAll} />
          <Button label="Cancel" variant="muted" disabled={busy} onPress={() => setConfirming(false)} />
        </Card>
      )}
      {error && <Text accessibilityRole="alert" tone={color.loss} accessibilityLiveRegion="polite">{error}</Text>}

      <SectionLabel>Running tab</SectionLabel>
      {balances.length === 0 ? <Notice title="Nothing on the tab" body="Finish a round and tap “Add to group tab” to start one." />
        : balances.map((b, n) => (
          <Card key={b.profileId} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Pressable testID={`tab-player-${n}`} accessibilityRole="button" onPress={() => setPlayer(b)}
              accessibilityLabel={`${name(b.profileId)}, ${b.net > 0.005 ? `up ${formatMoney(b.net, { signed: false })}` : b.net < -0.005 ? `owes ${formatMoney(-b.net, { signed: false })}` : 'all even'}`}
              style={({ pressed }) => [{ flex: 1, minHeight: touch.min, flexDirection: 'row', alignItems: 'center', gap: 10 }, pressed && { opacity: 0.6 }]}>
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1}>{name(b.profileId)}</Text>
                <Text variant="caption" muted>
                  {b.net > 0.005 ? `up ${formatMoney(b.net, { signed: false })}` : b.net < -0.005 ? `owes ${formatMoney(-b.net, { signed: false })}` : 'all even'}
                </Text>
              </View>
              <Money amount={b.net} />
            </Pressable>
            {paymentFor(b.profileId) && <Action testID={`tab-settle-${n}`} label="Settle" accessibilityLabel={`Settle ${name(b.profileId)}'s tab`} onPress={() => setPayment(paymentFor(b.profileId))} />}
          </Card>
        ))}
      {balances.length > 0 && owing.length === 0 && <Notice title="All square" body="Everyone's balance is zeroed out." />}

      {data.history.length > 0 && <SectionLabel>Rounds</SectionLabel>}
      {data.history.slice(0, 6).map((r) => (
        <Card key={r.roundId} style={{ gap: 4 }}>
          <Text style={{ fontFamily: font.bold }}>{r.courseName}</Text>
          <Text variant="caption" muted>{shortDate(r.date)}</Text>
          {r.lines.map((l, i) => (
            <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text variant="caption">{l.name}</Text>
              <Money amount={l.amount} />
            </View>
          ))}
        </Card>
      ))}

      {player && <PlayerSheet player={player} tab={data} onClose={() => setPlayer(null)}
        onSettle={paymentFor(player.profileId) && player.profileId !== userId ? () => { setPayment(paymentFor(player.profileId)); setPlayer(null); } : undefined} />}
      {payment && <SettleSheet groupId={groupId} payment={payment} names={name} onClose={() => setPayment(null)}
        onSettled={() => { setPayment(null); tab.reload(); }} />}
    </>
  );
}
