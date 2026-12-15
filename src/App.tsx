import React, {useCallback, useEffect, useState} from 'react';
import {
  AudioLines,
  Bot,
  CheckCircle2,
  Database,
  Lock,
  LogOut,
  Menu,
  Moon,
  RefreshCw,
  Sun,
} from 'lucide-react';
import {WorkspaceProvider, useWorkspace} from './context/WorkspaceContext';
import {Sidebar} from './components/Sidebar';
import {KanbanBoard} from './components/KanbanBoard';
import {AgentDrawer} from './components/AgentDrawer';
import {VoiceControlBar} from './components/VoiceControlBar';
import {LiveConversationView} from './components/LiveConversationView';
import {VoiceProfileModal} from './components/VoiceProfileModal';
import {AuthGate} from './components/AuthGate';
import {
  EditClientModal,
  NewClientModal,
  NewProjectModal,
  SupabaseConfigModal,
  TaskModal,
} from './components/Modals';
import {useMcpAgent} from './hooks/useMcpAgent';
import {useVoiceControl} from './hooks/useVoiceControl';
import {useGeminiLive} from './hooks/useGeminiLive';
import {useWakeWord} from './hooks/useWakeWord';
import {
  getStoredVoiceProfile,
  getVoiceLockEnabled,
  setVoiceLockEnabled as persistVoiceLockEnabled,
  type VoiceProfile,
} from './lib/voiceProfile';
import type {Client, ColumnStatus, Task} from './types/kanban';

