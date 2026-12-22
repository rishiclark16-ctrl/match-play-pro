import { Platform, StyleSheet, View } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';

/** Apple's own button (App Review wants it). iPhone only. */
export function AppleButton({ onPress, disabled, dark }: { onPress: () => void; disabled?: boolean; dark?: boolean }) {
  if (Platform.OS !== 'ios') return null;
  return (
    <View testID="auth-apple" pointerEvents={disabled ? 'none' : 'auto'} style={disabled ? { opacity: 0.6 } : null}>
      <AppleAuthentication.AppleAuthenticationButton
        buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
        buttonStyle={dark ? AppleAuthentication.AppleAuthenticationButtonStyle.BLACK : AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
        cornerRadius={20} style={styles.button} onPress={onPress} />
    </View>
  );
}
const styles = StyleSheet.create({ button: { width: '100%', height: 58 } });
