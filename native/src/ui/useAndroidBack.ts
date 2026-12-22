import { useCallback } from 'react';
import { BackHandler, Platform } from 'react-native';
import { useFocusEffect } from 'expo-router';

/**
 * Android hardware/gesture back for multi-step screens: while `enabled` (and the screen
 * is focused) back runs `onBack` instead of leaving the screen. Modals handle back
 * themselves through `onRequestClose`. Does nothing on iPhone.
 */
export function useAndroidBack(enabled: boolean, onBack: () => void): void {
  useFocusEffect(useCallback(() => {
    if (Platform.OS !== 'android' || !enabled) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { onBack(); return true; });
    return () => sub.remove();
  }, [enabled, onBack]));
}
