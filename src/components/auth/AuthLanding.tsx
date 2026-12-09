import { useEffect, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { Mic } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { hapticLight } from '@/lib/haptics';
import { useAppleSignIn } from '@/hooks/useAppleSignIn';

/**
 * The first screen a golfer sees. It says what MATCH does and shows it: a
 * spoken round typing itself out and the round MATCH sets up from it.
 * On iPhone, "Continue with Apple" is right here: one tap to an account.
 */

// Real, legal rounds. Each set of chips is what the builder sets up from the sentence.
const DEMOS: { said: string; chips: string[] }[] = [
  { said: 'Me, Jack and Sam at Sonoma. $5 Nassau and $2 skins.', chips: ['Sonoma GC', '3 players', '$5 Nassau', '$2 Skins'] },
  { said: 'Me and Jack vs Jim and Tim, $20 best ball match.', chips: ['2 v 2', 'Best ball', '$20 a man'] },
  { said: 'Vegas with the Saturday group, a quarter a point.', chips: ['Vegas', '4 players', '$0.25 a point'] },
];

const TYPE_MS = 28;
const HOLD_MS = 2600;

function SpokenRoundDemo() {
  const reduceMotion = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [typed, setTyped] = useState(0);
  const demo = DEMOS[index];
  const done = reduceMotion || typed >= demo.said.length;

  useEffect(() => {
    if (reduceMotion) {
      const t = setTimeout(() => setIndex(i => (i + 1) % DEMOS.length), HOLD_MS + 1500);
      return () => clearTimeout(t);
    }
    if (typed < demo.said.length) {
      const t = setTimeout(() => setTyped(n => n + 1), TYPE_MS);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => { setTyped(0); setIndex(i => (i + 1) % DEMOS.length); }, HOLD_MS);
    return () => clearTimeout(t);
  }, [typed, demo.said.length, reduceMotion]);

  return (
    <div
      className="rounded-[24px] bg-white/[0.12] border border-white/20 backdrop-blur-xl p-4 shadow-[0_16px_48px_rgba(0,0,0,0.25)]"
      aria-label={`Example: "${demo.said}" sets up ${demo.chips.join(', ')}`}
      role="img"
    >
      <div className="flex items-start gap-3" aria-hidden="true">
        <div className="w-9 h-9 rounded-full bg-gold flex items-center justify-center shrink-0">
          <Mic className="w-[18px] h-[18px] text-gold-foreground" strokeWidth={2.5} />
        </div>
        <p className="text-[16px] font-semibold text-white leading-snug min-h-[44px] pt-1.5">
          &ldquo;{reduceMotion ? demo.said : demo.said.slice(0, typed)}
          {!done && <span className="inline-block w-[2px] h-[17px] bg-gold align-[-2px] ml-0.5 animate-pulse" />}
          {done && <>&rdquo;</>}
        </p>
      </div>
      <div className="flex flex-wrap gap-1.5 mt-3 min-h-[30px]" aria-hidden="true">
        <AnimatePresence mode="popLayout">
          {done && demo.chips.map((chip, i) => (
            <motion.span
              key={`${index}-${chip}`}
              initial={{ opacity: 0, y: 6, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ delay: reduceMotion ? 0 : i * 0.09, type: 'spring', stiffness: 420, damping: 28 }}
              className="h-[30px] px-3 rounded-full bg-white text-ink text-[13px] font-bold flex items-center"
            >
              {chip}
            </motion.span>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}

const AppleLogo = () => (
  <svg className="w-[19px] h-[19px] -mt-0.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09l.01-.01zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z" />
  </svg>
);

export function AuthLanding({ onOpen }: { onOpen: (mode: 'signup' | 'signin') => void }) {
  const isNativeIOS = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios';
  const apple = useAppleSignIn();
  const spring = { type: 'spring' as const, stiffness: 380, damping: 34 };
  const rise = (delay: number) => ({
    initial: { opacity: 0, y: 14 },
    animate: { opacity: 1, y: 0 },
    transition: { ...spring, delay },
  });

  return (
    <div className="absolute inset-0 z-10 flex flex-col">
      {/* Wordmark */}
      <motion.div {...rise(0.05)} className="pt-safe-content px-6">
        <p className="h-11 flex items-center text-[22px] font-extrabold tracking-[-0.04em] text-white">
          M<span className="text-gold">A</span>TCH
        </p>
      </motion.div>

      <div className="flex-1" />

      {/* What it does */}
      <div className="px-6">
        <motion.h1 {...rise(0.12)} className="text-[40px] leading-[1.02] font-extrabold tracking-[-0.045em] text-white" style={{ textShadow: '0 2px 24px rgba(15,31,23,0.5)' }}>
          Say the game.
          <br />
          <span className="text-gold">We keep score.</span>
        </motion.h1>
        <motion.p {...rise(0.18)} className="text-[16px] leading-snug font-medium text-white/85 mt-3 max-w-[340px]">
          Nassau, skins, Wolf, Vegas and more. Scored live with your group and settled when you walk off 18.
        </motion.p>
        <motion.div {...rise(0.24)} className="mt-5">
          <SpokenRoundDemo />
        </motion.div>
      </div>

      {/* Actions */}
      <div className="px-5 pt-6 flex flex-col gap-2" style={{ paddingBottom: 'max(8px, env(safe-area-inset-bottom, 0px))' }}>
        {isNativeIOS ? (
          <>
            <motion.button
              {...rise(0.3)}
              whileTap={{ scale: 0.97 }}
              onClick={apple.signIn}
              disabled={apple.loading}
              className="w-full h-[58px] rounded-[20px] bg-white text-black font-bold text-[17px] flex items-center justify-center gap-2 shadow-[0_8px_32px_rgba(0,0,0,0.25)] disabled:opacity-60"
            >
              {apple.loading
                ? <div className="w-5 h-5 rounded-full border-2 border-black/20 border-t-black animate-spin" />
                : <><AppleLogo /><span>Continue with Apple</span></>}
            </motion.button>
            <motion.button
              {...rise(0.34)}
              whileTap={{ scale: 0.97 }}
              onClick={() => { hapticLight(); onOpen('signup'); }}
              className="w-full h-14 rounded-[20px] font-semibold text-[16px] text-white bg-white/10 border border-white/20 backdrop-blur-md"
            >
              Sign up with email
            </motion.button>
          </>
        ) : (
          <motion.button
            {...rise(0.3)}
            whileTap={{ scale: 0.97 }}
            onClick={() => { hapticLight(); onOpen('signup'); }}
            className="w-full h-[58px] rounded-[20px] font-bold text-[17px] bg-white text-ink flex items-center justify-center shadow-[0_8px_32px_rgba(0,0,0,0.25)]"
          >
            Create account
          </motion.button>
        )}

        {apple.error && (
          <p role="alert" className="text-center text-[13px] font-semibold text-white bg-loss/80 rounded-xl px-3 py-2">
            {apple.error}
          </p>
        )}

        <motion.p {...rise(0.38)} className="text-center text-[15px] text-white/75">
          Already have an account?{' '}
          <button
            onClick={() => { hapticLight(); onOpen('signin'); }}
            className="h-11 px-1 font-bold text-white underline-offset-2"
          >
            Sign in
          </button>
        </motion.p>

        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.45 }}
          className="text-center text-[12px] leading-relaxed pb-3 text-white/60"
        >
          By continuing you agree to our{' '}
          <a href="/terms-of-service" className="inline-block min-w-11 py-[13px] -my-[13px] px-1 text-center underline underline-offset-2 text-white/85">Terms</a>
          {' '}and{' '}
          <a href="/privacy-policy" className="inline-block min-w-11 py-[13px] -my-[13px] px-1 text-center underline underline-offset-2 text-white/85">Privacy Policy</a>
        </motion.p>
      </div>
    </div>
  );
}
