import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Capacitor } from '@capacitor/core';
import { useOffline } from '@/contexts/OfflineContext';

/**
 * OfflineBanner — slides in at the top of the screen when the user is offline
 * or when back online and actively syncing. Disappears once fully synced.
 *
 * - On native iOS: shown whenever offline (consistent with app experience)
 * - On web: shown whenever offline
 * - When back online and syncing: brief green "Back online · Syncing…" banner
 * - When synced: banner disappears automatically
 */
export function OfflineBanner() {
  const { isOnline, isSyncing, pendingCount } = useOffline();
  const isNative = Capacitor.isNativePlatform();

  // Track whether we were previously offline so we can briefly show the
  // "Back online" banner before it disappears.
  const [wasOffline, setWasOffline] = useState(false);

  useEffect(() => {
    if (!isOnline) {
      setWasOffline(true);
    }
  }, [isOnline]);

  // Once back online and done syncing, clear the wasOffline flag after a short delay
  useEffect(() => {
    if (isOnline && !isSyncing && wasOffline) {
      const timer = setTimeout(() => setWasOffline(false), 2000);
      return () => clearTimeout(timer);
    }
  }, [isOnline, isSyncing, wasOffline]);

  // Determine visibility and message
  const showOffline = !isOnline && (isNative || true); // always show when offline
  const showSyncing = isOnline && (isSyncing || wasOffline) && (isNative || true);
  const isVisible = showOffline || showSyncing;

  const isAmber = !isOnline;
  const message = isAmber
    ? `No connection${pendingCount > 0 ? ` · ${pendingCount} score${pendingCount !== 1 ? 's' : ''} queued` : ''}`
    : `Back online · Syncing…`;

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          key="offline-banner"
          initial={{ y: '-100%', opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: '-100%', opacity: 0 }}
          transition={{ type: 'spring', stiffness: 400, damping: 30 }}
          className={[
            'fixed top-0 inset-x-0 z-50 select-none',
            isAmber
              ? 'bg-ink text-white'
              : 'bg-primary text-primary-foreground',
          ].join(' ')}
          // The bar's colour runs up behind the Dynamic Island; the text sits below it.
          style={{ paddingTop: 'var(--safe-top)' }}
          aria-live="polite"
          role="status"
          data-testid="offline-banner"
        >
          <div className="h-9 flex items-center justify-center gap-2 text-[13px] font-semibold">
            <span
              aria-hidden
              className={isAmber ? 'w-2 h-2 rounded-full bg-warning' : 'w-2 h-2 rounded-full bg-gold animate-pulse'}
            />
            {message}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
