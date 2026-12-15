import React, {useEffect, useRef, useState} from 'react';
import {
  AudioLines,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Loader2,
  Mic,
  MicOff,
  Send,
  Terminal,
  Trash2,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from 'lucide-react';
import {useWorkspace} from '../context/WorkspaceContext';
import type {ChatMessage, McpToolExecutionRecord} from '../types/kanban';

interface AgentDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  messages: ChatMessage[];
  isProcessing: boolean;
  liveToolCalls: McpToolExecutionRecord[];
  onSendMessage: (text: string) => void;
  onClearChat: () => void;
  autoSpeak: boolean;
  onToggleAutoSpeak: () => void;
  isListening: boolean;
  onToggleListening: () => void;
  onStartLiveMode: () => void;
}

const EXAMPLE_COMMANDS = [
  'Abre el proyecto de Juan, agrega la tarea entregar propuesta en prioridad alta y dime qué nos falta por terminar',
  'Mueve la tarea de diseño a En progreso para Carlos',
  'Crea un cliente nuevo llamado Laura Gómez de Estudio Aura con su proyecto Web Corporativa',
];

function ToolCallsVisor({
  records,
  defaultExpanded = false,
}: {
  records: McpToolExecutionRecord[];
  defaultExpanded?: boolean;
}) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const [expandedPayloadId, setExpandedPayloadId] = useState<string | null>(
    null,
  );

  if (records.length === 0) return null;

  return (
    <div className="mt-2.5 rounded-lg border border-slate-200 bg-slate-50/90 dark:border-slate-800 dark:bg-slate-950/70">
      <button
        type="button"
        onClick={() => setIsExpanded((v) => !v)}
        className="flex w-full items-center justify-between px-3 py-2 text-left text-[11px] font-semibold text-slate-600 transition-colors hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100"
      >
        <span className="inline-flex items-center gap-1.5">
          <Terminal className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
          <span>Herramientas MCP ejecutadas</span>
          <span className="font-mono text-slate-400 tabular-nums dark:text-slate-500">
            ({records.length})
          </span>
        </span>
        {isExpanded ? (
          <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
        )}
      </button>

      {isExpanded && (
        <div className="divide-y divide-slate-200/80 border-t border-slate-200/80 dark:divide-slate-800/80 dark:border-slate-800/80">
          {records.map((rec) => {
            const showPayload = expandedPayloadId === rec.id;
            return (
              <div key={rec.id} className="px-3 py-2 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-1.5">
                    {rec.status === 'success' ? (
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    ) : rec.status === 'error' ? (
                      <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
                    ) : (
                      <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-indigo-600 dark:text-indigo-400" />
                    )}
                    <div className="min-w-0">
                      <div className="font-mono text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                        {rec.toolName}
                      </div>
                      <p className="mt-0.5 text-[11px] leading-snug text-slate-600 dark:text-slate-400">
                        {rec.summary}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-slate-400 tabular-nums dark:text-slate-500">
                    {rec.timestamp}
                  </span>
                </div>

                {Object.keys(rec.args).length > 0 && (
                  <div className="mt-1 pl-5">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedPayloadId(showPayload ? null : rec.id)
                      }
                      className="text-[10px] font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                    >
                      {showPayload ? 'Ocultar argumentos' : 'Ver argumentos'}
                    </button>
                    {showPayload && (
                      <pre className="mt-1 overflow-x-auto rounded-md bg-slate-900 p-2 font-mono text-[10px] text-slate-100 dark:bg-black/60">
                        {JSON.stringify(rec.args, null, 2)}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function AgentDrawer({
  isOpen,
  onClose,
  messages,
  isProcessing,
  liveToolCalls,
  onSendMessage,
  onClearChat,
  autoSpeak,
  onToggleAutoSpeak,
  isListening,
  onToggleListening,
  onStartLiveMode,
}: AgentDrawerProps) {
  const {agentLogs} = useWorkspace();
  const [activeTab, setActiveTab] = useState<'chat' | 'logs'>('chat');
  const [inputValue, setInputValue] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isOpen && activeTab === 'chat') {
      endRef.current?.scrollIntoView({behavior: 'smooth'});
    }
  }, [messages, liveToolCalls, isOpen, activeTab]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputValue.trim() || isProcessing) return;
    onSendMessage(inputValue);
    setInputValue('');
  };

  return (
    <aside className="fixed inset-y-0 right-0 z-40 flex w-full flex-col border-l border-slate-200 bg-white shadow-xl sm:w-[400px] lg:static lg:z-auto lg:shadow-none dark:border-slate-800 dark:bg-slate-950">
      {/* Drawer Header */}
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <Bot className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Aura (MCP)
          </h2>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onStartLiveMode}
            title="Iniciar conversación de voz continua con Aura Live"
            className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2 py-1 text-[11px] font-medium text-indigo-700 transition-colors hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-950"
          >
            <AudioLines className="h-3.5 w-3.5" />
            <span>Live</span>
          </button>

          <button
            type="button"
            onClick={onToggleAutoSpeak}
            title={
              autoSpeak
                ? 'Silenciar respuestas por voz'
                : 'Activar lectura por voz'
            }
            aria-label={
              autoSpeak
                ? 'Silenciar respuestas por voz'
                : 'Activar lectura por voz'
            }
            className={`rounded-lg p-1.5 transition-colors ${
              autoSpeak
                ? 'text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/50'
                : 'text-slate-400 hover:bg-slate-100 dark:text-slate-500 dark:hover:bg-slate-800'
            }`}
          >
            {autoSpeak ? (
              <Volume2 className="h-4 w-4" />
            ) : (
              <VolumeX className="h-4 w-4" />
            )}
          </button>

          <button
            type="button"
            onClick={onClearChat}
            title="Limpiar conversación"
            aria-label="Limpiar conversación"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <Trash2 className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar asistente"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Tab Switcher */}
      <div className="border-b border-slate-200 px-4 py-2 dark:border-slate-800">
        <div className="grid grid-cols-2 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
              activeTab === 'chat'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            Conversación
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('logs')}
            className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
              activeTab === 'logs'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            Historial MCP ({agentLogs.length})
          </button>
        </div>
      </div>

      {activeTab === 'chat' ? (
        <>
          {/* Chat Messages */}
          <div className="flex-1 space-y-4 overflow-y-auto p-4 custom-scrollbar">
            {messages.length === 0 && !isProcessing ? (
              <div className="space-y-4 py-4">
                <div className="space-y-2.5">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Aura · Control inteligente por texto o voz
                  </h3>
                  <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    Aura verifica el estado real del tablero antes de ejecutar
                    cambios. Di “Oye Aura” cuando actives el modo espera o
                    “Es todo por ahora, Aura” para pausarla.
                  </p>
                  <button
                    type="button"
                    onClick={onStartLiveMode}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-3.5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-700"
                  >
                    <AudioLines className="h-4 w-4" />
                    <span>Hablar con Aura en vivo</span>
                  </button>
                </div>

                <div className="space-y-2">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Comandos compuestos de ejemplo
                  </div>
                  {EXAMPLE_COMMANDS.map((cmd, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => onSendMessage(cmd)}
                      className="block w-full rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-left text-xs leading-relaxed text-slate-700 transition-colors hover:border-indigo-300 hover:bg-indigo-50/40 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300 dark:hover:border-indigo-800 dark:hover:bg-indigo-950/30"
                    >
                      “{cmd}”
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-indigo-600 text-white'
                        : 'border border-slate-200 bg-white text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200'
                    }`}
                  >
                    {msg.isVoice && msg.role === 'user' && (
                      <div className="mb-1 inline-flex items-center gap-1 text-[10px] text-indigo-100">
                        <Mic className="h-3 w-3" />
                        <span>Comando de voz</span>
                      </div>
                    )}
                    <p className="whitespace-pre-wrap">{msg.text}</p>

                    {msg.toolCalls && msg.toolCalls.length > 0 && (
                      <ToolCallsVisor records={msg.toolCalls} />
                    )}
                  </div>
                  <span className="mt-1 px-1 font-mono text-[10px] text-slate-400 tabular-nums dark:text-slate-500">
                    {msg.timestamp}
                  </span>
                </div>
              ))
            )}

            {/* Live Tool Execution Stream */}
            {isProcessing && (
              <div className="flex flex-col items-start">
                <div className="w-full rounded-2xl border border-slate-200 bg-white p-3.5 text-xs dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600 dark:text-indigo-400" />
                    <span>Sincronizando con herramientas MCP...</span>
                  </div>
                  {liveToolCalls.length > 0 && (
                    <ToolCallsVisor
                      records={liveToolCalls}
                      defaultExpanded={true}
                    />
                  )}
                </div>
              </div>
            )}

            <div ref={endRef} />
          </div>

          {/* Chat Input */}
          <form
            onSubmit={handleSubmit}
            className="border-t border-slate-200 p-3 dark:border-slate-800"
          >
            <div className="flex items-end gap-2">
              <textarea
                rows={2}
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSubmit(e);
                  }
                }}
                placeholder="Escribe o dicta una instrucción MCP..."
                className="flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-slate-950"
              />

              <button
                type="button"
                onClick={onToggleListening}
                aria-label={isListening ? 'Detener micrófono' : 'Hablar'}
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
                  isListening
                    ? 'bg-rose-600 text-white'
                    : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {isListening ? (
                  <MicOff className="h-4 w-4" />
                ) : (
                  <Mic className="h-4 w-4" />
                )}
              </button>

              <button
                type="submit"
                disabled={isProcessing || !inputValue.trim()}
                aria-label="Enviar mensaje"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white transition-colors hover:bg-indigo-700 disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
          </form>
        </>
      ) : (
        /* Agent Logs Tab */
        <div className="flex-1 overflow-y-auto p-4 custom-scrollbar">
          {agentLogs.length === 0 ? (
            <div className="py-12 text-center">
              <Terminal className="mx-auto h-6 w-6 text-slate-400" />
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Aún no hay ejecuciones registradas en agent_logs.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {agentLogs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/60"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                      {log.tool_name}
                    </span>
                    {log.created_at && (
                      <span className="font-mono text-[10px] text-slate-400 tabular-nums dark:text-slate-500">
                        {new Date(log.created_at).toLocaleTimeString('es-ES', {
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                    {log.summary}
                  </p>
                  {log.payload && Object.keys(log.payload).length > 0 && (
                    <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-900 p-2 font-mono text-[10px] text-slate-200 dark:bg-black/60">
                      {JSON.stringify(log.payload, null, 2)}
                    </pre>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
