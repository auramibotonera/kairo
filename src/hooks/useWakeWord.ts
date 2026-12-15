import {useCallback, useEffect, useRef, useState} from 'react';
import {
  compareVoiceToProfile,
  extractSpectralFrame,
  type VoiceProfile,
} from '../lib/voiceProfile';

import type {
  BrowserSpeechRecognition,
  SpeechRecognitionErrorEvent,
  SpeechRecognitionEvent,
} from './useVoiceControl';

function normalizePhrase(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function matchesWakePhrase(rawTranscript: string): boolean {
  const clean = normalizePhrase(rawTranscript);
  if (!clean) return false;

  // Match "aura", "oye aura", "hola aura", "hey aura", plus common Spanish STT homophones
  if (/\b(aura|oye ahora|hola ahora|hey ahora|despierta ahora)\b/.test(clean)) {
    return true;
  }
  return false;
}

export function useWakeWord(options: {
  enabled: boolean;
  isLiveActive: boolean;
  voiceLockEnabled: boolean;
  voiceProfile: VoiceProfile | null;
  onWakeDetected: () => void;
}) {
  const {
    enabled,
    isLiveActive,
    voiceLockEnabled,
    voiceProfile,
    onWakeDetected,
  } = options;

  const [isListeningStandby, setIsListeningStandby] = useState(false);
  const [rejectedNotice, setRejectedNotice] = useState<string | null>(null);
  const [lastSimilarity, setLastSimilarity] = useState<number | null>(null);
  const [standbyError, setStandbyError] = useState<string | null>(null);

  const onWakeRef = useRef(onWakeDetected);
  onWakeRef.current = onWakeDetected;

  const voiceLockRef = useRef(voiceLockEnabled);
  voiceLockRef.current = voiceLockEnabled;

  const voiceProfileRef = useRef(voiceProfile);
  voiceProfileRef.current = voiceProfile;

  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const recentFramesRef = useRef<Array<{bands: number[]; centroidHz: number}>>(
    [],
  );
  const lastWakeTsRef = useRef(0);
  const isStoppingRef = useRef(false);

  const isSupported =
    typeof window !== 'undefined' &&
    Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

  const stopAll = useCallback(() => {
    isStoppingRef.current = true;
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    setIsListeningStandby(false);
  }, []);

  // Optional rolling acoustic fingerprint sampler when "Solo mi voz" is enabled
  useEffect(() => {
    if (!enabled || isLiveActive || !voiceLockEnabled || !voiceProfile) {
      recentFramesRef.current = [];
      return;
    }

    let cancelled = false;
    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;
    let intervalId: number | null = null;

    const startAcousticSampler = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({audio: true});
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        ctx = new AudioContext();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        const source = ctx.createMediaStreamSource(stream);
        source.connect(analyser);

        const freqBytes = new Uint8Array(analyser.frequencyBinCount);
        intervalId = window.setInterval(() => {
          if (!ctx) return;
          analyser.getByteFrequencyData(freqBytes);
          const frame = extractSpectralFrame(
            freqBytes,
            ctx.sampleRate,
            analyser.fftSize,
          );
          if (frame.energy > 0.08) {
            recentFramesRef.current = [
              ...recentFramesRef.current.slice(-24),
              {bands: frame.bands, centroidHz: frame.centroidHz},
            ];
          }
        }, 65);
      } catch {
        // If acoustic sampler fails, SpeechRecognition still runs cleanly
      }
    };

    void startAcousticSampler();

    return () => {
      cancelled = true;
      if (intervalId !== null) window.clearInterval(intervalId);
      if (stream) stream.getTracks().forEach((t) => t.stop());
      if (ctx) void ctx.close();
    };
  }, [enabled, isLiveActive, voiceLockEnabled, voiceProfile]);

  // Continuous SpeechRecognition wake-word watcher
  useEffect(() => {
    if (!enabled || isLiveActive || !isSupported) {
      stopAll();
      return;
    }

    isStoppingRef.current = false;
    setStandbyError(null);

    const SpeechRec =
      window.SpeechRecognition ?? window.webkitSpeechRecognition;
    if (!SpeechRec) return;

    const startRecognizer = () => {
      if (isStoppingRef.current) return;

      const rec = new SpeechRec();
      rec.lang = 'es-ES';
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      rec.onstart = () => {
        setIsListeningStandby(true);
      };

      rec.onresult = (event: SpeechRecognitionEvent) => {
        const now = Date.now();
        if (now - lastWakeTsRef.current < 2200) return;

        let combined = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          combined += ` ${event.results[i][0]?.transcript ?? ''}`;
        }

        if (matchesWakePhrase(combined)) {
          lastWakeTsRef.current = now;

          // If "Solo mi voz" acoustic filter is active, compare voice signature
          if (
            voiceLockRef.current &&
            voiceProfileRef.current &&
            recentFramesRef.current.length >= 3
          ) {
            const sim = compareVoiceToProfile(
              recentFramesRef.current,
              voiceProfileRef.current,
            );
            setLastSimilarity(sim);
            if (sim < 0.72) {
              setRejectedNotice(
                `Voz distinta detectada (${Math.round(sim * 100)}% similitud). Solo respondo a tu voz.`,
              );
              window.setTimeout(() => setRejectedNotice(null), 3000);
              return;
            }
          }

          setRejectedNotice(null);
          stopAll();
          window.setTimeout(() => {
            onWakeRef.current();
          }, 160);
        }
      };

      rec.onerror = (event: SpeechRecognitionErrorEvent) => {
        if (event.error === 'not-allowed') {
          setStandbyError(
            'Permiso de micrófono requerido para escuchar "Oye Aura".',
          );
          isStoppingRef.current = true;
          setIsListeningStandby(false);
        }
      };

      rec.onend = () => {
        setIsListeningStandby(false);
        if (!isStoppingRef.current) {
          window.setTimeout(() => {
            if (!isStoppingRef.current) startRecognizer();
          }, 350);
        }
      };

      recognitionRef.current = rec;
      try {
        rec.start();
      } catch {
        // ignore double-start race
      }
    };

    startRecognizer();

    return () => {
      stopAll();
    };
  }, [enabled, isLiveActive, isSupported, stopAll]);

  return {
    isSupported,
    isListeningStandby,
    rejectedNotice,
    lastSimilarity,
    standbyError,
  };
}
