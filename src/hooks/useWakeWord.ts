import {useCallback, useEffect, useRef, useState} from 'react';
import {
  compareVoiceToProfile,
  extractSpectralFrame,
  WAKE_MATCH_THRESHOLD,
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

interface TimedFrame {
  bands: number[];
  centroidHz: number;
  lowMidRatio: number;
  ts: number;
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
  const recentFramesRef = useRef<TimedFrame[]>([]);
  const samplerActiveRef = useRef(false);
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
      samplerActiveRef.current = false;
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
        samplerActiveRef.current = true;

        const freqBytes = new Uint8Array(analyser.frequencyBinCount);
        intervalId = window.setInterval(() => {
          if (!ctx) return;
          analyser.getByteFrequencyData(freqBytes);
          const frame = extractSpectralFrame(
            freqBytes,
            ctx.sampleRate,
            analyser.fftSize,
          );
          const nowTs = Date.now();
          if (frame.energy > 0.08) {
            recentFramesRef.current = [
              ...recentFramesRef.current.filter((f) => nowTs - f.ts <= 2400),
              {
                bands: frame.bands,
                centroidHz: frame.centroidHz,
                lowMidRatio: frame.lowMidRatio,
                ts: nowTs,
              },
            ].slice(-28);
          }
        }, 60);
      } catch {
        samplerActiveRef.current = false;
      }
    };

    void startAcousticSampler();

    return () => {
      cancelled = true;
      samplerActiveRef.current = false;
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

          // If "Solo mi voz" acoustic filter is active, compare Antonio's voice signature
          if (voiceLockRef.current && voiceProfileRef.current) {
            const freshFrames = recentFramesRef.current.filter(
              (f) => now - f.ts <= 2400,
            );
            if (freshFrames.length >= 2) {
              const sim = compareVoiceToProfile(
                freshFrames,
                voiceProfileRef.current,
              );
              setLastSimilarity(sim);
              if (sim < WAKE_MATCH_THRESHOLD) {
                setRejectedNotice(
                  `Voz distinta a la de Antonio (${Math.round(sim * 100)}%). Solo respondo al jefe.`,
                );
                window.setTimeout(() => setRejectedNotice(null), 3200);
                return;
              }
            } else if (samplerActiveRef.current) {
              setRejectedNotice(
                'No pude confirmar tu perfil de voz. Habla un poco más claro, jefe.',
              );
              window.setTimeout(() => setRejectedNotice(null), 2600);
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
