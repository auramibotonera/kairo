import React, {useMemo, useState} from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Calendar,
  CheckCircle2,
  Circle,
  Clock,
  GripVertical,
  Minus,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react';
import {useWorkspace} from '../context/WorkspaceContext';
import type {ColumnStatus, Task, TaskPriority} from '../types/kanban';

interface KanbanBoardProps {
  onOpenNewTask: (defaultColumn?: ColumnStatus) => void;
  onEditTask: (task: Task) => void;
  onOpenNewProject: () => void;
}

const COLUMNS: Array<{
  id: ColumnStatus;
  title: string;
  emptyText: string;
}> = [
  {id: 'todo', title: 'Por hacer', emptyText: 'Sin tareas pendientes'},
  {
    id: 'in_progress',
    title: 'En progreso',
    emptyText: 'Ninguna tarea en curso',
  },
  {id: 'review', title: 'En revisión', emptyText: 'Nada esperando revisión'},
  {id: 'done', title: 'Completado', emptyText: 'Aún sin entregas cerradas'},
];

const PRIORITY_META: Record<
  TaskPriority,
  {label: string; textClass: string; Icon: React.ComponentType<{className?: string}>}
> = {
  high: {
    label: 'Prioridad Alta',
    textClass: 'text-rose-600 dark:text-rose-400',
    Icon: ArrowUp,
  },
  medium: {
    label: 'Prioridad Media',
    textClass: 'text-amber-600 dark:text-amber-400',
    Icon: Minus,
  },
  low: {
    label: 'Prioridad Baja',
    textClass: 'text-slate-500 dark:text-slate-400',
    Icon: ArrowDown,
  },
};

function formatShortDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const date = new Date(
    Number(parts[0]),
    Number(parts[1]) - 1,
    Number(parts[2]),
  );
  return date.toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'short',
  });
}

function isOverdue(isoDate: string | null, status: ColumnStatus): boolean {
  if (!isoDate || status === 'done') return false;
  const today = new Date().toISOString().slice(0, 10);
  return isoDate < today;
}

