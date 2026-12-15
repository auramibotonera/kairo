import {useCallback, useEffect, useRef, useState} from 'react';
import {useWorkspace} from '../context/WorkspaceContext';
import {executeMcpTool, type McpToolHandlers} from '../mcp/mcpToolsRegistry';
import {
  compareVoiceToProfile,
  extractSpectralFrame,
  LIVE_GUARD_THRESHOLD,
  type VoiceProfile,
} from '../lib/voiceProfile';

export type LivePhase =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'error';

export type LiveVoiceName = 'Zephyr' | 'Kore' | 'Puck' | 'Aoede';

const TOOL_STATUS_LABELS: Record<string, string> = {
  get_workspace_snapshot: 'Revisando tus clientes, proyectos y tareas...',
  create_client: 'Registrando nuevo cliente...',
  create_project: 'Creando nuevo proyecto...',
  update_project_description: 'Actualizando proyecto...',
  create_task: 'Agregando tarea al tablero...',
  move_or_update_task: 'Actualizando tarea...',
  delete_task: 'Eliminando tarea...',
  navigate_ui: 'Abriendo proyecto en pantalla...',
};

function downsampleTo16k(
  input: Float32Array,
  sourceSampleRate: number,
): Float32Array {
  if (sourceSampleRate === 16000) return input;
  const ratio = sourceSampleRate / 16000;
  const newLength = Math.max(1, Math.round(input.length / ratio));
  const result = new Float32Array(newLength);
  for (let i = 0; i < newLength; i += 1) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j += 1) {
      sum += input[j];
      count += 1;
    }
    result[i] = count > 0 ? sum / count : input[Math.min(start, input.length - 1)];
  }
  return result;
}

function float32ToPcm16Base64(float32: Float32Array): string {
  const buffer = new ArrayBuffer(float32.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < float32.length; i += 1) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64Pcm16ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(bytes.length / 2);
  const float32 = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i += 1) {
    float32[i] = view.getInt16(i * 2, true) / 32768;
  }
  return float32;
}

