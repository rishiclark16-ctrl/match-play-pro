import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../../supabase';
import { createSeenStore } from './seenStore';

/** This phone's "already seen" record, mirrored to the profile (mark_tutorial_seen). */
export const seen = createSeenStore(AsyncStorage, async key => supabase.rpc('mark_tutorial_seen', { p_key: key }));
