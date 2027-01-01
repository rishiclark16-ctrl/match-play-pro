import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from './useAuth';

export interface NotificationPreferences {
  // Rounds
  roundInvites: boolean;
  friendStartedRound: boolean;
  watch_party: boolean;
  roundCompleted: boolean;
  scoreEnteredForYou: boolean;
  // Money / betting
  pressTriggered: boolean;
  pressedBack: boolean;
  tabSettled: boolean;
  tabAddedTo: boolean;
  youWonBig: boolean;
  youLostBig: boolean;
  // Hype
  holeInOne: boolean;
  eagleLogged: boolean;
  // Social
  friendRequestReceived: boolean;
  friendRequestAccepted: boolean;
  groupInvite: boolean;
  /** @deprecated split into friendRequestReceived + friendRequestAccepted; kept for backward-compat reads */
  friendRequests: boolean;
  // Digest
  weeklyRecap: boolean;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  roundInvites: true,
  friendStartedRound: true,
  watch_party: true,
  roundCompleted: true,
  scoreEnteredForYou: true,
  pressTriggered: true,
  pressedBack: true,
  tabSettled: true,
  tabAddedTo: true,
  youWonBig: true,
  youLostBig: true,
  holeInOne: true,
  eagleLogged: true,
  friendRequestReceived: true,
  friendRequestAccepted: true,
  groupInvite: true,
  friendRequests: true,
  weeklyRecap: true,
};

export interface Profile {
  id: string;
  full_name: string | null;
  handicap: number | null;
  home_course_id: string | null;
  home_course_name: string | null;
  avatar_url: string | null;
  tee_preference: string | null;
  friend_code: string | null;
  email: string | null;
  phone: string | null;
  created_at: string | null;
  updated_at: string | null;
  push_token: string | null;
  notification_preferences: NotificationPreferences | null;
  push_permission_denied_at: string | null;
  has_onboarded: boolean | null;
  tutorials_seen?: string[] | null;
}

export interface ProfileUpdate {
  full_name?: string | null;
  handicap?: number | null;
  home_course_id?: string | null;
  home_course_name?: string | null;
  avatar_url?: string | null;
  tee_preference?: string | null;
  email?: string | null;
  phone?: string | null;
  push_token?: string | null;
  notification_preferences?: NotificationPreferences | null;
  push_permission_denied_at?: string | null;
  has_onboarded?: boolean | null;
}

type OwnContact = Pick<Profile, 'email' | 'phone'>;

/** Email and phone live in `profile_contacts`, which only their owner can read. */
async function fetchOwnContact(userId: string): Promise<OwnContact> {
  const { data, error } = await supabase
    .from('profile_contacts')
    .select('email, phone')
    .eq('profile_id', userId)
    .maybeSingle();
  // Fail the whole load: showing blanks would let the auto-saving Profile form save them.
  if (error) throw error;
  return { email: data?.email ?? null, phone: data?.phone ?? null };
}

