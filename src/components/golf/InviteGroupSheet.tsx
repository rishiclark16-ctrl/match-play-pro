import { useState } from 'react';
import { Check, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { shareInvite } from '@/lib/inviteFriends';
import { buildSeatInviteText } from '@/lib/roundInvite';
import { capture } from '@/lib/posthog';
import { hapticLight } from '@/lib/haptics';

interface Guest { id: string; name: string }

interface InviteGroupSheetProps {
  open: boolean;
  onClose: () => void;
  guests: Guest[];
  hostName?: string | null;
  courseName: string;
  joinCode: string;
  roundId: string;
}

/**
 * "Invite your group": one text per golfer the host added by name. Each text has
 * the App Store link, the round code and the name to pick, so the guest claims
 * their own seat (list_open_seats / claim_guest_seat) instead of staying a name.
 */
export function InviteGroupSheet({ open, onClose, guests, hostName, courseName, joinCode, roundId }: InviteGroupSheetProps) {
  const [sent, setSent] = useState<Record<string, boolean>>({});

  const send = async (guest: Guest) => {
    hapticLight();
    const outcome = await shareInvite(buildSeatInviteText({ guestName: guest.name, hostName, courseName, joinCode }));
    if (outcome === 'shared' || outcome === 'copied') {
      setSent((s) => ({ ...s, [guest.id]: true }));
      capture('round_invite_sent', { round_id: roundId, outcome, guests: guests.length });
      if (outcome === 'copied') toast.success('Invite copied. Paste it in a text.');
    }
  };

  const close = () => {
    capture('round_invite_closed', { round_id: roundId, sent: Object.keys(sent).length, guests: guests.length });
    onClose();
  };

  return (
    <Sheet open={open} onOpenChange={(o) => { if (!o) close(); }}>
      <SheetContent side="bottom" className="rounded-t-[28px] bg-[#FAFAF7] px-5 pb-[max(24px,env(safe-area-inset-bottom))]">
        <SheetHeader className="text-left">
          <SheetTitle className="text-[24px] font-extrabold tracking-[-0.02em] text-[#0F1F17]">Invite your group</SheetTitle>
          <SheetDescription className="text-[15px] text-[#5A6B61]">
            Send each player their own link. They follow their score and the bets live, and see who owes who at the end.
          </SheetDescription>
        </SheetHeader>

        <ul className="mt-5 space-y-2.5" data-testid="invite-group-list">
          {guests.map((g) => (
            <li key={g.id} className="flex items-center gap-3 bg-white border border-[#E7E9E3] rounded-[18px] pl-4 pr-2 py-2">
              <div className="w-10 h-10 rounded-full bg-[#BEF264] text-[#14532D] font-bold flex items-center justify-center flex-shrink-0">
                {g.name.trim().charAt(0).toUpperCase()}
              </div>
              <span className="flex-1 min-w-0 truncate text-[16px] font-semibold text-[#0F1F17]">{g.name}</span>
              <button
                type="button"
                onClick={() => send(g)}
                className={`h-11 min-w-[96px] px-4 rounded-[14px] text-[15px] font-bold flex items-center justify-center gap-1.5 ${sent[g.id] ? 'bg-[#F0F2EC] text-[#14532D]' : 'bg-[#14532D] text-white'}`}
                aria-label={sent[g.id] ? `Invite sent to ${g.name}, send again` : `Send invite to ${g.name}`}
              >
                {sent[g.id] ? <><Check className="w-4 h-4" /> Sent</> : <><Send className="w-4 h-4" /> Invite</>}
              </button>
            </li>
          ))}
        </ul>

        <p className="mt-4 text-[13px] text-[#5A6B61] text-center">
          Round code <span className="font-mono font-bold text-[#0F1F17] tracking-[0.15em]">{joinCode}</span>
        </p>

        <button type="button" onClick={close} className="mt-3 w-full h-12 rounded-[16px] text-[16px] font-bold text-[#0F1F17] bg-white border border-[#E7E9E3]">
          {Object.keys(sent).length ? 'Done' : 'Not now'}
        </button>
      </SheetContent>
    </Sheet>
  );
}
