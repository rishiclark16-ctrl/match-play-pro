import { useState } from 'react';
import { useRouter } from 'expo-router';
import { Button, Card, Text } from '../../ui';
import { ScheduleSheet } from '../round-social/ScheduleSheet';
import type { Invitee } from '../round-social/schedule';
import { color, font } from '../../theme/tokens';
import { shortDate, type Upcoming } from './feed';
import { Notice, SectionLabel } from './parts';

export function UpcomingTab({ rounds, failed, onRetry, userId, friends }: {
  rounds: Upcoming[] | null; failed: boolean; onRetry: () => void; userId: string; friends: Invitee[];
}) {
  const router = useRouter();
  const [scheduling, setScheduling] = useState(false);
  const schedule = (
    <>
      <Button testID="schedule-round" label="Schedule a round" variant="forest" onPress={() => setScheduling(true)} />
      {scheduling ? <ScheduleSheet me={userId} friends={friends} onClose={() => setScheduling(false)} onScheduled={onRetry} /> : null}
    </>
  );
  if (!rounds) return failed
    ? <Notice title="Couldn't load upcoming rounds" body="Check your signal." onRetry={onRetry} />
    : <Notice title="Loading…" />;
  if (!rounds.length) {
    return <>{schedule}<Notice title="Nothing on the tee sheet" body="Schedule a round to lock in the time and invite the group." /></>;
  }
  return (
    <>
      {schedule}
      <SectionLabel>Upcoming</SectionLabel>
      {rounds.map((r, n) => (
        <Card key={r.roundId} testID={`upcoming-${n}`} accessibilityLabel={`${r.courseName}, ${shortDate(r.teeTime)}, ${r.participantNames.map((n) => n.split(' ')[0]).join(', ')}. Open chat`}
          onPress={() => router.push(`/round/${r.roundId}/chat` as never)}>
          <Text variant="label">
            {shortDate(r.teeTime)}{r.teeTime ? ' · ' + new Date(r.teeTime).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : ''}
          </Text>
          <Text style={{ fontFamily: font.bold, fontSize: 17 }}>{r.courseName}</Text>
          <Text variant="caption" muted>{r.participantNames.map((n) => n.split(' ')[0]).join(', ')}</Text>
          <Text variant="caption" muted>{r.creatorName.split(' ')[0]} set it up</Text>
          <Text variant="label" tone={color.forest}>Round chat ›</Text>
        </Card>
      ))}
    </>
  );
}
