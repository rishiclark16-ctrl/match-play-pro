/**
 * JS side of the local Expo module `WatchBridge` (ios/WatchBridgeModule.swift).
 * Same API as the Capacitor plugin it replaces (ios/App/App/WatchBridgePlugin.swift):
 * status(), sendPairing({tokenHash, userId}), signOut(), events needsPairing / statusChanged.
 * On Android, web, or a build without the module, `WatchBridge` is null.
 */
import { Platform } from 'react-native';
import { requireOptionalNativeModule, type EventSubscription } from 'expo-modules-core';
import type { WatchAsk, WatchStatus } from '@/lib/watchBridge';

export type { WatchAsk, WatchStatus };

type Events = {
  needsPairing: (ask: WatchAsk) => void;
  statusChanged: (status: WatchStatus) => void;
};

export interface WatchBridgeModule {
  status(): Promise<WatchStatus>;
  sendPairing(options: { tokenHash: string; userId: string }): Promise<{ queued: boolean }>;
  signOut(): Promise<{ queued: boolean }>;
  addListener<E extends keyof Events>(event: E, listener: Events[E]): EventSubscription;
}

export const WatchBridge: WatchBridgeModule | null =
  Platform.OS === 'ios' ? requireOptionalNativeModule<WatchBridgeModule>('WatchBridge') : null;
