/**
 * Onboarding and tutorials show once per person, ever. Port of
 * src/lib/tutorialsSeen.ts (keep in step), with the phone's record in AsyncStorage
 * instead of localStorage. Pure: storage and the RPC are injected (see seen.ts).
 * The legacy web-only keys aren't read: they never existed on the native app.
 */
export type TutorialKey = 'app' | 'scorecard' | 'ai_builder';

export const SEEN_KEY = 'match-tutorials-seen';
export const ONBOARDED_KEY = 'match-onboarded';

export interface KeyValue {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<unknown>;
}

export interface SeenProfile { id: string; has_onboarded?: boolean | null; tutorials_seen?: string[] | null }

/**
 * Whether to send this person to onboarding: only when the profile says they
 * haven't finished it and this phone has never seen them finish it.
 */
export function needsOnboarding(profile: SeenProfile, onboardedOnDevice: boolean): boolean {
  return profile.has_onboarded === false && !onboardedOnDevice;
}

export function createSeenStore(storage: KeyValue, rpc: (key: TutorialKey) => Promise<unknown>) {
  const listeners = new Set<(userId: string) => void>();
  let chain: Promise<unknown> = Promise.resolve();

  const readList = async (key: string): Promise<string[]> => {
    try {
      const parsed = JSON.parse((await storage.getItem(key)) ?? '[]');
      return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
    } catch { return []; }
  };
  /** Serialised so two writes can't lose one. */
  const add = (key: string, values: string[]): Promise<void> => {
    const next = chain.then(async () => {
      try {
        await storage.setItem(key, JSON.stringify(Array.from(new Set([...(await readList(key)), ...values]))));
      } catch { /* storage unavailable: the profile still records it */ }
    });
    chain = next.catch(() => {});
    return next;
  };

  const hasOnboardedOnDevice = async (userId: string) => (await readList(ONBOARDED_KEY)).includes(userId);
  const markOnboardedOnDevice = async (userId: string) => {
    await add(ONBOARDED_KEY, [userId]);
    listeners.forEach(l => l(userId));
  };

  return {
    hasOnboardedOnDevice,
    markOnboardedOnDevice,
    /** Told when this phone records someone as onboarded. */
    onOnboarded(listener: (userId: string) => void): () => void {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    hasSeenTutorial: async (key: TutorialKey) => (await readList(SEEN_KEY)).includes(key),
    /** Closing or skipping a tutorial counts. Recorded on this phone and the profile. */
    async markTutorialSeen(key: TutorialKey) {
      await add(SEEN_KEY, [key]);
      try { await rpc(key); } catch { /* offline: this phone still remembers */ }
    },
    /** Copies what the profile says onto this phone (call when the profile loads). */
    async syncSeenFromProfile(profile: SeenProfile) {
      if (profile.tutorials_seen?.length) await add(SEEN_KEY, profile.tutorials_seen);
      if (profile.has_onboarded) await add(ONBOARDED_KEY, [profile.id]);
    },
  };
}