export function useProfile() {
  const { user } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchProfile = useCallback(async () => {
    if (!user) {
      setProfile(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const { data, error: fetchError } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .single();

      if (fetchError) {
        // Profile might not exist yet for new users - create it
        if (fetchError.code === 'PGRST116') {
          // Create the profile in database (trigger may have failed)
          const { data: newProfile, error: insertError } = await supabase
            .from('profiles')
            .insert({
              id: user.id,
              full_name: user.user_metadata?.full_name || null,
              email: user.email || null,
            })
            .select()
            .single();

          if (insertError) {
            // If insert fails (maybe profile exists now), try fetching again
            const { data: retryData } = await supabase
              .from('profiles')
              .select('*')
              .eq('id', user.id)
              .single();

            if (retryData) {
              setProfile({ ...(retryData as Profile), ...(await fetchOwnContact(user.id)) });
              return;
            }
            // If still no profile, use stub
            setProfile({
              id: user.id,
              full_name: user.user_metadata?.full_name || null,
              handicap: null,
              home_course_id: null,
              home_course_name: null,
              avatar_url: null,
              tee_preference: null,
              friend_code: null,
              email: user.email || null,
              phone: null,
              created_at: null,
              updated_at: null,
              push_token: null,
              notification_preferences: null,
              push_permission_denied_at: null,
              has_onboarded: null,
            });
          } else if (newProfile) {
            setProfile({ ...(newProfile as Profile), ...(await fetchOwnContact(user.id)) });
          }
        } else {
          throw fetchError;
        }
      } else {
        setProfile({ ...(data as Profile), ...(await fetchOwnContact(user.id)) });
      }
    } catch (err) {
      // Error handled by state
      setError('Failed to load profile');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  const updateProfile = async (updates: ProfileUpdate): Promise<boolean> => {
    if (!user) {
      return false;
    }

    // Validate handicap if provided (valid range: -5 to 54)
    if (updates.handicap !== undefined && updates.handicap !== null) {
      const handicap = Number(updates.handicap);
      if (isNaN(handicap) || handicap < -5 || handicap > 54) {
        setError('Handicap must be between -5 and 54');
        return false;
      }
      // Round to one decimal place
      updates.handicap = Math.round(handicap * 10) / 10;
    }

    try {
      const { email, phone, ...publicUpdates } = updates;
      let contact: OwnContact = { email: profile?.email ?? null, phone: profile?.phone ?? null };

      // Only send what changed.
      const contactUpdates: Partial<OwnContact> = {};
      if (email !== undefined && email !== contact.email) contactUpdates.email = email;
      if (phone !== undefined && phone !== contact.phone) contactUpdates.phone = phone;
      if (Object.keys(contactUpdates).length > 0) {
        const { data: savedContact, error: contactError } = await supabase
          .from('profile_contacts')
          .upsert({ profile_id: user.id, ...contactUpdates })
          .select('email, phone')
          .single();
        if (contactError) throw contactError;
        contact = savedContact;
      }

      const { data, error: updateError } = await supabase
        .from('profiles')
        .update({
          ...publicUpdates,
          updated_at: new Date().toISOString(),
        })
        .eq('id', user.id)
        .select()
        .single();

      if (updateError) throw updateError;

      // Sync local state from the row the DB returned, so server-side
      // normalization (phone digits-only, email lowercased, name trimmed by the
      // normalize triggers) is reflected without a refetch.
      setProfile(prev => prev ? { ...prev, ...(data ?? publicUpdates), ...contact } : null);
      return true;
    } catch (err) {
      console.error('[useProfile] Update failed:', err);
      setError('Failed to update profile');
      return false;
    }
  };

  const uploadAvatar = async (file: File): Promise<string | null> => {
    if (!user) return null;

    // Validate file size (max 5MB)
    const MAX_FILE_SIZE = 5 * 1024 * 1024;
    if (file.size > MAX_FILE_SIZE) {
      setError('Avatar image must be less than 5MB');
      return null;
    }

    // Validate file type
    const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    if (!ALLOWED_TYPES.includes(file.type)) {
      setError('Avatar must be a JPEG, PNG, WebP, or GIF image');
      return null;
    }

    try {
      // Sanitize file extension from mime type (not user-provided filename)
      const mimeToExt: Record<string, string> = {
        'image/jpeg': 'jpg',
        'image/png': 'png',
        'image/webp': 'webp',
        'image/gif': 'gif',
      };
      const fileExt = mimeToExt[file.type] || 'jpg';
      const fileName = `${user.id}/${Date.now()}.${fileExt}`;

      // Upload to storage
      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(fileName, file, { upsert: true });

      if (uploadError) throw uploadError;

      // Get public URL with error handling
      const { data: urlData } = supabase.storage
        .from('avatars')
        .getPublicUrl(fileName);

      if (!urlData?.publicUrl) {
        throw new Error('Failed to generate public URL for avatar');
      }

      // Update profile with new URL
      const success = await updateProfile({ avatar_url: urlData.publicUrl });
      if (success) {
        return urlData.publicUrl;
      }
      return null;
    } catch (err) {
      // Error handled by toast
      setError('Failed to upload avatar');
      return null;
    }
  };

  return {
    profile,
    loading,
    error,
    fetchProfile,
    updateProfile,
    uploadAvatar,
  };
}
