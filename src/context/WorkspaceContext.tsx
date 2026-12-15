import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import type {Session, User} from '@supabase/supabase-js';
import type {
  AgentLog,
  Client,
  ColumnStatus,
  Project,
  StorageMode,
  Task,
  TaskPriority,
  WorkspaceSnapshot,
} from '../types/kanban';
import {
  clearStoredSupabaseCredentials,
  getActiveSupabaseCredentials,
  getSupabaseClient,
  saveSupabaseCredentials,
} from '../lib/supabaseClient';
import {createInitialDemoDataset} from '../lib/demoSeed';
import {
  createLocalUuid,
  deleteTaskInSupabase,
  fetchSupabaseWorkspaceData,
  insertAgentLogInSupabase,
  insertClientInSupabase,
  insertProjectInSupabase,
  insertTaskInSupabase,
  subscribeToSupabaseRealtime,
  updateClientInSupabase,
  updateProjectInSupabase,
  updateTaskInSupabase,
} from '../services/workspaceService';

export type RealtimeStatus = 'connected' | 'connecting' | 'error' | 'demo';
export type AuthStatus = 'checking' | 'authenticated' | 'signed_out' | 'demo';

const DEMO_CHANNEL_NAME = 'kairo-demo-sync-v1';
const DEMO_STORAGE_KEY = 'kairo_demo_workspace_state_v1';

