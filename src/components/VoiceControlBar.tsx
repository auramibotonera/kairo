import React from 'react';
import {AudioLines} from 'lucide-react';

interface VoiceControlBarProps {
  onStartLiveConversation: () => void;
  drawerOpen: boolean;
}

export function VoiceControlBar({
  onStartLiveConversation,
  drawerOpen,
}: VoiceControlBarProps) {
  const positionClass = drawerOpen
    ? 'bottom-5 left-1/2 -translate-x-1/2 lg:left-[calc(50%-56px)]'
    : 'bottom-5 left-1/2 -translate-x-1/2';

  return (
    <div
      className={`fixed z-30 flex items-center gap-2 transition-all duration-200 ${positionClass}`}
    >
      <button
        type="button"
        onClick={onStartLiveConversation}
        className="inline-flex items-center gap-2 rounded-2xl bg-indigo-600 px-4 py-3 text-xs font-semibold text-white shadow-lg transition-all hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 whitespace-nowrap shrink-0"
      >
        <AudioLines className="h-4 w-4" />
        <span>Hablar con Kairo (Live)</span>
      </button>
    </div>
  );
}