function WorkspaceShell() {
  const {
    mode,
    realtimeStatus,
    authStatus,
    authUser,
    isRefreshing,
    errorMessage,
    clients,
    projects,
    activeClientId,
    activeProjectId,
    refreshWorkspace,
    signOut,
  } = useWorkspace();

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('kairo_theme');
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
      localStorage.setItem('kairo_theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('kairo_theme', 'light');
    }
  }, [isDark]);

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [agentDrawerOpen, setAgentDrawerOpen] = useState(true);
  const [supabaseModalOpen, setSupabaseModalOpen] = useState(false);
  const [newClientModalOpen, setNewClientModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [newProjectModalOpen, setNewProjectModalOpen] = useState(false);
  const [taskModalState, setTaskModalState] = useState<{
    isOpen: boolean;
    task: Task | null;
    defaultColumn: ColumnStatus;
  }>({
    isOpen: false,
    task: null,
    defaultColumn: 'todo',
  });

  const [standbyEnabled, setStandbyEnabled] = useState(false);
  const [voiceProfileModalOpen, setVoiceProfileModalOpen] = useState(false);
  const [voiceProfile, setVoiceProfile] = useState<VoiceProfile | null>(() =>
    getStoredVoiceProfile(),
  );
  const [voiceLockEnabled, setVoiceLockEnabled] = useState<boolean>(() =>
    getVoiceLockEnabled(),
  );

  const handleToggleVoiceLock = useCallback((next: boolean) => {
    setVoiceLockEnabled(next);
    persistVoiceLockEnabled(next);
  }, []);

  const speakRef = React.useRef<(text: string) => void>(() => {});
  const handleAssistantReply = useCallback((replyText: string) => {
    speakRef.current(replyText);
  }, []);

  const {messages, isProcessing, liveToolCalls, sendCommand, clearChat} =
    useMcpAgent(handleAssistantReply);

  const handleVoiceTranscript = useCallback(
    (transcript: string) => {
      setAgentDrawerOpen(true);
      void sendCommand(transcript, {isVoice: true});
    },
    [sendCommand],
  );

  const voice = useVoiceControl(handleVoiceTranscript);
  speakRef.current = voice.speak;

  const geminiLive = useGeminiLive({
    onPausedToStandby: () => {
      setStandbyEnabled(true);
    },
    voiceLockEnabled,
    voiceProfile,
  });

  const activeClient = clients.find((c) => c.id === activeClientId) ?? null;
  const activeProject = projects.find((p) => p.id === activeProjectId) ?? null;

  const isWorkspaceUnlocked =
    mode === 'demo' || authStatus === 'authenticated';

  const activeContextLabel = [activeClient?.name, activeProject?.title]
    .filter(Boolean)
    .join(' · ');

  const handleStartLive = useCallback(() => {
    voice.stopSpeaking();
    voice.stopListening();
    void geminiLive.startSession({greetOnWake: false});
  }, [geminiLive, voice]);

  const handleWakeToLive = useCallback(() => {
    voice.stopSpeaking();
    voice.stopListening();
    void geminiLive.startSession({greetOnWake: true});
  }, [geminiLive, voice]);

  const handlePauseToStandby = useCallback(() => {
    setStandbyEnabled(true);
    geminiLive.stopSession();
  }, [geminiLive]);

  const handleEndLive = useCallback(() => {
    setStandbyEnabled(false);
    geminiLive.stopSession();
  }, [geminiLive]);

  const wakeWord = useWakeWord({
    enabled:
      isWorkspaceUnlocked &&
      standbyEnabled &&
      !voiceProfileModalOpen &&
      !voice.isListening,
    isLiveActive: geminiLive.isActive,
    voiceLockEnabled,
    voiceProfile,
    onWakeDetected: handleWakeToLive,
  });

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Top Bar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-5 dark:border-slate-800 dark:bg-slate-950">
        {/* Left: Wordmark & Breadcrumbs */}
        <div className="flex min-w-0 items-center gap-3">
          {isWorkspaceUnlocked && (
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Abrir menú de clientes y proyectos"
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Menu className="h-5 w-5" />
            </button>
          )}

          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 dark:text-white">
            Kairo
          </span>

          {isWorkspaceUnlocked && (activeClient || activeProject) && (
            <nav
              aria-label="Ruta del proyecto"
              className="hidden min-w-0 items-center gap-2 text-xs text-slate-500 sm:flex dark:text-slate-400"
            >
              <span
                aria-hidden="true"
                className="text-slate-300 dark:text-slate-700"
              >
                /
              </span>
              {activeClient && (
                <span className="max-w-[150px] truncate font-medium text-slate-700 dark:text-slate-300">
                  {activeClient.name}
                </span>
              )}
              {activeProject && (
                <>
                  <span
                    aria-hidden="true"
                    className="text-slate-300 dark:text-slate-700"
                  >
                    /
                  </span>
                  <span className="max-w-[200px] truncate text-slate-600 dark:text-slate-400">
                    {activeProject.title}
                  </span>
                </>
              )}
            </nav>
          )}
        </div>

        {/* Right: Auth State Indicator, Data Config, Theme Switch, Live Voice & AI Drawer */}
        <div className="flex items-center gap-2.5 shrink-0">
          {mode === 'supabase' && (
            <div className="flex items-center gap-2 text-xs whitespace-nowrap shrink-0">
              {authStatus === 'authenticated' && authUser ? (
                <>
                  <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    <span>Sesión iniciada</span>
                  </span>
                  <span
                    aria-hidden="true"
                    className="hidden text-slate-300 md:inline dark:text-slate-700"
                  >
                    ·
                  </span>
                  <span className="hidden max-w-[160px] truncate text-slate-600 md:inline dark:text-slate-300">
                    {authUser.email}
                  </span>
                  <button
                    type="button"
                    onClick={() => void signOut()}
                    title="Cerrar sesión"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Cerrar sesión</span>
                  </button>
                </>
              ) : (
                <span className="inline-flex items-center gap-1.5 font-medium text-amber-700 dark:text-amber-400">
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {authStatus === 'checking'
                      ? 'Verificando sesión...'
                      : 'Sesión cerrada'}
                  </span>
                </span>
              )}
            </div>
          )}

          {mode === 'supabase' && authStatus === 'authenticated' && (
            <div className="hidden items-center gap-1.5 px-1 text-xs text-slate-500 xl:flex dark:text-slate-400">
              <span
                aria-hidden="true"
                className="text-slate-300 dark:text-slate-700"
              >
                ·
              </span>
              <span>
                {realtimeStatus === 'connected'
                  ? 'Realtime activo'
                  : realtimeStatus === 'connecting'
                    ? 'Sincronizando...'
                    : 'Error de canal'}
              </span>
              <button
                type="button"
                onClick={() => void refreshWorkspace()}
                title="Refrescar tablero ahora"
                aria-label="Refrescar tablero ahora"
                className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <RefreshCw
                  className={`h-3 w-3 ${isRefreshing ? 'animate-spin' : ''}`}
                />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setSupabaseModalOpen(true)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              mode === 'demo'
                ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-950/70'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <Database className="h-3.5 w-3.5" />
            <span>
              {mode === 'demo' ? 'Configurar Supabase' : 'Supabase'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setIsDark((d) => !d)}
            aria-label={
              isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'
            }
            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          {isWorkspaceUnlocked && (
            <>
              <button
                type="button"
                onClick={handleStartLive}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700 transition-colors hover:bg-indigo-100 dark:border-indigo-800/70 dark:bg-indigo-950/50 dark:text-indigo-300 dark:hover:bg-indigo-950 whitespace-nowrap shrink-0"
              >
                <AudioLines className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Aura Live</span>
              </button>

              <button
                type="button"
                onClick={() => setAgentDrawerOpen((open) => !open)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  agentDrawerOpen
                    ? 'bg-indigo-600 text-white hover:bg-indigo-700'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                <Bot className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Aura</span>
              </button>
            </>
          )}
        </div>
      </header>

      {/* Optional Supabase Connection Error Banner */}
      {isWorkspaceUnlocked && errorMessage && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-200 bg-rose-50 px-5 py-2 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
          <span>Error de conexión con Supabase: {errorMessage}</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void refreshWorkspace()}
              className="inline-flex items-center gap-1 font-medium underline"
            >
              <RefreshCw className="h-3 w-3" /> Reintentar
            </button>
            <button
              type="button"
              onClick={() => setSupabaseModalOpen(true)}
              className="font-medium underline"
            >
              Configurar Supabase
            </button>
          </div>
        </div>
      )}

      {/* Auth Gate vs. Main 3-Pane Workspace */}
      {!isWorkspaceUnlocked ? (
        <AuthGate onOpenSupabaseConfig={() => setSupabaseModalOpen(true)} />
      ) : (
        <>
          <div className="flex min-h-0 flex-1 overflow-hidden">
            <Sidebar
              isOpenMobile={mobileSidebarOpen}
              onCloseMobile={() => setMobileSidebarOpen(false)}
              onOpenNewClient={() => setNewClientModalOpen(true)}
              onEditClient={(client) => setEditingClient(client)}
              onOpenNewProject={() => setNewProjectModalOpen(true)}
            />

            <KanbanBoard
              onOpenNewTask={(col = 'todo') =>
                setTaskModalState({
                  isOpen: true,
                  task: null,
                  defaultColumn: col,
                })
              }
              onEditTask={(task) =>
                setTaskModalState({
                  isOpen: true,
                  task,
                  defaultColumn: task.column_status,
                })
              }
              onOpenNewProject={() => setNewProjectModalOpen(true)}
            />

            <AgentDrawer
              isOpen={agentDrawerOpen}
              onClose={() => setAgentDrawerOpen(false)}
              messages={messages}
              isProcessing={isProcessing}
              liveToolCalls={liveToolCalls}
              onSendMessage={(txt) => void sendCommand(txt)}
              onClearChat={clearChat}
              autoSpeak={voice.autoSpeak}
              onToggleAutoSpeak={() => voice.setAutoSpeak((v) => !v)}
              isListening={voice.isListening}
              onToggleListening={voice.toggleListening}
              onStartLiveMode={handleStartLive}
            />
          </div>

          {!geminiLive.isActive && (
            <VoiceControlBar
              onStartLiveConversation={handleStartLive}
              drawerOpen={agentDrawerOpen}
              standbySupported={wakeWord.isSupported}
              standbyEnabled={standbyEnabled}
              isListeningStandby={wakeWord.isListeningStandby}
              onToggleStandby={() => setStandbyEnabled((s) => !s)}
              voiceLockActive={Boolean(voiceProfile && voiceLockEnabled)}
              hasVoiceProfile={Boolean(voiceProfile)}
              onOpenVoiceProfile={() => setVoiceProfileModalOpen(true)}
              rejectedNotice={wakeWord.rejectedNotice}
              standbyError={wakeWord.standbyError}
            />
          )}
        </>
      )}

      {/* Full-Screen Gemini Live Conversational Voice Face Overlay */}
      <LiveConversationView
        isOpen={geminiLive.isActive}
        phase={geminiLive.phase}
        isMuted={geminiLive.isMuted}
        voiceName={geminiLive.voiceName}
        userCaption={geminiLive.userCaption}
        aiCaption={geminiLive.aiCaption}
        activityLabel={geminiLive.activityLabel}
        lastActionNotice={geminiLive.lastActionNotice}
        externalVoiceNotice={geminiLive.externalVoiceNotice}
        voiceGuardEnabled={geminiLive.voiceGuardEnabled}
        errorMessage={geminiLive.errorMessage}
        inputLevelRef={geminiLive.inputLevelRef}
        outputLevelRef={geminiLive.outputLevelRef}
        activeContextLabel={activeContextLabel}
        onToggleMute={geminiLive.toggleMute}
        onPauseToStandby={handlePauseToStandby}
        onEndCall={handleEndLive}
        onRetry={handleStartLive}
        onChangeVoice={geminiLive.changeVoice}
      />

      {/* Modals */}
      <VoiceProfileModal
        isOpen={voiceProfileModalOpen}
        onClose={() => setVoiceProfileModalOpen(false)}
        voiceProfile={voiceProfile}
        voiceLockEnabled={voiceLockEnabled}
        onProfileChange={setVoiceProfile}
        onToggleVoiceLock={handleToggleVoiceLock}
      />
      <SupabaseConfigModal
        isOpen={supabaseModalOpen}
        onClose={() => setSupabaseModalOpen(false)}
      />
      <NewClientModal
        isOpen={newClientModalOpen}
        onClose={() => setNewClientModalOpen(false)}
      />
      <EditClientModal
        isOpen={editingClient !== null}
        client={editingClient}
        onClose={() => setEditingClient(null)}
      />
      <NewProjectModal
        isOpen={newProjectModalOpen}
        onClose={() => setNewProjectModalOpen(false)}
      />
      <TaskModal
        isOpen={taskModalState.isOpen}
        task={taskModalState.task}
        defaultColumn={taskModalState.defaultColumn}
        onClose={() =>
          setTaskModalState((prev) => ({...prev, isOpen: false, task: null}))
        }
      />
    </div>
  );
}

export default function App() {
  return (
    <WorkspaceProvider>
      <WorkspaceShell />
    </WorkspaceProvider>
  );
}
