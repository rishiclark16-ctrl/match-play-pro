/**
 * Supabase client for the native app. Same project as the web app
 * (values from ../.env.production: the public anon key, safe to ship).
 * Sessions persist in AsyncStorage instead of localStorage.
 */
import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { makeAuthTimeoutFetch } from './data/authTimeout';
import type { Database } from '@/integrations/supabase/types';

export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? 'https://puqgbsxabcyxrbwwoznn.supabase.co';
export const SUPABASE_KEY = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InB1cWdic3hhYmN5eHJid3dvem5uIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjgyNDA4NzAsImV4cCI6MjA4MzgxNjg3MH0.gr7BZFetWhyMTSHITVzg3wjhWWH8K5dzIVT74zJcUPw';

export const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_KEY, {
  global: { fetch: makeAuthTimeoutFetch() },
  auth: { storage: AsyncStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});
