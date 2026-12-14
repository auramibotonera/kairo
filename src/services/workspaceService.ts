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

export function subscribeToSupabaseRealtime(
  supabase: SupabaseClient,
  onSyncNeeded: () => void,
  onStatusChange?: (status: 'connected' | 'connecting' | 'error') => void,
): () => void {
  onStatusChange?.('connecting');

  const channel: RealtimeChannel = supabase
    .channel('kairo-workspace-realtime')
    .on(
      'postgres_changes',
      {event: '*', schema: 'public', table: 'clients'},
      () => onSyncNeeded(),
    )
    .on(
      'postgres_changes',
      {event: '*', schema: 'public', table: 'projects'},
      () => onSyncNeeded(),
    )
    .on(
      'postgres_changes',
      {event: '*', schema: 'public', table: 'tasks'},
      () => onSyncNeeded(),
    )
    .on(
      'postgres_changes',
      {event: '*', schema: 'public', table: 'agent_logs'},
      () => onSyncNeeded(),
    )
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

  return () => {
    void supabase.removeChannel(channel);
  };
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
  return data as Task;
}

export async function deleteTaskInSupabase(taskId: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase no configurado.');

  const {error} = await supabase.from('tasks').delete().eq('id', taskId);
  if (error) throw new Error(error.message);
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

  return data as AgentLog;
}

export function createLocalUuid(): string {
  return generateUuid();
}
