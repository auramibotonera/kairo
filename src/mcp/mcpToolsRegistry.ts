import type {
  Client,
  ColumnStatus,
  McpToolExecutionRecord,
  Project,
  Task,
  TaskPriority,
  WorkspaceSnapshot,
} from '../types/kanban';

export interface McpToolHandlers {
  getLatestSnapshot: () => Promise<WorkspaceSnapshot>;
  createClient: (input: {
    name: string;
    company?: string;
    notes?: string;
  }) => Promise<Client>;
  createProject: (input: {
    client_id: string;
    title: string;
    description?: string;
    status?: string;
  }) => Promise<Project>;
  updateProject: (
    projectId: string,
    patch: {title?: string; description?: string; status?: string},
  ) => Promise<Project>;
  createTask: (input: {
    project_id: string;
    title: string;
    description?: string;
    column_status?: ColumnStatus;
    priority?: TaskPriority;
    due_date?: string | null;
    position?: number;
  }) => Promise<Task>;
  updateTask: (
    taskId: string,
    patch: {
      title?: string;
      description?: string;
      column_status?: ColumnStatus;
      priority?: TaskPriority;
      due_date?: string | null;
      position?: number;
    },
  ) => Promise<Task>;
  deleteTask: (taskId: string) => Promise<void>;
  navigateUi: (clientId?: string | null, projectId?: string | null) => {
    activeClientId: string | null;
    activeProjectId: string | null;
  };
  logAgentTool: (
    toolName: string,
    payload: Record<string, unknown>,
    summary: string,
  ) => Promise<unknown>;
}

export interface McpToolResult {
  ok: boolean;
  data?: unknown;
  error?: string;
  summary: string;
}

export type McpToolName =
  | 'get_workspace_snapshot'
  | 'create_client'
  | 'create_project'
  | 'update_project_description'
  | 'create_task'
  | 'move_or_update_task'
  | 'delete_task'
  | 'navigate_ui';

export interface McpToolDefinition {
  name: McpToolName;
  label: string;
  execute: (
    args: Record<string, unknown>,
    handlers: McpToolHandlers,
  ) => Promise<McpToolResult>;
}

const VALID_COLUMNS: ColumnStatus[] = ['todo', 'in_progress', 'review', 'done'];
const VALID_PRIORITIES: TaskPriority[] = ['low', 'medium', 'high'];

const COLUMN_LABELS: Record<ColumnStatus, string> = {
  todo: 'Por hacer',
  in_progress: 'En progreso',
  review: 'En revisión',
  done: 'Completado',
};

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

