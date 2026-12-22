/** Full-screen camera that reports the first QR code it understands. */
import { useEffect, useRef, useState } from 'react';
import { Linking, Modal, StyleSheet, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Button, Text } from '../../ui';
import { color, radius, space } from '../../theme/tokens';
import { parseQr, type QrTarget } from './parse';

interface Props { visible: boolean; hint: string; onClose: () => void; onScan: (target: QrTarget) => void }

export function QrScanner({ visible, hint, onClose, onScan }: Props) {
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const [unknown, setUnknown] = useState(false);
  const done = useRef(false);

  useEffect(() => { if (visible) { done.current = false; setUnknown(false); } }, [visible]);
  useEffect(() => {
    if (visible && permission && !permission.granted && permission.canAskAgain) requestPermission();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ask once per opening
  }, [visible, permission?.granted]);

  const scanned = ({ data }: { data: string }) => {
    if (done.current) return;
    const target = parseQr(data);
    if (!target) { setUnknown(true); return; }
    done.current = true;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    onScan(target);
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View testID="qr-scanner" style={[styles.screen, { paddingTop: insets.top + 12, paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
        <Text variant="title" accessibilityRole="header">Scan QR code</Text>
        {permission?.granted ? (
          <View style={styles.frame}>
            {visible ? <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={scanned} /> : null}
          </View>
        ) : (
          <View style={[styles.frame, styles.blocked]}>
            {permission && !permission.canAskAgain ? (
              <>
                <Text variant="body" tone={color.surface} style={{ textAlign: 'center' }}>Camera access is off. Turn it on in Settings to scan.</Text>
                <Button label="Open Settings" variant="lime" onPress={() => Linking.openSettings()} />
              </>
            ) : <Text variant="body" tone={color.surface} style={{ textAlign: 'center' }}>Allow the camera to scan.</Text>}
          </View>
        )}
        <Text variant="caption" muted style={{ textAlign: 'center' }} accessibilityLiveRegion="polite">
          {unknown ? "That QR code isn't from MATCH." : hint}
        </Text>
        <Button testID="qr-cancel" label="Cancel" variant="muted" onPress={onClose} />
      </View>
    </Modal>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground, paddingHorizontal: space.gutter, gap: space.row },
  frame: { flex: 1, borderRadius: radius.hero, overflow: 'hidden', backgroundColor: color.ink },
  blocked: { alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 },
});
