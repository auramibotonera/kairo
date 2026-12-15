import {useCallback, useRef, useState} from 'react';
import {useWorkspace} from '../context/WorkspaceContext';
import {executeMcpTool, type McpToolHandlers} from '../mcp/mcpToolsRegistry';
import type {ChatMessage, McpToolExecutionRecord} from '../types/kanban';

interface GeminiPart {
  text?: string;
  functionCall?: {
    id?: string;
    name: string;
    args?: Record<string, unknown>;
  };
  functionResponse?: {
    id?: string;
    name: string;
    response: Record<string, unknown>;
  };
  [key: string]: unknown;
}

interface GeminiContent {
  role: 'user' | 'model';
  parts: GeminiPart[];
}

interface AgentStepResponse {
  text: string;
  functionCalls: Array<{
    id?: string;
    name: string;
    args?: Record<string, unknown>;
  }>;
  modelContent: GeminiContent | null;
  error?: string;
}

export function useMcpAgent(onAssistantReply?: (replyText: string) => void) {
  const workspace = useWorkspace();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [liveToolCalls, setLiveToolCalls] = useState<McpToolExecutionRecord[]>(
    [],
  );
  const historyRef = useRef<GeminiContent[]>([]);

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

  const sendCommand = useCallback(
    async (rawText: string, options?: {isVoice?: boolean}) => {
      const trimmed = rawText.trim();
      if (!trimmed || isProcessing) return;

      const userMsg: ChatMessage = {
        id: `user-${Date.now()}`,
        role: 'user',
        text: trimmed,
        timestamp: new Date().toLocaleTimeString('es-ES', {
          hour: '2-digit',
          minute: '2-digit',
        }),
        isVoice: options?.isVoice,
      };

      setMessages((prev) => [...prev, userMsg]);
      setIsProcessing(true);
      setLiveToolCalls([]);

      const executedRecords: McpToolExecutionRecord[] = [];
      const turnContents: GeminiContent[] = [
        ...historyRef.current,
        {role: 'user', parts: [{text: trimmed}]},
      ];

      try {
        let finalText = '';
        let iterations = 0;
        const maxIterations = 8;

        while (iterations < maxIterations) {
          iterations += 1;

          const snapshotBeforeStep = await handlersRef.current.getLatestSnapshot();
          const res = await fetch('/api/agent/step', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({
              contents: turnContents,
              activeClientId: snapshotBeforeStep.activeContext.activeClientId,
              activeProjectId: snapshotBeforeStep.activeContext.activeProjectId,
              localHour: new Date().getHours(),
            }),
          });

          const data = (await res.json()) as AgentStepResponse;
          if (!res.ok || data.error) {
            throw new Error(
              data.error || `Error del servidor (${res.status})`,
            );
          }

          if (data.modelContent) {
            turnContents.push(data.modelContent);
          }

          if (data.functionCalls && data.functionCalls.length > 0) {
            const functionResponseParts: GeminiPart[] = [];

            for (const fc of data.functionCalls) {
              const args = (fc.args ?? {}) as Record<string, unknown>;
              const {result, record} = await executeMcpTool(
                fc.name,
                args,
                handlersRef.current,
              );
              executedRecords.push(record);
              setLiveToolCalls([...executedRecords]);

              functionResponseParts.push({
                functionResponse: {
                  id: fc.id,
                  name: fc.name,
                  response: {
                    ok: result.ok,
                    summary: result.summary,
                    data: result.data ?? null,
                    error: result.error ?? null,
                  },
                },
              });
            }

            turnContents.push({
              role: 'user',
              parts: functionResponseParts,
            });
            continue;
          }

          finalText =
            data.text?.trim() ||
            'Operación completada en el tablero.';
          break;
        }

        if (!finalText) {
          finalText =
            'Completé las herramientas solicitadas en el espacio de trabajo.';
        }

        // Trim conversation history to last 16 entries to stay concise
        historyRef.current = turnContents.slice(-16);

        const assistantMsg: ChatMessage = {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          text: finalText,
          timestamp: new Date().toLocaleTimeString('es-ES', {
            hour: '2-digit',
            minute: '2-digit',
          }),
          toolCalls:
            executedRecords.length > 0 ? [...executedRecords] : undefined,
        };

        setMessages((prev) => [...prev, assistantMsg]);
        onAssistantReply?.(finalText);
      } catch (err) {
        const errorText =
          err instanceof Error
            ? err.message
            : 'No pude completar la instrucción con el Agente MCP.';
        const errorMsg: ChatMessage = {
          id: `assistant-err-${Date.now()}`,
          role: 'assistant',
          text: `Ocurrió un inconveniente: ${errorText}`,
          timestamp: new Date().toLocaleTimeString('es-ES', {
            hour: '2-digit',
            minute: '2-digit',
          }),
          toolCalls:
            executedRecords.length > 0 ? [...executedRecords] : undefined,
        };
        setMessages((prev) => [...prev, errorMsg]);
      } finally {
        setIsProcessing(false);
        setLiveToolCalls([]);
      }
    },
    [isProcessing, onAssistantReply],
  );

  const clearChat = useCallback(() => {
    historyRef.current = [];
    setMessages([]);
    setLiveToolCalls([]);
  }, []);

  return {
    messages,
    isProcessing,
    liveToolCalls,
    sendCommand,
    clearChat,
  };
}