export const mcpToolsRegistry: Record<McpToolName, McpToolDefinition> = {
  get_workspace_snapshot: {
    name: 'get_workspace_snapshot',
    label: 'Leer estado del workspace',
    async execute(_args, handlers) {
      const snapshot = await handlers.getLatestSnapshot();
      const summary = `Snapshot leído: ${snapshot.clients.length} clientes, ${snapshot.projects.length} proyectos, ${snapshot.tasks.length} tareas.`;
      return {
        ok: true,
        data: snapshot,
        summary,
      };
    },
  },

  create_client: {
    name: 'create_client',
    label: 'Crear cliente',
    async execute(args, handlers) {
      const name = String(args.name ?? '').trim();
      const company = String(args.company ?? '').trim();
      const notes = String(args.notes ?? '').trim();

      if (!name) {
        return {
          ok: false,
          error: 'El nombre del cliente es obligatorio.',
          summary: 'Faltó el nombre para crear el cliente.',
        };
      }

      const snapshot = await handlers.getLatestSnapshot();
      const duplicate = snapshot.clients.find(
        (c) => normalizeText(c.name) === normalizeText(name),
      );
      if (duplicate) {
        return {
          ok: true,
          data: {alreadyExisted: true, client: duplicate},
          summary: `Se reutilizó el cliente existente "${duplicate.name}" para evitar duplicados.`,
        };
      }

      const created = await handlers.createClient({name, company, notes});
      return {
        ok: true,
        data: created,
        summary: `Cliente "${created.name}" creado${created.company ? ` (${created.company})` : ''}.`,
      };
    },
  },

  create_project: {
    name: 'create_project',
    label: 'Crear proyecto',
    async execute(args, handlers) {
      const clientId = String(args.client_id ?? '').trim();
      const title = String(args.title ?? '').trim();
      const description = String(args.description ?? '').trim();
      const status = String(args.status ?? 'active').trim() || 'active';

      if (!clientId || !title) {
        return {
          ok: false,
          error: 'client_id y title son obligatorios.',
          summary: 'Faltaron datos para crear el proyecto.',
        };
      }

      const snapshot = await handlers.getLatestSnapshot();
      const duplicate = snapshot.projects.find(
        (p) =>
          p.client_id === clientId &&
          normalizeText(p.title) === normalizeText(title),
      );
      if (duplicate) {
        return {
          ok: true,
          data: {alreadyExisted: true, project: duplicate},
          summary: `Se reutilizó el proyecto existente "${duplicate.title}".`,
        };
      }

      const created = await handlers.createProject({
        client_id: clientId,
        title,
        description,
        status,
      });
      return {
        ok: true,
        data: created,
        summary: `Proyecto "${created.title}" creado.`,
      };
    },
  },

  update_project_description: {
    name: 'update_project_description',
    label: 'Actualizar proyecto',
    async execute(args, handlers) {
      const projectId = String(args.project_id ?? '').trim();
      if (!projectId) {
        return {
          ok: false,
          error: 'project_id es obligatorio.',
          summary: 'No se especificó el proyecto a actualizar.',
        };
      }

      const patch: {description?: string; title?: string; status?: string} = {};
      if (args.description !== undefined)
        patch.description = String(args.description);
      if (args.title !== undefined) patch.title = String(args.title);
      if (args.status !== undefined) patch.status = String(args.status);

      const updated = await handlers.updateProject(projectId, patch);
      return {
        ok: true,
        data: updated,
        summary: `Proyecto "${updated.title}" actualizado.`,
      };
    },
  },

  create_task: {
    name: 'create_task',
    label: 'Crear tarea',
    async execute(args, handlers) {
      const projectId = String(args.project_id ?? '').trim();
      const title = String(args.title ?? '').trim();
      const description = String(args.description ?? '').trim();
      const rawColumn = String(args.column_status ?? 'todo').trim() as ColumnStatus;
      const rawPriority = String(args.priority ?? 'medium').trim() as TaskPriority;
      const dueDate =
        args.due_date && String(args.due_date).trim()
          ? String(args.due_date).trim()
          : null;

      if (!projectId || !title) {
        return {
          ok: false,
          error: 'project_id y title son obligatorios.',
          summary: 'Faltó el proyecto o título de la tarea.',
        };
      }

      const columnStatus: ColumnStatus = VALID_COLUMNS.includes(rawColumn)
        ? rawColumn
        : 'todo';
      const priority: TaskPriority = VALID_PRIORITIES.includes(rawPriority)
        ? rawPriority
        : 'medium';

      const snapshot = await handlers.getLatestSnapshot();
      const duplicate = snapshot.tasks.find(
        (t) =>
          t.project_id === projectId &&
          normalizeText(t.title) === normalizeText(title),
      );
      if (duplicate) {
        return {
          ok: true,
          data: {alreadyExisted: true, task: duplicate},
          summary: `La tarea "${duplicate.title}" ya existía en ${COLUMN_LABELS[duplicate.column_status]}.`,
        };
      }

      const created = await handlers.createTask({
        project_id: projectId,
        title,
        description,
        column_status: columnStatus,
        priority,
        due_date: dueDate,
      });

      return {
        ok: true,
        data: created,
        summary: `Tarea "${created.title}" creada en ${COLUMN_LABELS[created.column_status]} (prioridad ${created.priority}).`,
      };
    },
  },

  move_or_update_task: {
    name: 'move_or_update_task',
    label: 'Mover o editar tarea',
    async execute(args, handlers) {
      const taskId = String(args.task_id ?? '').trim();
      if (!taskId) {
        return {
          ok: false,
          error: 'task_id es obligatorio.',
          summary: 'No se especificó la tarea a modificar.',
        };
      }

      const patch: {
        column_status?: ColumnStatus;
        title?: string;
        description?: string;
        priority?: TaskPriority;
        due_date?: string | null;
        position?: number;
      } = {};

      if (args.column_status !== undefined) {
        const col = String(args.column_status).trim() as ColumnStatus;
        if (VALID_COLUMNS.includes(col)) {
          patch.column_status = col;
        }
      }
      if (args.title !== undefined) patch.title = String(args.title);
      if (args.description !== undefined)
        patch.description = String(args.description);
      if (args.priority !== undefined) {
        const pri = String(args.priority).trim() as TaskPriority;
        if (VALID_PRIORITIES.includes(pri)) {
          patch.priority = pri;
        }
      }
      if (args.due_date !== undefined) {
        const d = String(args.due_date ?? '').trim();
        patch.due_date = d ? d : null;
      }
      if (args.position !== undefined && typeof args.position === 'number') {
        patch.position = args.position;
      }

      const updated = await handlers.updateTask(taskId, patch);
      const colText = patch.column_status
        ? ` a ${COLUMN_LABELS[updated.column_status]}`
        : '';
      return {
        ok: true,
        data: updated,
        summary: `Tarea "${updated.title}" actualizada${colText}.`,
      };
    },
  },

  delete_task: {
    name: 'delete_task',
    label: 'Eliminar tarea',
    async execute(args, handlers) {
      const taskId = String(args.task_id ?? '').trim();
      if (!taskId) {
        return {
          ok: false,
          error: 'task_id es obligatorio.',
          summary: 'Faltó el ID de la tarea a eliminar.',
        };
      }

      const snapshot = await handlers.getLatestSnapshot();
      const target = snapshot.tasks.find((t) => t.id === taskId);
      await handlers.deleteTask(taskId);
      return {
        ok: true,
        data: {deletedTaskId: taskId},
        summary: target
          ? `Tarea "${target.title}" eliminada.`
          : `Tarea ${taskId} eliminada.`,
      };
    },
  },

  navigate_ui: {
    name: 'navigate_ui',
    label: 'Navegar interfaz',
    async execute(args, handlers) {
      const clientId = args.client_id ? String(args.client_id).trim() : null;
      const projectId = args.project_id ? String(args.project_id).trim() : null;

      const nextContext = handlers.navigateUi(clientId, projectId);
      const snapshot = await handlers.getLatestSnapshot();
      const client = snapshot.clients.find(
        (c) => c.id === nextContext.activeClientId,
      );
      const project = snapshot.projects.find(
        (p) => p.id === nextContext.activeProjectId,
      );

      const summary = project
        ? `Vista cambiada a ${client?.name ?? 'cliente'} — "${project.title}".`
        : client
          ? `Vista cambiada al cliente ${client.name}.`
          : 'Vista actualizada.';

      return {
        ok: true,
        data: nextContext,
        summary,
      };
    },
  },
};

