import React, {useEffect, useRef, useState} from 'react';
import {CheckCircle2, Mic, ShieldCheck, Trash2, X} from 'lucide-react';
import {
  averageProfiles,
  clearVoiceProfile,
  extractSpectralFrame,
  saveVoiceProfile,
  type VoiceProfile,
} from '../lib/voiceProfile';

interface VoiceProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  voiceProfile: VoiceProfile | null;
  voiceLockEnabled: boolean;
  onProfileChange: (profile: VoiceProfile | null) => void;
  onToggleVoiceLock: (enabled: boolean) => void;
}

const CALIBRATION_PROMPTS = [
  'Oye Aura, abre mi proyecto principal',
  'Aura, agrega una tarea nueva para mañana',
  'Es todo por ahora, gracias Aura',
];

export function VoiceProfileModal({
  isOpen,
  onClose,
  voiceProfile,
  voiceLockEnabled,
  onProfileChange,
  onToggleVoiceLock,
}: VoiceProfileModalProps) {
  const [step, setStep] = useState<number>(0);
  const [isRecording, setIsRecording] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const framesRef = useRef<Array<{bands: number[]; centroidHz: number}>>([]);

  useEffect(() => {
    if (!isOpen) {
      setIsRecording(false);
      setStep(0);
      setMicLevel(0);
      setError(null);
      framesRef.current = [];
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const recordPhraseSample = async () => {
    if (isRecording) return;
    setError(null);
    setIsRecording(true);

    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;
    let intervalId: number | null = null;

    try {
      stream = await navigator.mediaDevices.getUserMedia({audio: true});
      ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      const source = ctx.createMediaStreamSource(stream);
      source.connect(analyser);

      const freqBytes = new Uint8Array(analyser.frequencyBinCount);
      const stepFrames: Array<{bands: number[]; centroidHz: number}> = [];

      intervalId = window.setInterval(() => {
        if (!ctx) return;
        analyser.getByteFrequencyData(freqBytes);
        const frame = extractSpectralFrame(
          freqBytes,
          ctx.sampleRate,
          analyser.fftSize,
        );
        setMicLevel(Math.min(1, frame.energy * 1.4));
        if (frame.energy > 0.08) {
          stepFrames.push({bands: frame.bands, centroidHz: frame.centroidHz});
        }
      }, 60);

      await new Promise((resolve) => setTimeout(resolve, 2600));

      if (intervalId !== null) window.clearInterval(intervalId);
      stream.getTracks().forEach((t) => t.stop());
      await ctx.close();
      setMicLevel(0);
      setIsRecording(false);

      if (stepFrames.length < 4) {
        setError(
          'No detecté suficiente volumen de voz. Acércate al micrófono e intenta de nuevo.',
        );
        return;
      }

      framesRef.current = [...framesRef.current, ...stepFrames];

      if (step + 1 < CALIBRATION_PROMPTS.length) {
        setStep((s) => s + 1);
      } else {
        const profile = averageProfiles(framesRef.current);
        saveVoiceProfile(profile);
        onProfileChange(profile);
        onToggleVoiceLock(true);
        framesRef.current = [];
        setStep(0);
      }
    } catch {
      if (intervalId !== null) window.clearInterval(intervalId);
      if (stream) stream.getTracks().forEach((t) => t.stop());
      if (ctx) void ctx.close();
      setIsRecording(false);
      setMicLevel(0);
      setError('Permiso de micrófono requerido para calibrar tu voz.');
    }
  };

  const handleClear = () => {
    clearVoiceProfile();
    onProfileChange(null);
    onToggleVoiceLock(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Reconocimiento de tu voz (Solo mi voz)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Calibración acústica local para el comando “Oye Aura”
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {/* Honest technical capability explanation */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
            Este perfil guarda tu huella espectral de voz localmente en el
            navegador para filtrar voces con timbre distinto cuando dices{' '}
            <strong className="text-slate-800 dark:text-slate-200">
              “Oye Aura”
            </strong>
            . Es un filtro acústico práctico (no biometría criptográfica: voces
            muy similares o ruido fuerte pueden requerir recalibrar o usar un
            servicio dedicado de speaker-embeddings).
          </div>

          {voiceProfile ? (
            <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/20">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Perfil de voz calibrado</span>
                </div>
                <button
                  type="button"
                  onClick={handleClear}
                  className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:underline dark:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Borrar perfil</span>
                </button>
              </div>

              <div className="flex items-center justify-between pt-1">
                <div>
                  <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
                    Activar filtro “Solo mi voz”
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Aura ignorará activaciones cuyo espectro no coincida con tu
                    voz.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onToggleVoiceLock(!voiceLockEnabled)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    voiceLockEnabled
                      ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                      : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  {voiceLockEnabled ? 'Activado' : 'Desactivado'}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  Paso {step + 1} de {CALIBRATION_PROMPTS.length}
                </span>
                <span className="font-mono text-slate-400 tabular-nums">
                  2.5 seg por frase
                </span>
              </div>

              <p className="rounded-lg bg-indigo-50/70 px-3.5 py-2.5 text-sm font-medium text-indigo-950 dark:bg-indigo-950/40 dark:text-indigo-100">
                “{CALIBRATION_PROMPTS[step]}”
              </p>

              {/* Live volume meter */}
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  className="h-full bg-indigo-600 transition-all duration-75"
                  style={{width: `${Math.round(micLevel * 100)}%`}}
                />
              </div>

              {error && (
                <p className="text-xs text-rose-600 dark:text-rose-400">
                  {error}
                </p>
              )}

              <button
                type="button"
                disabled={isRecording}
                onClick={() => void recordPhraseSample()}
                className={`inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold text-white transition-colors ${
                  isRecording
                    ? 'bg-rose-600'
                    : 'bg-indigo-600 hover:bg-indigo-700'
                }`}
              >
                <Mic className="h-4 w-4" />
                <span>
                  {isRecording
                    ? 'Grabando frase... habla ahora'
                    : 'Grabar frase de calibración'}
                </span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
