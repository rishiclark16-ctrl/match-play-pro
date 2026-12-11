import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Eye, Loader2, ArrowLeft, ScanLine, UserCheck } from 'lucide-react';
import { capture } from '@/lib/posthog';
import { Input } from '@/components/ui/input';
import { QRCodeScanner } from '@/components/friends/QRCodeScanner';
import { useJoinRound } from '@/hooks/useJoinRound';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { hapticLight, hapticSuccess, hapticError } from '@/lib/haptics';
import { toast } from 'sonner';

export default function JoinRound() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const { joinRound, loading, error, clearError } = useJoinRound();

  const codeFromUrl = searchParams.get('code') || '';
  const [joinCode, setJoinCode] = useState(codeFromUrl.toUpperCase());
  const [joining, setJoining] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  // Guests the host added by name: pick yours to play, or just watch.
  const [seats, setSeats] = useState<{ round_id: string; player_id: string; name: string }[] | null>(null);
  const [claiming, setClaiming] = useState<string | null>(null);

  // Auto-join if code is in URL — one-shot on mount only.
  // codeFromUrl/handleWatchLive are intentionally omitted: re-running on
  // change would double-fire joins as the page re-renders.
  useEffect(() => {
    if (codeFromUrl && codeFromUrl.length === 6) {
      handleWatchLive();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const watch = async (roundId: string) => {
    if (!user) return;
    try {
      await supabase.from('round_spectators').upsert({ round_id: roundId, profile_id: user.id }, { onConflict: 'round_id,profile_id' });
      toast.success('Joined as spectator');
    } catch {
      /* still let them watch */
    }
    hapticSuccess();
    navigate(`/round/${roundId}?spectator=true`);
  };

  const handleWatchLive = async () => {
    if (joinCode.length !== 6) return;

    setJoining(true);
    hapticLight();

    const round = await joinRound(joinCode.trim());

    if (round && user) {
      const { data: open } = await supabase.rpc('list_open_seats', { code: joinCode.trim() });
      if (open && open.length > 0) {
        setSeats(open);
        hapticSuccess();
      } else {
        await watch(round.id);
      }
    } else {
      hapticError();
    }

    setJoining(false);
  };

  const claimSeat = async (seat: { round_id: string; player_id: string; name: string }) => {
    setClaiming(seat.player_id);
    hapticLight();
    const { data: roundId, error: claimError } = await supabase.rpc('claim_guest_seat', { code: joinCode.trim(), seat: seat.player_id });
    setClaiming(null);
    if (claimError || !roundId) {
      hapticError();
      toast.error('Someone already took that spot. Pick again.');
      const { data: open } = await supabase.rpc('list_open_seats', { code: joinCode.trim() });
      setSeats(open && open.length ? open : null);
      return;
    }
    hapticSuccess();
    capture('round_seat_claimed', { round_id: roundId });
    toast.success(`You're in, ${seat.name.split(' ')[0]}`);
    navigate(`/round/${roundId}`);
  };

  return (
    <div className="h-screen flex flex-col bg-[#FAFAF7]">
      {/* Header */}
      <header className="flex-shrink-0 px-3.5 pt-safe-content pb-2">
        <div className="flex items-center gap-3">
          <motion.button
            whileTap={{ scale: 0.9 }}
            onClick={() => navigate('/')}
            className="w-11 h-11 rounded-[14px] bg-white border border-[#E7E9E3] flex items-center justify-center"
            aria-label="Back"
          >
            <ArrowLeft className="w-5 h-5 text-[#0F1F17]" />
          </motion.button>
          <div>
            <p className="text-[12px] font-medium text-[#5A6B61] leading-tight">MATCH Golf</p>
            <h1 className="text-[26px] font-extrabold tracking-[-0.02em] text-[#0F1F17] leading-tight">Join a round</h1>
          </div>
        </div>
      </header>

      {/* Content */}
      {seats ? (
        <main className="flex-1 overflow-y-auto flex items-center justify-center px-5">
          <div className="w-full max-w-sm" data-testid="seat-picker">
            <div className="text-center mb-6">
              <div className="w-16 h-16 rounded-[20px] bg-[#14532D] flex items-center justify-center mx-auto mb-4">
                <UserCheck className="w-7 h-7 text-[#BEF264]" />
              </div>
              <h2 className="text-[26px] font-extrabold tracking-[-0.02em] text-[#0F1F17] mb-2">Which one are you?</h2>
              <p className="text-[14px] text-[#5A6B61]">Pick your name to follow your score and the bets.</p>
            </div>
            <div className="space-y-2.5">
              {seats.map((seat) => (
                <button
                  key={seat.player_id}
                  type="button"
                  disabled={!!claiming}
                  onClick={() => claimSeat(seat)}
                  className="w-full h-[60px] bg-white border border-[#E7E9E3] rounded-[20px] px-4 flex items-center gap-3 text-left disabled:opacity-60"
                >
                  <span className="w-10 h-10 rounded-full bg-[#BEF264] text-[#14532D] font-bold flex items-center justify-center">{seat.name.trim().charAt(0).toUpperCase()}</span>
                  <span className="flex-1 text-[17px] font-bold text-[#0F1F17] truncate">{seat.name}</span>
                  {claiming === seat.player_id && <Loader2 className="w-5 h-5 animate-spin text-[#14532D]" />}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => watch(seats[0].round_id)}
              className="mt-4 w-full h-12 rounded-[16px] text-[15px] font-bold text-[#5A6B61] flex items-center justify-center gap-2"
            >
              <Eye className="w-4 h-4" /> I'm not playing, just watch
            </button>
          </div>
        </main>
      ) : (
      <main className="flex-1 overflow-y-auto flex items-center justify-center px-5">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 300, damping: 28 }}
          className="w-full max-w-sm"
        >
          {/* Icon + title */}
          <div className="text-center mb-8">
            <div className="w-16 h-16 rounded-[20px] bg-[#14532D] flex items-center justify-center mx-auto mb-4">
              <Eye className="w-7 h-7 text-[#BEF264]" />
            </div>
            <h2 className="text-[26px] font-extrabold tracking-[-0.02em] text-[#0F1F17] mb-2">Join a round</h2>
            <p className="text-[14px] text-[#5A6B61]">
              Enter the round code to take your spot or watch live
            </p>
          </div>

          {/* Code Input */}
          <div className="space-y-3">
            <div className="relative">
              <Input
                placeholder="XXXXXX"
                value={joinCode}
                onChange={(e) => {
                  setJoinCode(e.target.value.toUpperCase());
                  clearError();
                }}
                maxLength={6}
                className="h-16 text-center text-[26px] font-bold tracking-[0.3em] rounded-[20px] bg-white border border-[#E7E9E3] text-[#0F1F17] tabular-nums pr-14"
              />
              <motion.button
                whileTap={{ scale: 0.9 }}
                type="button"
                onClick={() => setShowScanner(true)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-11 h-11 rounded-[14px] bg-[#F0F2EC] flex items-center justify-center"
                aria-label="Scan QR code"
              >
                <ScanLine className="w-5 h-5 text-[#0F1F17]" />
              </motion.button>
            </div>

            {error && (
              <p className="text-[#B42318] text-sm font-medium text-center">{error}</p>
            )}

            <motion.button
              whileTap={{ scale: 0.97 }}
              onClick={handleWatchLive}
              disabled={joinCode.length !== 6 || loading || joining}
              className="w-full bg-[#0F1F17] text-white rounded-[20px] h-[60px] font-bold text-[17px] flex items-center justify-center gap-2 disabled:opacity-40"
            >
              {(loading || joining) ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Joining...
                </>
              ) : (
                <>
                  Continue
                </>
              )}
            </motion.button>
          </div>

          {/* Info */}
          <p className="text-[13px] text-[#5A6B61] text-center mt-6">
            You'll see scores update in real-time as the scorekeeper enters them
          </p>
        </motion.div>
      </main>
      )}

      {/* QR Scanner */}
      <QRCodeScanner
        open={showScanner}
        onClose={() => setShowScanner(false)}
        onScan={(code) => {
          setJoinCode(code.toUpperCase());
          setShowScanner(false);
          hapticSuccess();
        }}
      />
    </div>
  );
}
