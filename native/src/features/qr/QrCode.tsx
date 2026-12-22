import { View } from 'react-native';
import QRCodeSVG from 'react-native-qrcode-svg';
import { color, radius } from '../../theme/tokens';

/** A scannable code on a white tile (the quiet zone scanners need). */
export function QrCode({ value, label, size = 180, testID }: { value: string; label: string; size?: number; testID?: string }) {
  return (
    <View testID={testID} accessible accessibilityRole="image" accessibilityLabel={label}
      style={{ alignSelf: 'center', padding: 14, backgroundColor: color.surface, borderRadius: radius.card, borderWidth: 1, borderColor: color.hairline }}>
      <QRCodeSVG value={value} size={size} ecl="M" color={color.ink} backgroundColor={color.surface} />
    </View>
  );
}
