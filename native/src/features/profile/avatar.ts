/**
 * Profile photo: pick + square crop (system UI), shrink to 512px JPEG like the web
 * cropper, upload to the `avatars` bucket under the user's folder and save the URL
 * (keep in step with uploadAvatar in src/hooks/useProfile.ts).
 */
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { supabase } from '../../supabase';

const SIZE = 512;
const MAX_BYTES = 5 * 1024 * 1024;

export type AvatarResult = { status: 'saved'; url: string } | { status: 'cancelled' } | { status: 'error'; message: string };

export async function pickAndUploadAvatar(userId: string, onUploading: () => void): Promise<AvatarResult> {
  try {
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 });
    const asset = picked.canceled ? null : picked.assets?.[0];
    if (!asset) return { status: 'cancelled' };
    onUploading();
    const image = await ImageManipulator.manipulate(asset.uri).resize({ width: SIZE }).renderAsync();
    const small = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.9 });
    const bytes = await (await fetch(small.uri)).arrayBuffer();
    if (bytes.byteLength > MAX_BYTES) return { status: 'error', message: 'That photo is too large.' };
    const path = `${userId}/${Date.now()}.jpg`;
    const up = await supabase.storage.from('avatars').upload(path, bytes, { contentType: 'image/jpeg', upsert: true });
    if (up.error) throw up.error;
    const url = supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl;
    const saved = await supabase.from('profiles').update({ avatar_url: url }).eq('id', userId);
    if (saved.error) throw saved.error;
    return { status: 'saved', url };
  } catch {
    return { status: 'error', message: "Couldn't upload that photo. Check your connection and try again." };
  }
}
