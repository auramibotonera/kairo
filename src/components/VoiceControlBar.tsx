import React from 'react';
import {Mic, Square, Volume2} from 'lucide-react';
import type {VoiceLocale} from '../hooks/useVoiceControl';

interface VoiceControlBarProps {
  isSupported: boolean;
  isListening: boolean;
  isSpeaking: boolean;
  isProcessing: boolean;
  locale: VoiceLocale;
  onLocaleChange: (locale: VoiceLocale) => void;
  interimTranscript: string;
  voiceError: string | null;
  onDismissError: () => void;
  onToggleListening: () => void;
  onStopSpeaking: () => void;
  drawerOpen: boolean;
}

export function VoiceControlBar({
  isSupported,
  isListening,
  isSpeaking,
  isProcessing,
  locale,
  onLocaleChange,
  interimTranscript,
  voiceError,
  onDismissError,
  onToggleListening,
  onStopSpeaking,
  drawerOpen,
}: VoiceControlBarProps) {
  const positionClass = drawerOpen
    ? 'bottom-5 right-5 lg:right-[420px]'
    : 'bottom-5 right-5';

  return (
    <div
      className={`fixed z-30 flex flex-col items-end gap-2 transition-all duration-200 ${positionClass}`}
    >
      {/* Error Toast */}
      {voiceError && (
        <div className="flex max-w-xs items-center justify-between gap-2 rounded-xl border border-rose-200 bg-white px-3.5 py-2 text-xs text-rose-700 shadow-lg dark:border-rose-900/60 dark:bg-slate-900 dark:text-rose-300">
          <span>{voiceError}</span>
          <button
            type="button"
            onClick={onDismissError}
            className="shrink-0 font-medium underline"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Live Listening Transcript HUD */}
      {isListening && (
        <div className="w-72 rounded-2xl border border-rose-200 bg-white p-3.5 shadow-xl sm:w-80 dark:border-rose-900/60 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-500 opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rose-600" />
              </span>
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Escuchando comando...
              </span>
            </div>

            <div className="flex items-center rounded-md bg-slate-100 p-0.5 dark:bg-slate-800">
              {(['es-ES', 'es-CO'] as const).map((loc) => (
                <button
                  key={loc}
                  type="button"
                  onClick={() => onLocaleChange(loc)}
                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-medium transition-colors ${
                    locale === loc
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {loc === 'es-ES' ? 'ES' : 'CO'}
                </button>
              ))}
            </div>
          </div>

          <p className="mt-2 min-h-[2.25rem] text-xs leading-relaxed text-slate-700 dark:text-slate-300">
            {interimTranscript ||
              'Habla ahora, por ejemplo: "Abre el proyecto de Juan y agrega una tarea..."'}
          </p>
        </div>
      )}

      {/* Speaking HUD */}
      {isSpeaking && !isListening && (
        <div className="flex items-center gap-3 rounded-xl border border-indigo-200 bg-white px-3.5 py-2 shadow-lg dark:border-indigo-900/60 dark:bg-slate-900">
          <Volume2 className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
            Respondiendo por voz...
          </span>
          <button
            type="button"
            onClick={onStopSpeaking}
            className="rounded-md bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Detener
          </button>
        </div>
      )}

      {/* Main Floating Microphone Button */}
      <div className="flex items-center gap-2">
        {!isListening && (
          <button
            type="button"
            onClick={() =>
              onLocaleChange(locale === 'es-ES' ? 'es-CO' : 'es-ES')
            }
            title="Cambiar variante de español (es-ES / es-CO)"
            className="hidden rounded-xl border border-slate-200 bg-white/95 px-2.5 py-2 font-mono text-[11px] font-medium text-slate-600 shadow-md backdrop-blur-xs transition-colors hover:bg-slate-50 sm:inline-flex dark:border-slate-800 dark:bg-slate-900/95 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {locale}
          </button>
        )}

        <button
          type="button"
          onClick={onToggleListening}
          disabled={!isSupported && !isListening}
          title={
            !isSupported
              ? 'Reconocimiento de voz no disponible en este navegador'
              : isListening
                ? 'Finalizar y enviar comando de voz'
                : 'Activar Modo Voz'
          }
          className={`inline-flex items-center gap-2 rounded-2xl px-4 py-3 text-xs font-semibold shadow-lg transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 whitespace-nowrap shrink-0 ${
            isListening
              ? 'bg-rose-600 text-white hover:bg-rose-700'
              : isProcessing
                ? 'bg-slate-900 text-white dark:bg-slate-800'
                : 'bg-indigo-600 text-white hover:bg-indigo-700'
          }`}
        >
          {isListening ? (
            <>
              <Square className="h-4 w-4 fill-current" />
              <span>Escuchando (Detener)</span>
            </>
          ) : (
            <>
              <Mic className="h-4 w-4" />
              <span>Modo Voz</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
