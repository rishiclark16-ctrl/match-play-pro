import { Card, Text } from '../../ui';
import { font } from '../../theme/tokens';
import { shortDate, type Upcoming } from './feed';
import { Notice, SectionLabel } from './parts';

export function UpcomingTab({ rounds, failed, onRetry }: { rounds: Upcoming[] | null; failed: boolean; onRetry: () => void }) {
  if (!rounds) return failed
    ? <Notice title="Couldn't load upcoming rounds" body="Check your signal." onRetry={onRetry} />
    : <Notice title="Loading…" />;
  if (!rounds.length) return <Notice title="Nothing on the tee sheet" body="Rounds you're invited to show up here." />;
  return (
    <>
      <SectionLabel>Upcoming</SectionLabel>
      {rounds.map((r) => (
        <Card key={r.roundId}>
          <Text variant="label">
            {shortDate(r.teeTime)}{r.teeTime ? ' · ' + new Date(r.teeTime).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : ''}
          </Text>
          <Text style={{ fontFamily: font.bold, fontSize: 17 }}>{r.courseName}</Text>
          <Text variant="caption" muted>{r.participantNames.map((n) => n.split(' ')[0]).join(', ')}</Text>
          <Text variant="caption" muted>{r.creatorName.split(' ')[0]} set it up</Text>
        </Card>
      ))}
    </>
  );
}