interface WorkspaceContextValue {
  mode: StorageMode;
  realtimeStatus: RealtimeStatus;
  authStatus: AuthStatus;
  authUser: User | null;
  authSession: Session | null;
  isLoading: boolean;
  isRefreshing: boolean;
  lastSyncedAt: string | null;
  errorMessage: string | null;
  clients: Client[];
  projects: Project[];
  tasks: Task[];
  agentLogs: AgentLog[];
  activeClientId: string | null;
  activeProjectId: string | null;
  setActiveClientId: (clientId: string | null) => void;
  setActiveProjectId: (projectId: string | null) => void;
  navigateUi: (clientId?: string | null, projectId?: string | null) => {
    activeClientId: string | null;
    activeProjectId: string | null;
  };
  getLatestSnapshot: () => Promise<WorkspaceSnapshot>;
  createClient: (input: {
    name: string;
    company?: string;
    notes?: string;
  }) => Promise<Client>;
  updateClient: (
    clientId: string,
    patch: {name?: string; company?: string; notes?: string},
  ) => Promise<Client>;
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
  logAgentTool: (
    toolName: string,
    payload: Record<string, unknown>,
    summary: string,
  ) => Promise<AgentLog>;
  connectSupabase: (url: string, anonKey: string) => Promise<void>;
  switchToDemoMode: () => void;
  refreshWorkspace: () => Promise<void>;
  signInWithEmailPassword: (
    email: string,
    password: string,
  ) => Promise<{ok: boolean; error?: string}>;
  signOut: () => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

function loadPersistedDemoDataset() {
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as {
        clients?: Client[];
        projects?: Project[];
        tasks?: Task[];
        agentLogs?: AgentLog[];
      };
      if (
        Array.isArray(parsed.clients) &&
        Array.isArray(parsed.projects) &&
        Array.isArray(parsed.tasks)
      ) {
        return {
          clients: parsed.clients,
          projects: parsed.projects,
          tasks: parsed.tasks,
          agentLogs: Array.isArray(parsed.agentLogs) ? parsed.agentLogs : [],
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return createInitialDemoDataset();
}

export function WorkspaceProvider({children}: {children: React.ReactNode}) {
  const initialCreds = getActiveSupabaseCredentials();
  const [mode, setMode] = useState<StorageMode>(
    initialCreds ? 'supabase' : 'demo',
  );
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeStatus>(
    initialCreds ? 'connecting' : 'demo',
  );
  const [authStatus, setAuthStatus] = useState<AuthStatus>(
    initialCreds ? 'checking' : 'demo',
  );
  const [authSession, setAuthSession] = useState<Session | null>(null);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(Boolean(initialCreds));
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const demoSeed = useRef(
    initialCreds ? createInitialDemoDataset() : loadPersistedDemoDataset(),
  );
  const [clients, setClients] = useState<Client[]>(
    initialCreds ? [] : demoSeed.current.clients,
  );
  const [projects, setProjects] = useState<Project[]>(
    initialCreds ? [] : demoSeed.current.projects,
  );
  const [tasks, setTasks] = useState<Task[]>(
    initialCreds ? [] : demoSeed.current.tasks,
  );
  const [agentLogs, setAgentLogs] = useState<AgentLog[]>(
    initialCreds ? [] : demoSeed.current.agentLogs,
  );

  const [activeClientId, setActiveClientIdState] = useState<string | null>(
    initialCreds ? null : demoSeed.current.clients[0]?.id ?? null,
  );
  const [activeProjectId, setActiveProjectIdState] = useState<string | null>(
    initialCreds ? null : demoSeed.current.projects[0]?.id ?? null,
  );

  // Authoritative mutable ref so sequential MCP tool calls never read stale closures
  const stateRef = useRef({
    mode,
    clients,
    projects,
    tasks,
    agentLogs,
    activeClientId,
    activeProjectId,
  });

  useEffect(() => {
    stateRef.current = {
      mode,
      clients,
      projects,
      tasks,
      agentLogs,
      activeClientId,
      activeProjectId,
    };
  }, [mode, clients, projects, tasks, agentLogs, activeClientId, activeProjectId]);

  const demoChannelRef = useRef<BroadcastChannel | null>(null);

  const publishDemoSync = useCallback(() => {
    if (stateRef.current.mode !== 'demo') return;
    const payload = {
      clients: stateRef.current.clients,
      projects: stateRef.current.projects,
      tasks: stateRef.current.tasks,
      agentLogs: stateRef.current.agentLogs,
    };
    try {
      localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage quota errors
    }
    demoChannelRef.current?.postMessage({type: 'demo_sync', payload});
    setLastSyncedAt(
      new Date().toLocaleTimeString('es-ES', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
    );
  }, []);

  const clearWorkspaceData = useCallback(() => {
    stateRef.current.clients = [];
    stateRef.current.projects = [];
    stateRef.current.tasks = [];
    stateRef.current.agentLogs = [];
    stateRef.current.activeClientId = null;
    stateRef.current.activeProjectId = null;
    setClients([]);
    setProjects([]);
    setTasks([]);
    setAgentLogs([]);
    setActiveClientIdState(null);
    setActiveProjectIdState(null);
  }, []);

  const reconcileSelection = useCallback(
    (nextClients: Client[], nextProjects: Project[]) => {
      const currentClientId = stateRef.current.activeClientId;
      const currentProjectId = stateRef.current.activeProjectId;

      const resolvedClient =
        nextClients.find((c) => c.id === currentClientId) ?? nextClients[0] ?? null;
      const resolvedClientId = resolvedClient?.id ?? null;

      const clientProjects = nextProjects.filter(
        (p) => p.client_id === resolvedClientId,
      );
      const resolvedProject =
        clientProjects.find((p) => p.id === currentProjectId) ??
        clientProjects[0] ??
        null;
      const resolvedProjectId = resolvedProject?.id ?? null;

      stateRef.current.activeClientId = resolvedClientId;
      stateRef.current.activeProjectId = resolvedProjectId;
      setActiveClientIdState(resolvedClientId);
      setActiveProjectIdState(resolvedProjectId);
    },
    [],
  );

  // Demo Mode cross-tab BroadcastChannel sync
  useEffect(() => {
    if (mode !== 'demo' || typeof BroadcastChannel === 'undefined') return;
    const bc = new BroadcastChannel(DEMO_CHANNEL_NAME);
    demoChannelRef.current = bc;

    bc.onmessage = (event) => {
      const msg = event.data as {
        type?: string;
        payload?: {
          clients: Client[];
          projects: Project[];
          tasks: Task[];
          agentLogs: AgentLog[];
        };
      };
      if (msg?.type === 'demo_sync' && msg.payload) {
        stateRef.current.clients = msg.payload.clients;
        stateRef.current.projects = msg.payload.projects;
        stateRef.current.tasks = msg.payload.tasks;
        stateRef.current.agentLogs = msg.payload.agentLogs;
        setClients(msg.payload.clients);
        setProjects(msg.payload.projects);
        setTasks(msg.payload.tasks);
        setAgentLogs(msg.payload.agentLogs);
        reconcileSelection(msg.payload.clients, msg.payload.projects);
        setLastSyncedAt(
          new Date().toLocaleTimeString('es-ES', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
        );
      }
    };

    return () => {
      bc.close();
      if (demoChannelRef.current === bc) {
        demoChannelRef.current = null;
      }
    };
  }, [mode, reconcileSelection]);

  const isFetchingRef = useRef(false);
  const pendingResyncRef = useRef(false);
  const debounceTimerRef = useRef<number | null>(null);

  const loadFromSupabase = useCallback(
    async (showRefreshSpinner = false) => {
      const supabase = getSupabaseClient();
      if (!supabase) return;

      if (isFetchingRef.current) {
        pendingResyncRef.current = true;
        return;
      }

      isFetchingRef.current = true;
      if (showRefreshSpinner) setIsRefreshing(true);

      try {
        const data = await fetchSupabaseWorkspaceData(supabase);
        stateRef.current.clients = data.clients;
        stateRef.current.projects = data.projects;
        stateRef.current.tasks = data.tasks;
        stateRef.current.agentLogs = data.agentLogs;

        setClients(data.clients);
        setProjects(data.projects);
        setTasks(data.tasks);
        setAgentLogs(data.agentLogs);
        setErrorMessage(null);
        setLastSyncedAt(
          new Date().toLocaleTimeString('es-ES', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
        );
        reconcileSelection(data.clients, data.projects);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Error al sincronizar datos desde Supabase.';
        setErrorMessage(msg);
      } finally {
        isFetchingRef.current = false;
        setIsLoading(false);
        setIsRefreshing(false);
        if (pendingResyncRef.current) {
          pendingResyncRef.current = false;
          void loadFromSupabase(false);
        }
      }
    },
    [reconcileSelection],
  );

  const scheduleDebouncedSync = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      void loadFromSupabase(false);
    }, 120);
  }, [loadFromSupabase]);

  // 1) Observe Supabase Auth session when in Supabase mode
  useEffect(() => {
    if (mode !== 'supabase') {
      setAuthStatus('demo');
      setAuthSession(null);
      setAuthUser(null);
      setRealtimeStatus('demo');
      setIsLoading(false);
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setMode('demo');
      setAuthStatus('demo');
      setRealtimeStatus('demo');
      setIsLoading(false);
      return;
    }

    let mounted = true;
    setAuthStatus('checking');

    void supabase.auth.getSession().then(({data, error}) => {
      if (!mounted) return;
      if (error || !data.session) {
        setAuthSession(null);
        setAuthUser(null);
        setAuthStatus('signed_out');
        clearWorkspaceData();
        setIsLoading(false);
        return;
      }

      setAuthSession(data.session);
      setAuthUser(data.session.user);
      setAuthStatus('authenticated');
      void supabase.realtime.setAuth(data.session.access_token);
    });

    const {data: authListener} = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (!mounted) return;
        if (session) {
          setAuthSession(session);
          setAuthUser(session.user);
          setAuthStatus('authenticated');
          void supabase.realtime.setAuth(session.access_token);
        } else {
          setAuthSession(null);
          setAuthUser(null);
          setAuthStatus('signed_out');
          clearWorkspaceData();
          setErrorMessage(null);
          setIsLoading(false);
        }
      },
    );

    return () => {
      mounted = false;
      authListener.subscription.unsubscribe();
    };
  }, [mode, clearWorkspaceData]);

