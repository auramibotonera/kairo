import type {RealtimeChannel, SupabaseClient} from '@supabase/supabase-js';
import type {
  AgentLog,
  Client,
  ColumnStatus,
  Project,
  Task,
  TaskPriority,
} from '../types/kanban';
import {getSupabaseClient} from '../lib/supabaseClient';

export interface WorkspaceData {
  clients: Client[];
  projects: Project[];
  tasks: Task[];
  agentLogs: AgentLog[];
}

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export async function fetchSupabaseWorkspaceData(
  supabase: SupabaseClient,
): Promise<WorkspaceData> {
  const [clientsRes, projectsRes, tasksRes, logsRes] = await Promise.all([
    supabase.from('clients').select('*').order('created_at', {ascending: true}),
    supabase.from('projects').select('*').order('created_at', {ascending: true}),
    supabase.from('tasks').select('*').order('position', {ascending: true}),
    supabase
      .from('agent_logs')
      .select('*')
      .order('created_at', {ascending: false})
      .limit(40),
  ]);

  if (clientsRes.error) throw new Error(clientsRes.error.message);
  if (projectsRes.error) throw new Error(projectsRes.error.message);
  if (tasksRes.error) throw new Error(tasksRes.error.message);
  if (logsRes.error) {
    console.warn('No se pudo leer agent_logs:', logsRes.error.message);
  }

  return {
    clients: (clientsRes.data ?? []) as Client[],
    projects: (projectsRes.data ?? []) as Project[],
    tasks: (tasksRes.data ?? []) as Task[],
    agentLogs: logsRes.error ? [] : ((logsRes.data ?? []) as AgentLog[]),
  };
}

let activeRealtimeChannel: RealtimeChannel | null = null;
const senderInstanceId = generateUuid();

export function subscribeToSupabaseRealtime(
  supabase: SupabaseClient,
  onSyncNeeded: (meta?: {source?: string; ts?: number}) => void,
  onStatusChange?: (status: 'connected' | 'connecting' | 'error') => void,
): () => void {
  onStatusChange?.('connecting');

  const channel: RealtimeChannel = supabase
    .channel('kairo-workspace-realtime', {
      config: {
        broadcast: {self: false},
      },
    })
    .on(
      'postgres_changes',
      {event: '*', schema: 'public', table: 'clients'},
      () => onSyncNeeded({source: 'postgres_changes'}),
    )
    .on(
      'postgres_changes',
      {event: '*', schema: 'public', table: 'projects'},
      () => onSyncNeeded({source: 'postgres_changes'}),
    )
    .on(
      'postgres_changes',
      {event: '*', schema: 'public', table: 'tasks'},
      () => onSyncNeeded({source: 'postgres_changes'}),
    )
    .on(
      'postgres_changes',
      {event: '*', schema: 'public', table: 'agent_logs'},
      () => onSyncNeeded({source: 'postgres_changes'}),
    )
    .on('broadcast', {event: 'workspace_sync'}, ({payload}) => {
      if (payload?.senderId !== senderInstanceId) {
        onSyncNeeded({source: 'broadcast', ts: payload?.ts as number});
      }
    })
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        onStatusChange?.('connected');
      } else if (
        status === 'CHANNEL_ERROR' ||
        status === 'TIMED_OUT' ||
        status === 'CLOSED'
      ) {
        onStatusChange?.('error');
      }
    });

  activeRealtimeChannel = channel;

  return () => {
    if (activeRealtimeChannel === channel) {
      activeRealtimeChannel = null;
    }
    void supabase.removeChannel(channel);
  };
}

export async function broadcastWorkspaceSync(reason: string): Promise<void> {
  if (!activeRealtimeChannel) return;
  try {
    await activeRealtimeChannel.send({
      type: 'broadcast',
      event: 'workspace_sync',
      payload: {
        senderId: senderInstanceId,
        reason,
        ts: Date.now(),
      },
    });
  } catch {
    // Non-fatal if channel is reconnecting
  }
}

export async function insertClientInSupabase(input: {
  name: string;
  company?: string;
  notes?: string;
}): Promise<Client> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase no configurado.');

  const {data, error} = await supabase
    .from('clients')
    .insert({
      name: input.name.trim(),
      company: (input.company ?? '').trim(),
      notes: (input.notes ?? '').trim(),
    })
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  void broadcastWorkspaceSync('client_insert');
  return data as Client;
}

