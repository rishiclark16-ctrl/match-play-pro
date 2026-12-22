/**
 * Stand-in for `@capacitor-community/in-app-review`, which @/lib/reviewPrompt imports
 * lazily. The native app only uses that module's pure policy (features/results/review.ts).
 */
import * as StoreReview from 'expo-store-review';

export const InAppReview = { requestReview: () => StoreReview.requestReview() };