  // 2) Fetch workspace, subscribe to Postgres + Broadcast Realtime, plus focus & silent fallback polling
  useEffect(() => {
    if (mode !== 'supabase' || authStatus !== 'authenticated' || !authSession) {
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    setIsLoading(true);
    void supabase.realtime.setAuth(authSession.access_token);
    void loadFromSupabase(false);

    const unsubscribe = subscribeToSupabaseRealtime(
      supabase,
      () => {
        scheduleDebouncedSync();
      },
      (status) => {
        setRealtimeStatus(status);
      },
    );

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void loadFromSupabase(false);
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    // Lightweight background safety sync every 5s in case postgres_changes publication is partial
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadFromSupabase(false);
      }
    }, 5000);

    return () => {
      unsubscribe();
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.clearInterval(intervalId);
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, [mode, authStatus, authSession, loadFromSupabase, scheduleDebouncedSync]);

  const signInWithEmailPassword = useCallback(
    async (
      email: string,
      password: string,
    ): Promise<{ok: boolean; error?: string}> => {
      const supabase = getSupabaseClient();
      if (!supabase) {
        return {
          ok: false,
          error:
            'Configura la URL y Anon Key de Supabase antes de iniciar sesión.',
        };
      }

      const {data, error} = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error || !data.session) {
        return {
          ok: false,
          error:
            error?.message === 'Invalid login credentials'
              ? 'Correo o contraseña incorrectos.'
              : error?.message || 'No se pudo iniciar sesión en Supabase.',
        };
      }

      setAuthSession(data.session);
      setAuthUser(data.session.user);
      setAuthStatus('authenticated');
      void supabase.realtime.setAuth(data.session.access_token);
      return {ok: true};
    },
    [],
  );

  const signOut = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    setAuthSession(null);
    setAuthUser(null);
    if (stateRef.current.mode === 'supabase') {
      setAuthStatus('signed_out');
      clearWorkspaceData();
    }
    setErrorMessage(null);
  }, [clearWorkspaceData]);

  const setActiveClientId = useCallback((clientId: string | null) => {
    stateRef.current.activeClientId = clientId;
    setActiveClientIdState(clientId);

    if (!clientId) {
      stateRef.current.activeProjectId = null;
      setActiveProjectIdState(null);
      return;
    }

    const firstProject = stateRef.current.projects.find(
      (p) => p.client_id === clientId,
    );
    const nextProjectId = firstProject?.id ?? null;
    stateRef.current.activeProjectId = nextProjectId;
    setActiveProjectIdState(nextProjectId);
  }, []);

  const setActiveProjectId = useCallback((projectId: string | null) => {
    stateRef.current.activeProjectId = projectId;
    setActiveProjectIdState(projectId);

    if (projectId) {
      const project = stateRef.current.projects.find((p) => p.id === projectId);
      if (project && project.client_id !== stateRef.current.activeClientId) {
        stateRef.current.activeClientId = project.client_id;
        setActiveClientIdState(project.client_id);
      }
    }
  }, []);

  const navigateUi = useCallback(
    (clientId?: string | null, projectId?: string | null) => {
      let nextClientId = stateRef.current.activeClientId;
      let nextProjectId = stateRef.current.activeProjectId;

      if (projectId) {
        const targetProject = stateRef.current.projects.find(
          (p) => p.id === projectId,
        );
        if (targetProject) {
          nextProjectId = targetProject.id;
          nextClientId = targetProject.client_id;
        }
      } else if (clientId) {
        const targetClient = stateRef.current.clients.find(
          (c) => c.id === clientId,
        );
        if (targetClient) {
          nextClientId = targetClient.id;
          const firstProj = stateRef.current.projects.find(
            (p) => p.client_id === targetClient.id,
          );
          nextProjectId = firstProj?.id ?? null;
        }
      }

      stateRef.current.activeClientId = nextClientId;
      stateRef.current.activeProjectId = nextProjectId;
      setActiveClientIdState(nextClientId);
      setActiveProjectIdState(nextProjectId);

      return {
        activeClientId: nextClientId,
        activeProjectId: nextProjectId,
      };
    },
    [],
  );

  const getLatestSnapshot = useCallback(async (): Promise<WorkspaceSnapshot> => {
    if (stateRef.current.mode === 'supabase') {
      const supabase = getSupabaseClient();
      if (supabase) {
        const data = await fetchSupabaseWorkspaceData(supabase);
        stateRef.current.clients = data.clients;
        stateRef.current.projects = data.projects;
        stateRef.current.tasks = data.tasks;
        stateRef.current.agentLogs = data.agentLogs;
        setClients(data.clients);
        setProjects(data.projects);
        setTasks(data.tasks);
        setAgentLogs(data.agentLogs);
      }
    }

    return {
      clients: stateRef.current.clients,
      projects: stateRef.current.projects,
      tasks: stateRef.current.tasks,
      activeContext: {
        activeClientId: stateRef.current.activeClientId,
        activeProjectId: stateRef.current.activeProjectId,
      },
    };
  }, []);

  const createClient = useCallback(
    async (input: {name: string; company?: string; notes?: string}) => {
      let created: Client;
      if (stateRef.current.mode === 'supabase') {
        created = await insertClientInSupabase(input);
      } else {
        created = {
          id: createLocalUuid(),
          name: input.name.trim(),
          company: (input.company ?? '').trim(),
          notes: (input.notes ?? '').trim(),
          created_at: new Date().toISOString(),
        };
      }

      const exists = stateRef.current.clients.some((c) => c.id === created.id);
      const nextClients = exists
        ? stateRef.current.clients
        : [...stateRef.current.clients, created];
      stateRef.current.clients = nextClients;
      setClients(nextClients);
      publishDemoSync();
      return created;
    },
    [publishDemoSync],
  );

  const updateClient = useCallback(
    async (
      clientId: string,
      patch: {name?: string; company?: string; notes?: string},
    ) => {
      let updated: Client;
      if (stateRef.current.mode === 'supabase') {
        updated = await updateClientInSupabase(clientId, patch);
      } else {
        const existing = stateRef.current.clients.find((c) => c.id === clientId);
        if (!existing) throw new Error('Cliente no encontrado.');
        updated = {
          ...existing,
          name: patch.name !== undefined ? patch.name.trim() : existing.name,
          company:
            patch.company !== undefined
              ? patch.company.trim()
              : existing.company,
          notes:
            patch.notes !== undefined ? patch.notes.trim() : existing.notes,
        };
      }

      const nextClients = stateRef.current.clients.map((c) =>
        c.id === clientId ? updated : c,
      );
      stateRef.current.clients = nextClients;
      setClients(nextClients);
      publishDemoSync();
      return updated;
    },
    [publishDemoSync],
  );

  const createProject = useCallback(
    async (input: {
      client_id: string;
      title: string;
      description?: string;
      status?: string;
    }) => {
      let created: Project;
      if (stateRef.current.mode === 'supabase') {
        created = await insertProjectInSupabase(input);
      } else {
        created = {
          id: createLocalUuid(),
          client_id: input.client_id,
          title: input.title.trim(),
          description: (input.description ?? '').trim(),
          status: input.status ?? 'active',
          created_at: new Date().toISOString(),
        };
      }

      const exists = stateRef.current.projects.some((p) => p.id === created.id);
      const nextProjects = exists
        ? stateRef.current.projects
        : [...stateRef.current.projects, created];
      stateRef.current.projects = nextProjects;
      setProjects(nextProjects);
      publishDemoSync();
      return created;
    },
    [publishDemoSync],
  );

  const updateProject = useCallback(
    async (
      projectId: string,
      patch: {title?: string; description?: string; status?: string},
    ) => {
      let updated: Project;
      if (stateRef.current.mode === 'supabase') {
        updated = await updateProjectInSupabase(projectId, patch);
      } else {
        const existing = stateRef.current.projects.find(
          (p) => p.id === projectId,
        );
        if (!existing) throw new Error('Proyecto no encontrado.');
        updated = {
          ...existing,
          title: patch.title !== undefined ? patch.title.trim() : existing.title,
          description:
            patch.description !== undefined
              ? patch.description.trim()
              : existing.description,
          status: patch.status !== undefined ? patch.status : existing.status,
        };
      }

      const nextProjects = stateRef.current.projects.map((p) =>
        p.id === projectId ? updated : p,
      );
      stateRef.current.projects = nextProjects;
      setProjects(nextProjects);
      publishDemoSync();
      return updated;
    },
    [publishDemoSync],
  );

  const createTask = useCallback(
    async (input: {
      project_id: string;
      title: string;
      description?: string;
      column_status?: ColumnStatus;
      priority?: TaskPriority;
      due_date?: string | null;
      position?: number;
    }) => {
      const targetColumn = input.column_status ?? 'todo';
      const columnTasks = stateRef.current.tasks.filter(
        (t) =>
          t.project_id === input.project_id && t.column_status === targetColumn,
      );
      const computedPosition =
        input.position !== undefined ? input.position : columnTasks.length;

      let created: Task;
      if (stateRef.current.mode === 'supabase') {
        created = await insertTaskInSupabase({
          ...input,
          column_status: targetColumn,
          position: computedPosition,
        });
      } else {
        created = {
          id: createLocalUuid(),
          project_id: input.project_id,
          title: input.title.trim(),
          description: (input.description ?? '').trim(),
          column_status: targetColumn,
          priority: input.priority ?? 'medium',
          due_date: input.due_date || null,
          position: computedPosition,
          updated_at: new Date().toISOString(),
        };
      }

      const exists = stateRef.current.tasks.some((t) => t.id === created.id);
      const nextTasks = exists
        ? stateRef.current.tasks
        : [...stateRef.current.tasks, created];
      stateRef.current.tasks = nextTasks;
      setTasks(nextTasks);
      publishDemoSync();
      return created;
    },
    [publishDemoSync],
  );

  const updateTask = useCallback(
    async (
      taskId: string,
      patch: {
        title?: string;
        description?: string;
        column_status?: ColumnStatus;
        priority?: TaskPriority;
        due_date?: string | null;
        position?: number;
      },
    ) => {
      let updated: Task;
      if (stateRef.current.mode === 'supabase') {
        updated = await updateTaskInSupabase(taskId, patch);
      } else {
        const existing = stateRef.current.tasks.find((t) => t.id === taskId);
        if (!existing) throw new Error('Tarea no encontrada.');
        updated = {
          ...existing,
          title: patch.title !== undefined ? patch.title.trim() : existing.title,
          description:
            patch.description !== undefined
              ? patch.description.trim()
              : existing.description,
          column_status: patch.column_status ?? existing.column_status,
          priority: patch.priority ?? existing.priority,
          due_date:
            patch.due_date !== undefined ? patch.due_date : existing.due_date,
          position:
            patch.position !== undefined ? patch.position : existing.position,
          updated_at: new Date().toISOString(),
        };
      }

      const nextTasks = stateRef.current.tasks.map((t) =>
        t.id === taskId ? updated : t,
      );
      stateRef.current.tasks = nextTasks;
      setTasks(nextTasks);
      publishDemoSync();
      return updated;
    },
    [publishDemoSync],
  );

  const deleteTask = useCallback(
    async (taskId: string) => {
      if (stateRef.current.mode === 'supabase') {
        await deleteTaskInSupabase(taskId);
      }
      const nextTasks = stateRef.current.tasks.filter((t) => t.id !== taskId);
      stateRef.current.tasks = nextTasks;
      setTasks(nextTasks);
      publishDemoSync();
    },
    [publishDemoSync],
  );

  const logAgentTool = useCallback(
    async (
      toolName: string,
      payload: Record<string, unknown>,
      summary: string,
    ): Promise<AgentLog> => {
      const log =
        stateRef.current.mode === 'supabase'
          ? await insertAgentLogInSupabase({
              tool_name: toolName,
              payload,
              summary,
            })
          : {
              id: createLocalUuid(),
              tool_name: toolName,
              payload,
              summary,
              created_at: new Date().toISOString(),
            };

      const nextLogs = [log, ...stateRef.current.agentLogs].slice(0, 50);
      stateRef.current.agentLogs = nextLogs;
      setAgentLogs(nextLogs);
      publishDemoSync();
      return log;
    },
    [publishDemoSync],
  );

  const connectSupabase = useCallback(async (url: string, anonKey: string) => {
    saveSupabaseCredentials({url, anonKey});
    stateRef.current.mode = 'supabase';
    setMode('supabase');
    setAuthStatus('checking');
    setRealtimeStatus('connecting');
    setErrorMessage(null);
  }, []);

  const switchToDemoMode = useCallback(() => {
    clearStoredSupabaseCredentials();
    const freshDemo = createInitialDemoDataset();
    demoSeed.current = freshDemo;
    stateRef.current.mode = 'demo';
    stateRef.current.clients = freshDemo.clients;
    stateRef.current.projects = freshDemo.projects;
    stateRef.current.tasks = freshDemo.tasks;
    stateRef.current.agentLogs = freshDemo.agentLogs;
    stateRef.current.activeClientId = freshDemo.clients[0]?.id ?? null;
    stateRef.current.activeProjectId = freshDemo.projects[0]?.id ?? null;

    setMode('demo');
    setAuthStatus('demo');
    setAuthSession(null);
    setAuthUser(null);
    setRealtimeStatus('demo');
    setClients(freshDemo.clients);
    setProjects(freshDemo.projects);
    setTasks(freshDemo.tasks);
    setAgentLogs(freshDemo.agentLogs);
    setActiveClientIdState(freshDemo.clients[0]?.id ?? null);
    setActiveProjectIdState(freshDemo.projects[0]?.id ?? null);
    setErrorMessage(null);
    setIsLoading(false);
    try {
      localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(freshDemo));
    } catch {
      // ignore
    }
  }, []);

  const refreshWorkspace = useCallback(async () => {
    if (stateRef.current.mode === 'supabase') {
      await loadFromSupabase(true);
    } else {
      setIsRefreshing(true);
      const reloaded = loadPersistedDemoDataset();
      stateRef.current.clients = reloaded.clients;
      stateRef.current.projects = reloaded.projects;
      stateRef.current.tasks = reloaded.tasks;
      stateRef.current.agentLogs = reloaded.agentLogs;
      setClients(reloaded.clients);
      setProjects(reloaded.projects);
      setTasks(reloaded.tasks);
      setAgentLogs(reloaded.agentLogs);
      reconcileSelection(reloaded.clients, reloaded.projects);
      setLastSyncedAt(
        new Date().toLocaleTimeString('es-ES', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
      );
      setTimeout(() => setIsRefreshing(false), 250);
    }
  }, [loadFromSupabase, reconcileSelection]);

  return (
    <WorkspaceContext.Provider
      value={{
        mode,
        realtimeStatus,
        authStatus,
        authUser,
        authSession,
        isLoading,
        isRefreshing,
        lastSyncedAt,
        errorMessage,
        clients,
        projects,
        tasks,
        agentLogs,
        activeClientId,
        activeProjectId,
        setActiveClientId,
        setActiveProjectId,
        navigateUi,
        getLatestSnapshot,
        createClient,
        updateClient,
        createProject,
        updateProject,
        createTask,
        updateTask,
        deleteTask,
        logAgentTool,
        connectSupabase,
        switchToDemoMode,
        refreshWorkspace,
        signInWithEmailPassword,
        signOut,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace debe usarse dentro de WorkspaceProvider.');
  }
  return ctx;
}