export async function updateClientInSupabase(
  clientId: string,
  patch: {name?: string; company?: string; notes?: string},
): Promise<Client> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase no configurado.');

  const payload: Record<string, unknown> = {};
  if (patch.name !== undefined) payload.name = patch.name.trim();
  if (patch.company !== undefined) payload.company = patch.company.trim();
  if (patch.notes !== undefined) payload.notes = patch.notes.trim();

  const {data, error} = await supabase
    .from('clients')
    .update(payload)
    .eq('id', clientId)
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  void broadcastWorkspaceSync('client_update');
  return data as Client;
}

export async function insertProjectInSupabase(input: {
  client_id: string;
  title: string;
  description?: string;
  status?: string;
}): Promise<Project> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase no configurado.');

  const {data, error} = await supabase
    .from('projects')
    .insert({
      client_id: input.client_id,
      title: input.title.trim(),
      description: (input.description ?? '').trim(),
      status: input.status ?? 'active',
    })
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  void broadcastWorkspaceSync('project_insert');
  return data as Project;
}

export async function updateProjectInSupabase(
  projectId: string,
  patch: {title?: string; description?: string; status?: string},
): Promise<Project> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase no configurado.');

  const payload: Record<string, unknown> = {};
  if (patch.title !== undefined) payload.title = patch.title.trim();
  if (patch.description !== undefined) payload.description = patch.description.trim();
  if (patch.status !== undefined) payload.status = patch.status;

  const {data, error} = await supabase
    .from('projects')
    .update(payload)
    .eq('id', projectId)
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  void broadcastWorkspaceSync('project_update');
  return data as Project;
}

export async function insertTaskInSupabase(input: {
  project_id: string;
  title: string;
  description?: string;
  column_status?: ColumnStatus;
  priority?: TaskPriority;
  due_date?: string | null;
  position?: number;
}): Promise<Task> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase no configurado.');

  const {data, error} = await supabase
    .from('tasks')
    .insert({
      project_id: input.project_id,
      title: input.title.trim(),
      description: (input.description ?? '').trim(),
      column_status: input.column_status ?? 'todo',
      priority: input.priority ?? 'medium',
      due_date: input.due_date || null,
      position: input.position ?? 0,
      updated_at: new Date().toISOString(),
    })
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  void broadcastWorkspaceSync('task_insert');
  return data as Task;
}

export async function updateTaskInSupabase(
  taskId: string,
  patch: {
    title?: string;
    description?: string;
    column_status?: ColumnStatus;
    priority?: TaskPriority;
    due_date?: string | null;
    position?: number;
  },
): Promise<Task> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase no configurado.');

  const payload: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (patch.title !== undefined) payload.title = patch.title.trim();
  if (patch.description !== undefined) payload.description = patch.description.trim();
  if (patch.column_status !== undefined) payload.column_status = patch.column_status;
  if (patch.priority !== undefined) payload.priority = patch.priority;
  if (patch.due_date !== undefined) payload.due_date = patch.due_date || null;
  if (patch.position !== undefined) payload.position = patch.position;

  const {data, error} = await supabase
    .from('tasks')
    .update(payload)
    .eq('id', taskId)
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  void broadcastWorkspaceSync('task_update');
  return data as Task;
}

export async function deleteTaskInSupabase(taskId: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase no configurado.');

  const {error} = await supabase.from('tasks').delete().eq('id', taskId);
  if (error) throw new Error(error.message);
  void broadcastWorkspaceSync('task_delete');
}

export async function insertAgentLogInSupabase(input: {
  tool_name: string;
  payload: Record<string, unknown>;
  summary: string;
}): Promise<AgentLog> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      id: generateUuid(),
      tool_name: input.tool_name,
      payload: input.payload,
      summary: input.summary,
      created_at: new Date().toISOString(),
    };
  }

  const {data, error} = await supabase
    .from('agent_logs')
    .insert({
      tool_name: input.tool_name,
      payload: input.payload,
      summary: input.summary,
    })
    .select('*')
    .single();

  if (error) {
    console.warn('No se pudo guardar en agent_logs:', error.message);
    return {
      id: generateUuid(),
      tool_name: input.tool_name,
      payload: input.payload,
      summary: input.summary,
      created_at: new Date().toISOString(),
    };
  }

  void broadcastWorkspaceSync('agent_log_insert');
  return data as AgentLog;
}

export function createLocalUuid(): string {
  return generateUuid();
}