export async function executeMcpTool(
  toolName: string,
  args: Record<string, unknown>,
  handlers: McpToolHandlers,
): Promise<{result: McpToolResult; record: McpToolExecutionRecord}> {
  const id = `${toolName}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const timestamp = new Date().toLocaleTimeString('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const tool = mcpToolsRegistry[toolName as McpToolName];
  if (!tool) {
    const errorMsg = `Herramienta MCP desconocida: ${toolName}`;
    await handlers.logAgentTool(toolName, args, errorMsg);
    return {
      result: {ok: false, error: errorMsg, summary: errorMsg},
      record: {
        id,
        toolName,
        args,
        summary: errorMsg,
        status: 'error',
        timestamp,
      },
    };
  }

  try {
    const result = await tool.execute(args, handlers);
    await handlers.logAgentTool(toolName, args, result.summary);
    return {
      result,
      record: {
        id,
        toolName,
        args,
        summary: result.summary,
        status: result.ok ? 'success' : 'error',
        timestamp,
      },
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Error ejecutando herramienta MCP.';
    await handlers.logAgentTool(toolName, args, `Error: ${message}`);
    return {
      result: {ok: false, error: message, summary: message},
      record: {
        id,
        toolName,
        args,
        summary: message,
        status: 'error',
        timestamp,
      },
    };
  }
}