export function useGeminiLive(options?: {
  onPausedToStandby?: () => void;
  voiceLockEnabled?: boolean;
  voiceProfile?: VoiceProfile | null;
}) {
  const workspace = useWorkspace();
  const onPausedRef = useRef(options?.onPausedToStandby);
  onPausedRef.current = options?.onPausedToStandby;

  const voiceLockRef = useRef(Boolean(options?.voiceLockEnabled));
  voiceLockRef.current = Boolean(options?.voiceLockEnabled);

  const voiceProfileRef = useRef<VoiceProfile | null>(
    options?.voiceProfile ?? null,
  );
  voiceProfileRef.current = options?.voiceProfile ?? null;

  const [isActive, setIsActive] = useState(false);
  const [phase, setPhase] = useState<LivePhase>('idle');
  const [isMuted, setIsMuted] = useState(false);
  const [voiceName, setVoiceName] = useState<LiveVoiceName>('Zephyr');
  const [userCaption, setUserCaption] = useState('');
  const [aiCaption, setAiCaption] = useState('');
  const [activityLabel, setActivityLabel] = useState('');
  const [lastActionNotice, setLastActionNotice] = useState<string | null>(null);
  const [externalVoiceNotice, setExternalVoiceNotice] = useState<string | null>(
    null,
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Audio level refs (0..1) sampled smoothly by animation loop without React re-renders
  const inputLevelRef = useRef(0);
  const outputLevelRef = useRef(0);
  const isMutedRef = useRef(false);
  isMutedRef.current = isMuted;

  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const inputAnalyserRef = useRef<AnalyserNode | null>(null);
  const outputAnalyserRef = useRef<AnalyserNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const phaseRef = useRef<LivePhase>('idle');
  const isExecutingToolsRef = useRef(false);
  const pendingPauseRef = useRef(false);
  const pauseTimerRef = useRef<number | null>(null);
  const liveSpeakerFramesRef = useRef<
    Array<{bands: number[]; centroidHz: number; lowMidRatio: number; ts: number}>
  >([]);
  const lastGuardSampleTsRef = useRef(0);
  const isExternalVoiceBlockedRef = useRef(false);
  const blockedNoticeTimerRef = useRef<number | null>(null);

  const setPhaseSafe = useCallback((next: LivePhase) => {
    phaseRef.current = next;
    setPhase(next);
    if (next !== 'listening') {
      liveSpeakerFramesRef.current = [];
      isExternalVoiceBlockedRef.current = false;
    }
  }, []);

  const handlersRef = useRef<McpToolHandlers>({
    getLatestSnapshot: workspace.getLatestSnapshot,
    createClient: workspace.createClient,
    createProject: workspace.createProject,
    updateProject: workspace.updateProject,
    createTask: workspace.createTask,
    updateTask: workspace.updateTask,
    deleteTask: workspace.deleteTask,
    navigateUi: workspace.navigateUi,
    logAgentTool: workspace.logAgentTool,
  });

  handlersRef.current = {
    getLatestSnapshot: workspace.getLatestSnapshot,
    createClient: workspace.createClient,
    createProject: workspace.createProject,
    updateProject: workspace.updateProject,
    createTask: workspace.createTask,
    updateTask: workspace.updateTask,
    deleteTask: workspace.deleteTask,
    navigateUi: workspace.navigateUi,
    logAgentTool: workspace.logAgentTool,
  };

  const clearAudioPlayback = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // ignore already stopped
      }
    }
    activeSourcesRef.current.clear();
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
  }, []);

  const stopSession = useCallback(() => {
    if (pauseTimerRef.current !== null) {
      window.clearTimeout(pauseTimerRef.current);
      pauseTimerRef.current = null;
    }
    pendingPauseRef.current = false;

    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    clearAudioPlayback();

    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }

    if (inputCtxRef.current) {
      void inputCtxRef.current.close();
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      void outputCtxRef.current.close();
      outputCtxRef.current = null;
    }

    inputAnalyserRef.current = null;
    outputAnalyserRef.current = null;
    inputLevelRef.current = 0;
    outputLevelRef.current = 0;

    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }

    if (blockedNoticeTimerRef.current !== null) {
      window.clearTimeout(blockedNoticeTimerRef.current);
      blockedNoticeTimerRef.current = null;
    }
    liveSpeakerFramesRef.current = [];
    isExternalVoiceBlockedRef.current = false;

    setIsActive(false);
    setPhaseSafe('idle');
    setIsMuted(false);
    setUserCaption('');
    setAiCaption('');
    setActivityLabel('');
    setExternalVoiceNotice(null);
  }, [clearAudioPlayback, setPhaseSafe]);

  const schedulePauseToStandby = useCallback(() => {
    if (!pendingPauseRef.current || pauseTimerRef.current !== null) return;
    pauseTimerRef.current = window.setTimeout(() => {
      pauseTimerRef.current = null;
      stopSession();
      onPausedRef.current?.();
    }, 550);
  }, [stopSession]);

  const startLevelMeter = useCallback(() => {
    const inputBuf = new Uint8Array(64);
    const outputBuf = new Uint8Array(64);
    let freqBytes: Uint8Array<ArrayBuffer> | null = null;

    const tick = () => {
      if (inputAnalyserRef.current && !isMutedRef.current) {
        inputAnalyserRef.current.getByteTimeDomainData(inputBuf);
        let sum = 0;
        for (let i = 0; i < inputBuf.length; i += 1) {
          const v = (inputBuf[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / inputBuf.length);
        inputLevelRef.current = Math.min(1, rms * 3.8);

        // Active speaker guard while listening when "Solo mi voz" is enabled
        if (
          voiceLockRef.current &&
          voiceProfileRef.current &&
          phaseRef.current === 'listening' &&
          inputCtxRef.current
        ) {
          const nowTs = Date.now();
          if (nowTs - lastGuardSampleTsRef.current >= 60) {
            lastGuardSampleTsRef.current = nowTs;
            if (
              !freqBytes ||
              freqBytes.length !== inputAnalyserRef.current.frequencyBinCount
            ) {
              freqBytes = new Uint8Array(
                inputAnalyserRef.current.frequencyBinCount,
              );
            }
            inputAnalyserRef.current.getByteFrequencyData(freqBytes);
            const frame = extractSpectralFrame(
              freqBytes,
              inputCtxRef.current.sampleRate,
              inputAnalyserRef.current.fftSize,
            );

            if (frame.energy > 0.08) {
              liveSpeakerFramesRef.current = [
                ...liveSpeakerFramesRef.current.filter(
                  (f) => nowTs - f.ts <= 1300,
                ),
                {
                  bands: frame.bands,
                  centroidHz: frame.centroidHz,
                  lowMidRatio: frame.lowMidRatio,
                  ts: nowTs,
                },
              ].slice(-18);

              if (liveSpeakerFramesRef.current.length >= 5) {
                const sim = compareVoiceToProfile(
                  liveSpeakerFramesRef.current,
                  voiceProfileRef.current,
                );
                if (sim < LIVE_GUARD_THRESHOLD) {
                  isExternalVoiceBlockedRef.current = true;
                  setExternalVoiceNotice(
                    `Voz distinta a la de Antonio (${Math.round(sim * 100)}%) — ignorada`,
                  );
                  if (blockedNoticeTimerRef.current !== null) {
                    window.clearTimeout(blockedNoticeTimerRef.current);
                  }
                  blockedNoticeTimerRef.current = window.setTimeout(() => {
                    isExternalVoiceBlockedRef.current = false;
                    setExternalVoiceNotice(null);
                  }, 2000);
                } else if (sim >= LIVE_GUARD_THRESHOLD + 0.02) {
                  isExternalVoiceBlockedRef.current = false;
                  setExternalVoiceNotice(null);
                }
              }
            }
          }
        }
      } else {
        inputLevelRef.current = 0;
      }

      if (outputAnalyserRef.current) {
        outputAnalyserRef.current.getByteTimeDomainData(outputBuf);
        let sum = 0;
        for (let i = 0; i < outputBuf.length; i += 1) {
          const v = (outputBuf[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / outputBuf.length);
        outputLevelRef.current = Math.min(1, rms * 3.5);
      } else {
        outputLevelRef.current = 0;
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }, []);

  const scheduleOutputAudio = useCallback(
    (base64Pcm: string) => {
      const ctx = outputCtxRef.current;
      const analyser = outputAnalyserRef.current;
      if (!ctx || !analyser) return;

      if (ctx.state === 'suspended') {
        void ctx.resume();
      }

      const samples = base64Pcm16ToFloat32(base64Pcm);
      if (samples.length === 0) return;

      const audioBuffer = ctx.createBuffer(1, samples.length, 24000);
      audioBuffer.getChannelData(0).set(samples);

      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(analyser);

      const now = ctx.currentTime;
      const startTime = Math.max(now + 0.02, nextStartTimeRef.current);
      nextStartTimeRef.current = startTime + audioBuffer.duration;

      activeSourcesRef.current.add(source);
      if (!isExecutingToolsRef.current) {
        setPhaseSafe('speaking');
      }

      source.onended = () => {
        activeSourcesRef.current.delete(source);
        if (
          activeSourcesRef.current.size === 0 &&
          !isExecutingToolsRef.current
        ) {
          if (pendingPauseRef.current) {
            schedulePauseToStandby();
          } else if (phaseRef.current === 'speaking') {
            setPhaseSafe('listening');
          }
        }
      };

      source.start(startTime);
    },
    [schedulePauseToStandby, setPhaseSafe],
  );

  const startSession = useCallback(
    async (startOpts?: {selectedVoice?: LiveVoiceName; greetOnWake?: boolean}) => {
      stopSession();

      const activeVoice = startOpts?.selectedVoice ?? voiceName;
      const greetOnWake = Boolean(startOpts?.greetOnWake);
      setIsActive(true);
      setPhaseSafe('connecting');
      setErrorMessage(null);
      setLastActionNotice(null);
      setUserCaption('');
      setAiCaption('');
      setActivityLabel('Conectando micrófono con Aura Live...');

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        streamRef.current = stream;

        const inputCtx = new AudioContext({sampleRate: 16000});
        const outputCtx = new AudioContext({sampleRate: 24000});
        if (inputCtx.state === 'suspended') await inputCtx.resume();
        if (outputCtx.state === 'suspended') await outputCtx.resume();

        inputCtxRef.current = inputCtx;
        outputCtxRef.current = outputCtx;
        nextStartTimeRef.current = outputCtx.currentTime;

        const inputAnalyser = inputCtx.createAnalyser();
        inputAnalyser.fftSize = 1024;
        inputAnalyserRef.current = inputAnalyser;

        const outputAnalyser = outputCtx.createAnalyser();
        outputAnalyser.fftSize = 128;
        outputAnalyser.connect(outputCtx.destination);
        outputAnalyserRef.current = outputAnalyser;

        startLevelMeter();

        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const ws = new WebSocket(`${protocol}//${window.location.host}/api/live`);
        wsRef.current = ws;

        ws.onopen = async () => {
          const snapshot = await handlersRef.current.getLatestSnapshot();
          ws.send(
            JSON.stringify({
              type: 'start',
              activeClientId: snapshot.activeContext.activeClientId,
              activeProjectId: snapshot.activeContext.activeProjectId,
              voiceName: activeVoice,
              greetOnWake,
              localHour: new Date().getHours(),
            }),
          );
        };

        ws.onmessage = async (event) => {
          const msg = JSON.parse(event.data as string) as {
            type: string;
            data?: string;
            text?: string;
            message?: string;
            calls?: Array<{
              id?: string;
              name: string;
              args?: Record<string, unknown>;
            }>;
          };

          if (msg.type === 'ready') {
            setActivityLabel('');
            setPhaseSafe('listening');

            // Hook mic stream to 16kHz PCM WebSocket sender
            const source = inputCtx.createMediaStreamSource(stream);
            const processor = inputCtx.createScriptProcessor(4096, 1, 1);
            processorRef.current = processor;

            source.connect(inputAnalyser);
            inputAnalyser.connect(processor);
            // Connect through muted gain so script processor fires without mic echo
            const silentGain = inputCtx.createGain();
            silentGain.gain.value = 0;
            processor.connect(silentGain);
            silentGain.connect(inputCtx.destination);

            processor.onaudioprocess = (audioEvent) => {
              if (
                isMutedRef.current ||
                isExternalVoiceBlockedRef.current ||
                !wsRef.current ||
                wsRef.current.readyState !== WebSocket.OPEN
              ) {
                return;
              }
              const rawChannel = audioEvent.inputBuffer.getChannelData(0);
              const resampled = downsampleTo16k(
                rawChannel,
                inputCtx.sampleRate,
              );
              const base64Audio = float32ToPcm16Base64(resampled);
              wsRef.current.send(
                JSON.stringify({type: 'audio', data: base64Audio}),
              );
            };
            return;
          }

          if (msg.type === 'audio' && msg.data) {
            scheduleOutputAudio(msg.data);
            return;
          }

          if (msg.type === 'interrupted') {
            clearAudioPlayback();
            setAiCaption('');
            setPhaseSafe('listening');
            return;
          }

          if (msg.type === 'input_transcript' && msg.text) {
            setUserCaption((prev) =>
              `${prev} ${msg.text}`.trim().slice(-140),
            );
            setAiCaption('');
            return;
          }

          if (msg.type === 'output_transcript' && msg.text) {
            setAiCaption((prev) => `${prev}${msg.text}`.slice(-220));
            return;
          }

          if (msg.type === 'turn_complete') {
            setUserCaption('');
            if (
              activeSourcesRef.current.size === 0 &&
              !isExecutingToolsRef.current
            ) {
              if (pendingPauseRef.current) {
                schedulePauseToStandby();
              } else {
                setPhaseSafe('listening');
              }
            }
            return;
          }

          if (msg.type === 'tool_calls' && msg.calls && msg.calls.length > 0) {
            isExecutingToolsRef.current = true;
            setPhaseSafe('thinking');

            const responses: Array<{
              id?: string;
              name: string;
              response: Record<string, unknown>;
            }> = [];

            for (const call of msg.calls) {
              if (call.name === 'pause_voice_session') {
                pendingPauseRef.current = true;
                setActivityLabel('Pausando conversación...');
                responses.push({
                  id: call.id,
                  name: call.name,
                  response: {
                    ok: true,
                    summary: 'Sesión pausada en modo de espera.',
                  },
                });
                continue;
              }

              setActivityLabel(
                TOOL_STATUS_LABELS[call.name] || 'Ejecutando acción...',
              );
              const {result} = await executeMcpTool(
                call.name,
                call.args ?? {},
                handlersRef.current,
              );

              if (call.name !== 'get_workspace_snapshot' && result.ok) {
                setLastActionNotice(result.summary);
              }

              responses.push({
                id: call.id,
                name: call.name,
                response: {
                  ok: result.ok,
                  summary: result.summary,
                  data: result.data ?? null,
                  error: result.error ?? null,
                },
              });
            }

            isExecutingToolsRef.current = false;
            setActivityLabel('');

            if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
              wsRef.current.send(
                JSON.stringify({type: 'tool_responses', responses}),
              );
            }

            if (activeSourcesRef.current.size > 0) {
              setPhaseSafe('speaking');
            } else {
              setPhaseSafe('listening');
            }
            return;
          }

          if (msg.type === 'error') {
            setErrorMessage(
              msg.message || 'No se pudo mantener la sesión Live.',
            );
            setPhaseSafe('error');
          }
        };

        ws.onerror = () => {
          setErrorMessage(
            'Error de conexión WebSocket con el servidor Live.',
          );
          setPhaseSafe('error');
        };

        ws.onclose = () => {
          if (phaseRef.current !== 'idle' && phaseRef.current !== 'error') {
            setPhaseSafe('idle');
          }
        };
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'No se pudo acceder al micrófono.';
        setErrorMessage(
          message.includes('Permission') || message.includes('NotAllowed')
            ? 'Permiso de micrófono denegado. Actívalo en tu navegador para conversar en vivo.'
            : message,
        );
        setPhaseSafe('error');
      }
    },
    [
      clearAudioPlayback,
      scheduleOutputAudio,
      setPhaseSafe,
      startLevelMeter,
      stopSession,
      voiceName,
    ],
  );

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => !prev);
  }, []);

  const changeVoice = useCallback(
    (nextVoice: LiveVoiceName) => {
      setVoiceName(nextVoice);
      if (isActive) {
        void startSession({selectedVoice: nextVoice});
      }
    },
    [isActive, startSession],
  );

  useEffect(() => {
    return () => {
      stopSession();
    };
  }, [stopSession]);

  return {
    isActive,
    phase,
    isMuted,
    voiceName,
    userCaption,
    aiCaption,
    activityLabel,
    lastActionNotice,
    externalVoiceNotice,
    voiceGuardEnabled: Boolean(options?.voiceLockEnabled && options?.voiceProfile),
    errorMessage,
    inputLevelRef,
    outputLevelRef,
    startSession,
    stopSession,
    toggleMute,
    changeVoice,
  };
}
