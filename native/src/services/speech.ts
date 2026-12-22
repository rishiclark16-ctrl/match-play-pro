/**
 * Speech-to-text for the native app: records with expo-audio and posts the file
 * to the `speech-to-text` edge function (Deepgram, OpenAI fallback), exactly
 * like web src/lib/speechProvider.ts. Voice needs a connection.
 */
import { useCallback, useRef, useState } from 'react';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { supabase, SUPABASE_KEY, SUPABASE_URL } from '../supabase';
import { contentTypeForUri, errorMessage, speechHeaders, type TranscriptResult } from './speechRequest';

export type { TranscriptResult } from './speechRequest';

export async function transcribeFile(uri: string, playerNames: string[] = []): Promise<TranscriptResult> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) throw new Error('Not authenticated');
  const type = contentTypeForUri(uri);
  const body = await (await fetch(uri)).blob();
  const res = await fetch(`${SUPABASE_URL}/functions/v1/speech-to-text`, {
    method: 'POST', headers: speechHeaders(session.access_token, SUPABASE_KEY, type, playerNames), body,
  });
  if (!res.ok) throw new Error(await errorMessage(res));
  return res.json();
}

export type SpeechPhase = 'idle' | 'recording' | 'transcribing';

/** Tap to start, tap to stop: resolves the transcript (or an error message). Never throws. */
export function useSpeech(playerNames: string[] = []) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [phase, setPhase] = useState<SpeechPhase>('idle');
  const [error, setError] = useState<string | null>(null);
  const names = useRef(playerNames); names.current = playerNames;

  const start = useCallback(async () => {
    setError(null);
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) { setError('Allow the microphone in Settings to use voice.'); return false; }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setPhase('recording');
      return true;
    } catch { setError("Couldn't start the microphone."); setPhase('idle'); return false; }
  }, [recorder]);

  const stop = useCallback(async (): Promise<string | null> => {
    try {
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
      const uri = recorder.uri;
      if (!uri) { setPhase('idle'); setError('Nothing was recorded.'); return null; }
      setPhase('transcribing');
      const r = await transcribeFile(uri, names.current);
      setPhase('idle');
      const t = (r.transcript ?? '').trim();
      if (!t) { setError("Didn't catch that. Try again."); return null; }
      return t;
    } catch (e) {
      setPhase('idle');
      setError(e instanceof Error && e.message !== 'Transcription failed' ? e.message : 'Voice needs a connection. Try again or type it.');
      return null;
    }
  }, [recorder]);

  return { phase, error, start, stop };
}
