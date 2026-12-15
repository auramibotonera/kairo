import React, {useEffect, useRef, useState} from 'react';
import {
  Captions,
  CaptionsOff,
  CheckCircle2,
  LayoutGrid,
  Mic,
  MicOff,
  PauseCircle,
  PhoneOff,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import type {LivePhase, LiveVoiceName} from '../hooks/useGeminiLive';

interface LiveConversationViewProps {
  isOpen: boolean;
  phase: LivePhase;
  isMuted: boolean;
  voiceName: LiveVoiceName;
  userCaption: string;
  aiCaption: string;
  activityLabel: string;
  lastActionNotice: string | null;
  externalVoiceNotice?: string | null;
  voiceGuardEnabled?: boolean;
  errorMessage: string | null;
  inputLevelRef: React.MutableRefObject<number>;
  outputLevelRef: React.MutableRefObject<number>;
  activeContextLabel: string;
  onToggleMute: () => void;
  onPauseToStandby?: () => void;
  onEndCall: () => void;
  onRetry: () => void;
  onChangeVoice: (voice: LiveVoiceName) => void;
}

const VOICES: Array<{id: LiveVoiceName; label: string}> = [
  {id: 'Zephyr', label: 'Zephyr'},
  {id: 'Kore', label: 'Kore'},
  {id: 'Puck', label: 'Puck'},
  {id: 'Aoede', label: 'Aoede'},
];

const PHASE_COPY: Record<LivePhase, string> = {
  idle: 'Listo para conversar',
  connecting: 'Conectando voz en vivo...',
  listening: 'Te escucho, habla con naturalidad',
  thinking: 'Consultando y actualizando tu espacio...',
  speaking: 'Aura está respondiendo',
  error: 'Conexión interrumpida',
};

function AnimatedVoiceFace({
  phase,
  isMuted,
  inputLevelRef,
  outputLevelRef,
}: {
  phase: LivePhase;
  isMuted: boolean;
  inputLevelRef: React.MutableRefObject<number>;
  outputLevelRef: React.MutableRefObject<number>;
}) {
  const outerRingRef = useRef<HTMLDivElement | null>(null);
  const innerRingRef = useRef<HTMLDivElement | null>(null);
  const faceCoreRef = useRef<HTMLDivElement | null>(null);
  const mouthPathRef = useRef<SVGPathElement | null>(null);
  const leftEyeRef = useRef<SVGEllipseElement | null>(null);
  const rightEyeRef = useRef<SVGEllipseElement | null>(null);

  useEffect(() => {
    let rafId = 0;
    let smoothedLevel = 0;
    let blinkTimer = 0;
    let nextBlinkAt = 160;

    const animate = () => {
      const targetLevel =
        phase === 'speaking'
          ? outputLevelRef.current
          : phase === 'listening' && !isMuted
            ? inputLevelRef.current
            : 0;

      // Smooth interpolation for organic motion
      smoothedLevel = smoothedLevel * 0.72 + targetLevel * 0.28;
      const now = performance.now() * 0.004;
      const idleBreath = Math.sin(now * 0.6) * 0.025;

      const outerScale = 1 + smoothedLevel * 0.34 + idleBreath;
      const innerScale = 1 + smoothedLevel * 0.2 + idleBreath * 0.7;
      const coreScale = 1 + smoothedLevel * 0.08;

      if (outerRingRef.current) {
        outerRingRef.current.style.transform = `scale(${outerScale.toFixed(3)})`;
        outerRingRef.current.style.opacity = (
          0.18 +
          smoothedLevel * 0.35
        ).toFixed(3);
      }
      if (innerRingRef.current) {
        innerRingRef.current.style.transform = `scale(${innerScale.toFixed(3)})`;
        innerRingRef.current.style.opacity = (
          0.28 +
          smoothedLevel * 0.38
        ).toFixed(3);
      }
      if (faceCoreRef.current) {
        faceCoreRef.current.style.transform = `scale(${coreScale.toFixed(3)})`;
      }

      // Natural blinking
      blinkTimer += 1;
      const isBlinking =
        blinkTimer > nextBlinkAt && blinkTimer < nextBlinkAt + 7;
      if (blinkTimer >= nextBlinkAt + 7) {
        blinkTimer = 0;
        nextBlinkAt = 140 + Math.random() * 140;
      }

      const baseEyeRy =
        phase === 'thinking'
          ? 4.5
          : phase === 'speaking'
            ? 8.5 + smoothedLevel * 2.5
            : 8 + smoothedLevel * 2;
      const eyeRy = isBlinking ? 1.1 : baseEyeRy;
      const eyeCxOffset =
        phase === 'thinking' ? Math.sin(now * 1.4) * 4.5 : 0;

      if (leftEyeRef.current && rightEyeRef.current) {
        leftEyeRef.current.setAttribute('ry', eyeRy.toFixed(2));
        rightEyeRef.current.setAttribute('ry', eyeRy.toFixed(2));
        leftEyeRef.current.setAttribute(
          'cx',
          (72 + eyeCxOffset).toFixed(2),
        );
        rightEyeRef.current.setAttribute(
          'cx',
          (128 + eyeCxOffset).toFixed(2),
        );
      }

      // Expressive voice-reactive mouth curve
      if (mouthPathRef.current) {
        if (phase === 'thinking') {
          const waveY = 132 + Math.sin(now * 2.5) * 4;
          const waveY2 = 132 - Math.sin(now * 2.5) * 4;
          mouthPathRef.current.setAttribute(
            'd',
            `M 78 132 Q 90 ${waveY.toFixed(1)}, 100 132 T 122 ${waveY2.toFixed(1)}`,
          );
        } else if (phase === 'speaking') {
          const open = 4 + smoothedLevel * 20;
          const width = 22 + smoothedLevel * 6;
          const left = 100 - width;
          const right = 100 + width;
          const controlDown = 132 + open;
          const controlUp = 132 - open * 0.45;
          mouthPathRef.current.setAttribute(
            'd',
            `M ${left.toFixed(1)} 130 Q 100 ${controlDown.toFixed(1)}, ${right.toFixed(1)} 130 Q 100 ${controlUp.toFixed(1)}, ${left.toFixed(1)} 130 Z`,
          );
        } else {
          // Listening or idle: warm responsive smile arc
          const smileDepth =
            phase === 'listening' && !isMuted
              ? 137 + smoothedLevel * 12
              : 138;
          mouthPathRef.current.setAttribute(
            'd',
            `M 78 128 Q 100 ${smileDepth.toFixed(1)}, 122 128`,
          );
        }
      }

      rafId = requestAnimationFrame(animate);
    };

    rafId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(rafId);
  }, [phase, isMuted, inputLevelRef, outputLevelRef]);

  const palette =
    phase === 'speaking'
      ? {
          ring: 'bg-indigo-500/35 dark:bg-indigo-400/30',
          core: 'from-indigo-500 via-sky-500 to-cyan-400',
          glow: 'shadow-[0_0_80px_-10px_rgba(99,102,241,0.55)]',
        }
      : phase === 'thinking'
        ? {
            ring: 'bg-violet-500/30 dark:bg-violet-400/25',
            core: 'from-violet-600 via-indigo-500 to-purple-500',
            glow: 'shadow-[0_0_70px_-12px_rgba(139,92,246,0.5)]',
          }
        : phase === 'listening' && !isMuted
          ? {
              ring: 'bg-emerald-500/30 dark:bg-emerald-400/25',
              core: 'from-emerald-500 via-teal-500 to-cyan-500',
              glow: 'shadow-[0_0_75px_-12px_rgba(16,185,129,0.5)]',
            }
          : phase === 'error'
            ? {
                ring: 'bg-rose-500/25',
                core: 'from-rose-500 to-amber-500',
                glow: 'shadow-[0_0_60px_-15px_rgba(244,63,94,0.45)]',
              }
            : {
                ring: 'bg-slate-400/20 dark:bg-slate-600/25',
                core: 'from-slate-600 via-slate-700 to-slate-800',
                glow: 'shadow-xl',
              };

  return (
    <div className="relative flex h-64 w-64 items-center justify-center sm:h-72 sm:w-72">
      {/* Reactive Outer Halo */}
      <div
        ref={outerRingRef}
        className={`absolute h-56 w-56 rounded-full transition-colors duration-500 ${palette.ring}`}
      />
      {/* Reactive Inner Halo */}
      <div
        ref={innerRingRef}
        className={`absolute h-48 w-48 rounded-full transition-colors duration-500 ${palette.ring}`}
      />

      {/* Core Voice Face */}
      <div
        ref={faceCoreRef}
        className={`relative flex h-44 w-44 items-center justify-center rounded-full bg-gradient-to-br transition-all duration-500 ${palette.core} ${palette.glow}`}
      >
        <svg
          viewBox="0 0 200 200"
          className="h-full w-full select-none"
          aria-hidden="true"
        >
          {/* Soft highlight sheen */}
          <circle
            cx="72"
            cy="52"
            r="36"
            fill="white"
            fillOpacity="0.12"
          />

          {/* Expressive Eyes */}
          <ellipse
            ref={leftEyeRef}
            cx="72"
            cy="88"
            rx="7.5"
            ry="8.5"
            fill="white"
          />
          <ellipse
            ref={rightEyeRef}
            cx="128"
            cy="88"
            rx="7.5"
            ry="8.5"
            fill="white"
          />

          {/* Voice-Reactive Mouth */}
          <path
            ref={mouthPathRef}
            d="M 78 128 Q 100 138, 122 128"
            stroke="white"
            strokeWidth="6.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill={phase === 'speaking' ? 'rgba(255,255,255,0.88)' : 'none'}
          />
        </svg>
      </div>
    </div>
  );
}

export function LiveConversationView({
  isOpen,
  phase,
  isMuted,
  voiceName,
  userCaption,
  aiCaption,
  activityLabel,
  lastActionNotice,
  externalVoiceNotice,
  voiceGuardEnabled,
  errorMessage,
  inputLevelRef,
  outputLevelRef,
  activeContextLabel,
  onToggleMute,
  onPauseToStandby,
  onEndCall,
  onRetry,
  onChangeVoice,
}: LiveConversationViewProps) {
  const [showCaptions, setShowCaptions] = useState(true);

  if (!isOpen) return null;

  const statusText = isMuted && phase === 'listening'
    ? 'Micrófono en silencio — toca para volver a hablar'
    : activityLabel || PHASE_COPY[phase];

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-between bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Ambient Radial Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div
          className={`absolute top-1/2 left-1/2 h-[540px] w-[540px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl transition-colors duration-700 ${
            phase === 'speaking'
              ? 'bg-indigo-500/15 dark:bg-indigo-500/20'
              : phase === 'listening' && !isMuted
                ? 'bg-emerald-500/15 dark:bg-emerald-500/15'
                : phase === 'thinking'
                  ? 'bg-violet-500/15 dark:bg-violet-500/20'
                  : 'bg-slate-400/10'
          }`}
        />
      </div>

      {/* Top Minimal Header */}
      <header className="relative z-10 flex items-center justify-between gap-4 px-5 py-4 sm:px-8">
        <div className="min-w-0">
          <div className="font-display text-base font-semibold tracking-tight text-slate-900 dark:text-white">
            Aura Live
          </div>
          {activeContextLabel && (
            <div className="truncate text-xs text-slate-500 dark:text-slate-400">
              {activeContextLabel}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Voice Persona Switcher */}
          <select
            aria-label="Voz de Aura"
            value={voiceName}
            onChange={(e) => onChangeVoice(e.target.value as LiveVoiceName)}
            className="rounded-lg border border-slate-200 bg-white/80 px-2.5 py-1.5 text-xs font-medium text-slate-700 backdrop-blur-xs focus:border-indigo-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-200"
          >
            {VOICES.map((v) => (
              <option key={v.id} value={v.id}>
                Voz: {v.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowCaptions((v) => !v)}
            aria-label={
              showCaptions ? 'Ocultar subtítulos' : 'Mostrar subtítulos'
            }
            title={showCaptions ? 'Ocultar subtítulos' : 'Mostrar subtítulos'}
            className="rounded-lg border border-slate-200 bg-white/80 p-2 text-slate-600 backdrop-blur-xs transition-colors hover:bg-white dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-300 dark:hover:bg-slate-900"
          >
            {showCaptions ? (
              <Captions className="h-4 w-4" />
            ) : (
              <CaptionsOff className="h-4 w-4" />
            )}
          </button>

          {onPauseToStandby && (
            <button
              type="button"
              onClick={onPauseToStandby}
              title="Pausar a modo espera para despertar con Oye Aura"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/90 px-3 py-1.5 text-xs font-medium text-emerald-700 backdrop-blur-xs transition-colors hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-950 whitespace-nowrap shrink-0"
            >
              <span>Pausar (Oye Aura)</span>
            </button>
          )}

          <button
            type="button"
            onClick={onEndCall}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white/80 px-3 py-1.5 text-xs font-medium text-slate-700 backdrop-blur-xs transition-colors hover:bg-white dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-200 dark:hover:bg-slate-900 whitespace-nowrap shrink-0"
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            <span>Ver tablero</span>
          </button>
        </div>
      </header>

      {/* Center Interactive Animated Face Stage */}
      <main className="relative z-10 flex flex-1 flex-col items-center justify-center px-6 text-center">
        <AnimatedVoiceFace
          phase={phase}
          isMuted={isMuted}
          inputLevelRef={inputLevelRef}
          outputLevelRef={outputLevelRef}
        />

        <p className="mt-4 text-sm font-medium text-slate-700 dark:text-slate-200">
          {statusText}
        </p>

        {voiceGuardEnabled && !errorMessage && (
          <div
            className={`mt-2 inline-flex items-center gap-1.5 text-[11px] font-medium ${
              externalVoiceNotice
                ? 'text-amber-700 dark:text-amber-300'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            <span>
              {externalVoiceNotice || 'Solo voz de Antonio activa'}
            </span>
          </div>
        )}

        {/* Quiet Live Subtitles */}
        {showCaptions && (aiCaption || userCaption) && !errorMessage && (
          <div className="mt-4 max-w-lg space-y-1.5">
            {userCaption && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tú: “{userCaption}”
              </p>
            )}
            {aiCaption && (
              <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-100">
                {aiCaption}
              </p>
            )}
          </div>
        )}

        {/* Quiet Single-Line MCP Confirmation */}
        {lastActionNotice && !errorMessage && (
          <div className="mt-5 inline-flex max-w-md items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{lastActionNotice}</span>
          </div>
        )}

        {/* Error Recovery */}
        {errorMessage && (
          <div className="mt-5 flex max-w-md flex-col items-center gap-3 rounded-2xl border border-rose-200 bg-white/90 p-4 text-xs text-rose-700 shadow-sm dark:border-rose-900/60 dark:bg-slate-900/90 dark:text-rose-300">
            <p>{errorMessage}</p>
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-rose-700"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reintentar conexión</span>
            </button>
          </div>
        )}
      </main>

      {/* Bottom Live Controls (Gemini Live Style) */}
      <footer className="relative z-10 flex items-center justify-center gap-6 px-6 pb-8 pt-4">
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={isMuted ? 'Activar micrófono' : 'Silenciar micrófono'}
          className={`flex h-14 w-14 items-center justify-center rounded-full border transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${
            isMuted
              ? 'border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
              : 'border-slate-200 bg-white text-slate-800 shadow-md hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700'
          }`}
        >
          {isMuted ? (
            <MicOff className="h-6 w-6" />
          ) : (
            <Mic className="h-6 w-6" />
          )}
        </button>

        {onPauseToStandby && (
          <button
            type="button"
            onClick={onPauseToStandby}
            aria-label="Pausar y esperar comando Oye Aura"
            title="Pausar y esperar 'Oye Aura'"
            className="flex h-14 w-14 items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 text-emerald-700 shadow-md transition-colors hover:bg-emerald-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 dark:border-emerald-800/70 dark:bg-emerald-950/70 dark:text-emerald-300 dark:hover:bg-emerald-950"
          >
            <PauseCircle className="h-6 w-6" />
          </button>
        )}

        <button
          type="button"
          onClick={onEndCall}
          aria-label="Finalizar conversación en vivo"
          className="flex h-14 w-14 items-center justify-center rounded-full bg-rose-600 text-white shadow-lg transition-colors hover:bg-rose-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600"
        >
          <PhoneOff className="h-6 w-6" />
        </button>
      </footer>
    </div>
  );
}
