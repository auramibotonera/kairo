export type ColumnStatus = 'todo' | 'in_progress' | 'review' | 'done';

export type TaskPriority = 'low' | 'medium' | 'high';

export type ProjectStatus = 'active' | 'paused' | 'completed';

export interface Client {
  id: string;
  name: string;
  company: string;
  notes: string;
  created_at?: string;
}

export interface Project {
  id: string;
  client_id: string;
  title: string;
  description: string;
  status: string;
  created_at?: string;
}

export interface Task {
  id: string;
  project_id: string;
  title: string;
  description: string;
  column_status: ColumnStatus;
  priority: TaskPriority;
  due_date: string | null;
  position: number;
  updated_at?: string;
}

export interface AgentLog {
  id: string;
  tool_name: string;
  payload: Record<string, unknown>;
  summary: string;
  created_at?: string;
}

export interface WorkspaceSnapshot {
  clients: Client[];
  projects: Project[];
  tasks: Task[];
  activeContext: {
    activeClientId: string | null;
    activeProjectId: string | null;
  };
}

export interface McpToolExecutionRecord {
  id: string;
  toolName: string;
  args: Record<string, unknown>;
  summary: string;
  status: 'running' | 'success' | 'error';
  timestamp: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  toolCalls?: McpToolExecutionRecord[];
  isVoice?: boolean;
}

export type StorageMode = 'supabase' | 'demo';

export interface SupabaseCredentials {
  url: string;
  anonKey: string;
}
