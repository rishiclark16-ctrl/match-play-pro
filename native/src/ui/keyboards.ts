import { Platform, type KeyboardTypeOptions } from 'react-native';

/** A number pad that can type a minus (plus handicaps). `numbers-and-punctuation` is iPhone only. */
export const signedNumberKeyboard: KeyboardTypeOptions = Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'numeric';
