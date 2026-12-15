import React from 'react';
import {AudioLines, Ear, EarOff, ShieldCheck} from 'lucide-react';

interface VoiceControlBarProps {
  onStartLiveConversation: () => void;
  drawerOpen: boolean;
  standbySupported: boolean;
  standbyEnabled: boolean;
  isListeningStandby: boolean;
  onToggleStandby: () => void;
  voiceLockActive: boolean;
  hasVoiceProfile: boolean;
  onOpenVoiceProfile: () => void;
  rejectedNotice: string | null;
  standbyError: string | null;
}

export function VoiceControlBar({
  onStartLiveConversation,
  drawerOpen,
  standbySupported,
  standbyEnabled,
  isListeningStandby,
  onToggleStandby,
  voiceLockActive,
  hasVoiceProfile,
  onOpenVoiceProfile,
  rejectedNotice,
  standbyError,
}: VoiceControlBarProps) {
  const positionClass = drawerOpen
    ? 'bottom-5 left-1/2 -translate-x-1/2 lg:left-[calc(50%-56px)]'
    : 'bottom-5 left-1/2 -translate-x-1/2';

  const notice = standbyError || rejectedNotice;

  return (
    <div
      className={`fixed z-30 flex flex-col items-center gap-2 transition-all duration-200 ${positionClass}`}
    >
      {notice && (
        <div
          className={`max-w-xs rounded-xl border px-3 py-1.5 text-center text-[11px] font-medium shadow-md backdrop-blur-xs ${
            standbyError
              ? 'border-rose-200 bg-rose-50/95 text-rose-700 dark:border-rose-900/70 dark:bg-rose-950/90 dark:text-rose-200'
              : 'border-amber-200 bg-amber-50/95 text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/90 dark:text-amber-200'
          }`}
        >
          {notice}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-slate-200/80 bg-white/90 p-1.5 shadow-lg backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/90">
        <button
          type="button"
          onClick={onStartLiveConversation}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 whitespace-nowrap shrink-0"
        >
          <AudioLines className="h-4 w-4" />
          <span>Hablar con Aura (Live)</span>
        </button>

        {standbySupported && (
          <button
            type="button"
            onClick={onToggleStandby}
            title={
              standbyEnabled
                ? 'Aura está escuchando "Oye Aura" en espera. Toca para pausar.'
                : 'Activar escucha continua para despertar con "Oye Aura"'
            }
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              standbyEnabled
                ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-950'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            {standbyEnabled ? (
              <>
                <span className="relative flex h-2 w-2">
                  {isListeningStandby && (
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  )}
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                </span>
                <Ear className="h-3.5 w-3.5" />
                <span>Escuchando “Oye Aura”</span>
              </>
            ) : (
              <>
                <EarOff className="h-3.5 w-3.5" />
                <span>Activar “Oye Aura”</span>
              </>
            )}
          </button>
        )}

        <button
          type="button"
          onClick={onOpenVoiceProfile}
          title={
            voiceLockActive
              ? 'Filtro "Solo voz de Antonio" activo — toca para recalibrar o ajustar'
              : hasVoiceProfile
                ? 'Perfil de Antonio guardado (desactivado)'
                : 'Calibrar "Solo mi voz" para reconocer solo a Antonio'
          }
          className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            voiceLockActive
              ? 'bg-sky-50 text-sky-700 hover:bg-sky-100 dark:bg-sky-950/60 dark:text-sky-300 dark:hover:bg-sky-950'
              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
          }`}
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>{voiceLockActive ? 'Solo Antonio (ON)' : 'Solo mi voz'}</span>
        </button>
      </div>
    </div>
  );
}