export function KanbanBoard({
  onOpenNewTask,
  onEditTask,
  onOpenNewProject,
}: KanbanBoardProps) {
  const {
    clients,
    projects,
    tasks,
    activeClientId,
    activeProjectId,
    isLoading,
    isRefreshing,
    lastSyncedAt,
    refreshWorkspace,
    updateTask,
  } = useWorkspace();

  const [searchQuery, setSearchQuery] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<'all' | TaskPriority>(
    'all',
  );
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverColumn, setDragOverColumn] = useState<ColumnStatus | null>(
    null,
  );

  const activeClient = clients.find((c) => c.id === activeClientId) ?? null;
  const activeProject = projects.find((p) => p.id === activeProjectId) ?? null;

  const projectTasks = useMemo(() => {
    if (!activeProjectId) return [];
    return tasks
      .filter((t) => t.project_id === activeProjectId)
      .filter((t) => {
        if (priorityFilter !== 'all' && t.priority !== priorityFilter) {
          return false;
        }
        if (searchQuery.trim()) {
          const q = searchQuery.trim().toLowerCase();
          return (
            t.title.toLowerCase().includes(q) ||
            t.description.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => a.position - b.position);
  }, [tasks, activeProjectId, priorityFilter, searchQuery]);

  const handleDropOnColumn = async (targetColumn: ColumnStatus) => {
    const taskId = draggedTaskId;
    setDraggedTaskId(null);
    setDragOverColumn(null);
    if (!taskId) return;

    const task = tasks.find((t) => t.id === taskId);
    if (!task || task.column_status === targetColumn) return;

    const targetCount = tasks.filter(
      (t) =>
        t.project_id === task.project_id && t.column_status === targetColumn,
    ).length;

    await updateTask(task.id, {
      column_status: targetColumn,
      position: targetCount,
    });
  };

  if (isLoading && clients.length === 0) {
    return (
      <div className="flex-1 p-6">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {COLUMNS.map((col) => (
            <div
              key={col.id}
              className="h-96 animate-pulse rounded-xl border border-slate-200 bg-slate-100/60 p-4 dark:border-slate-800 dark:bg-slate-900/50"
            />
          ))}
        </div>
      </div>
    );
  }

  if (!activeProject) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
        <div className="max-w-md space-y-3">
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            {activeClient
              ? `${activeClient.name} no tiene un proyecto seleccionado`
              : 'Comienza creando un cliente y un proyecto'}
          </h2>
          <p className="text-sm leading-relaxed text-slate-500 dark:text-slate-400">
            Usa la barra lateral o pídele al Asistente IA por voz que cree un
            cliente, un proyecto y sus primeras tareas Kanban.
          </p>
          {activeClient && (
            <button
              type="button"
              onClick={onOpenNewProject}
              className="mt-2 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              <span>Crear proyecto para {activeClient.name}</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  const totalProjectTasks = tasks.filter(
    (t) => t.project_id === activeProject.id,
  ).length;
  const doneCount = tasks.filter(
    (t) => t.project_id === activeProject.id && t.column_status === 'done',
  ).length;

  return (
    <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
      {/* Board Sub-toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3.5 dark:border-slate-800 dark:bg-slate-950">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <h1 className="truncate text-lg font-semibold text-slate-900 dark:text-slate-50">
              {activeProject.title}
            </h1>
            <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400 whitespace-nowrap shrink-0">
              {doneCount}/{totalProjectTasks} completadas
            </span>
          </div>
          {activeProject.description && (
            <p className="mt-0.5 max-w-2xl truncate text-xs text-slate-500 dark:text-slate-400">
              {activeProject.description}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void refreshWorkspace()}
            disabled={isRefreshing}
            title={
              lastSyncedAt
                ? `Última sincronización: ${lastSyncedAt}`
                : 'Actualizar tareas, proyectos y clientes'
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
            />
            <span>Actualizar</span>
          </button>

          {/* Live Search */}
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filtrar tareas..."
              aria-label="Filtrar tareas"
              className="w-44 rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none sm:w-52 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:placeholder:text-slate-500 dark:focus:bg-slate-950"
            />
          </div>

          {/* Priority Segmented Filter */}
          <div className="flex items-center rounded-lg bg-slate-100 p-0.5 dark:bg-slate-900">
            {(
              [
                {value: 'all', label: 'Todas'},
                {value: 'high', label: 'Alta'},
                {value: 'medium', label: 'Media'},
                {value: 'low', label: 'Baja'},
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setPriorityFilter(opt.value)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  priorityFilter === opt.value
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => onOpenNewTask('todo')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Nueva Tarea</span>
          </button>
        </div>
      </div>

      {/* 4-Column Kanban Canvas */}
      <div className="flex-1 overflow-x-auto overflow-y-hidden bg-slate-50/60 p-4 sm:p-5 dark:bg-slate-950">
        <div className="grid h-full min-w-[960px] grid-cols-4 gap-4 lg:min-w-0">
          {COLUMNS.map((column) => {
            const colTasks = projectTasks.filter(
              (t) => t.column_status === column.id,
            );
            const isDropTarget = dragOverColumn === column.id;

            return (
              <section
                key={column.id}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverColumn !== column.id) {
                    setDragOverColumn(column.id);
                  }
                }}
                onDragLeave={() => {
                  if (dragOverColumn === column.id) {
                    setDragOverColumn(null);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  void handleDropOnColumn(column.id);
                }}
                className={`flex h-full min-h-[420px] flex-col rounded-xl border transition-colors ${
                  isDropTarget
                    ? 'border-indigo-500 bg-indigo-50/40 dark:border-indigo-500 dark:bg-indigo-950/20'
                    : 'border-slate-200 bg-slate-100/70 dark:border-slate-800/90 dark:bg-slate-900/50'
                }`}
              >
                {/* Column Header */}
                <div className="flex items-center justify-between border-b border-slate-200/80 px-3.5 py-3 dark:border-slate-800/80">
                  <div className="flex items-center gap-2">
                    {column.id === 'done' ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    ) : column.id === 'review' ? (
                      <AlertCircle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                    ) : column.id === 'in_progress' ? (
                      <Clock className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                    ) : (
                      <Circle className="h-4 w-4 text-slate-400 dark:text-slate-500" />
                    )}
                    <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                      {column.title}
                    </h2>
                  </div>
                  <span className="font-mono text-xs font-medium text-slate-500 tabular-nums dark:text-slate-400">
                    {colTasks.length}
                  </span>
                </div>

                {/* Column Tasks List */}
                <div className="flex-1 space-y-2.5 overflow-y-auto p-2.5 custom-scrollbar">
                  {colTasks.length === 0 ? (
                    <div className="flex h-28 items-center justify-center rounded-lg border border-dashed border-slate-300/80 px-3 text-center dark:border-slate-800">
                      <span className="text-xs text-slate-400 dark:text-slate-500">
                        {column.emptyText}
                      </span>
                    </div>
                  ) : (
                    colTasks.map((task) => {
                      const priorityInfo =
                        PRIORITY_META[task.priority] ?? PRIORITY_META.medium;
                      const PriorityIcon = priorityInfo.Icon;
                      const overdue = isOverdue(
                        task.due_date,
                        task.column_status,
                      );
                      const isDragging = draggedTaskId === task.id;

                      return (
                        <article
                          key={task.id}
                          draggable
                          onDragStart={() => setDraggedTaskId(task.id)}
                          onDragEnd={() => {
                            setDraggedTaskId(null);
                            setDragOverColumn(null);
                          }}
                          onClick={() => onEditTask(task)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onEditTask(task);
                            }
                          }}
                          className={`group cursor-pointer rounded-xl border border-slate-200 bg-white p-3.5 transition-all hover:border-slate-300 focus-visible:outline-2 focus-visible:outline-indigo-600 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700 ${
                            isDragging ? 'opacity-45 scale-[0.98]' : ''
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="text-sm font-semibold leading-snug text-slate-900 dark:text-slate-100">
                              {task.title}
                            </h3>
                            <GripVertical className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-300 opacity-0 transition-opacity group-hover:opacity-100 dark:text-slate-600" />
                          </div>

                          {task.description && (
                            <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                              {task.description}
                            </p>
                          )}

                          {/* Clean Unboxed Metadata Row (Zero-Pill Rule) */}
                          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                            <span
                              className={`inline-flex items-center gap-1 font-medium ${priorityInfo.textClass}`}
                            >
                              <PriorityIcon className="h-3 w-3" />
                              <span>{priorityInfo.label}</span>
                            </span>

                            {task.due_date && (
                              <>
                                <span
                                  aria-hidden="true"
                                  className="text-slate-300 dark:text-slate-700"
                                >
                                  ·
                                </span>
                                <span
                                  className={`inline-flex items-center gap-1 font-mono tabular-nums ${
                                    overdue
                                      ? 'font-medium text-rose-600 dark:text-rose-400'
                                      : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  <Calendar className="h-3 w-3" />
                                  <span>
                                    {formatShortDate(task.due_date)}
                                    {overdue ? ' (Vencida)' : ''}
                                  </span>
                                </span>
                              </>
                            )}
                          </div>
                        </article>
                      );
                    })
                  )}
                </div>

                {/* Column Footer Quick Add */}
                <div className="p-2 pt-0">
                  <button
                    type="button"
                    onClick={() => onOpenNewTask(column.id)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Agregar tarea</span>
                  </button>
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
