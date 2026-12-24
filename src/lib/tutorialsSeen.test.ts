import { describe, it, expect, beforeEach } from 'vitest';
import {
  hasSeenTutorial,
  markTutorialSeen,
  needsOnboarding,
  onSeenKnown,
  markOnboardedOnDevice,
  syncSeenFromProfile,
} from './tutorialsSeen';

describe('tutorialsSeen', () => {
  beforeEach(() => localStorage.clear());

  // First in the file: once a profile has loaded, the answer is known for good.
  it('a tour waits for the profile, so a reinstall does not replay it', () => {
    let opened = 0;
    const cancelled = onSeenKnown(() => { opened += 100; });
    cancelled();
    onSeenKnown(() => { if (!hasSeenTutorial('scorecard')) opened += 1; });
    expect(opened).toBe(0);
    syncSeenFromProfile({ id: 'u0', has_onboarded: true, tutorials_seen: ['scorecard'] });
    expect(opened).toBe(0);
    onSeenKnown(() => { opened += 1; });
    expect(opened).toBe(1);
  });

  it('a tutorial shows until it is marked seen, then never again', () => {
    expect(hasSeenTutorial('scorecard')).toBe(false);
    markTutorialSeen('scorecard');
    expect(hasSeenTutorial('scorecard')).toBe(true);
    expect(hasSeenTutorial('app')).toBe(false);
  });

  it('honours the older records on this phone', () => {
    localStorage.setItem('match-golf-settings', JSON.stringify({ tutorialViewCount: 1, tutorialDismissed: false }));
    localStorage.setItem('ai_builder_tutorial_seen_v1', '1');
    expect(hasSeenTutorial('scorecard')).toBe(true);
    expect(hasSeenTutorial('ai_builder')).toBe(true);
  });

  it('a new phone learns what the profile has seen', () => {
    syncSeenFromProfile({ id: 'u1', has_onboarded: true, tutorials_seen: ['app', 'scorecard'] });
    expect(hasSeenTutorial('app')).toBe(true);
    expect(hasSeenTutorial('scorecard')).toBe(true);
    expect(needsOnboarding({ id: 'u1', has_onboarded: false })).toBe(false);
  });

  it('onboarding only when the profile says so and this phone never saw them finish', () => {
    expect(needsOnboarding({ id: 'u2', has_onboarded: false })).toBe(true);
    expect(needsOnboarding({ id: 'u2', has_onboarded: true })).toBe(false);
    expect(needsOnboarding({ id: 'u2', has_onboarded: null })).toBe(false);
    markOnboardedOnDevice('u2');
    expect(needsOnboarding({ id: 'u2', has_onboarded: false })).toBe(false);
    expect(needsOnboarding({ id: 'u3', has_onboarded: false })).toBe(true);
  });

  it('survives junk in storage', () => {
    localStorage.setItem('match-tutorials-seen', '{not json');
    expect(hasSeenTutorial('app')).toBe(false);
    markTutorialSeen('app');
    expect(hasSeenTutorial('app')).toBe(true);
  });
});
