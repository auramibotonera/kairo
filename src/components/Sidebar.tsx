import React, {useEffect, useState} from 'react';
import {
  Building2,
  Check,
  FolderKanban,
  Pencil,
  Plus,
  Users,
  X,
} from 'lucide-react';
import {useWorkspace} from '../context/WorkspaceContext';
import type {Client} from '../types/kanban';

interface SidebarProps {
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  onOpenNewClient: () => void;
  onEditClient: (client: Client) => void;
  onOpenNewProject: () => void;
}

const PROJECT_STATUS_OPTIONS = [
  {value: 'active', label: 'Activo'},
  {value: 'paused', label: 'En pausa'},
  {value: 'completed', label: 'Completado'},
];

export function Sidebar({
  isOpenMobile,
  onCloseMobile,
  onOpenNewClient,
  onEditClient,
  onOpenNewProject,
}: SidebarProps) {
  const {
    clients,
    projects,
    tasks,
    activeClientId,
    activeProjectId,
    setActiveClientId,
    setActiveProjectId,
    updateProject,
  } = useWorkspace();

  const activeClient = clients.find((c) => c.id === activeClientId) ?? null;
  const clientProjects = projects.filter((p) => p.client_id === activeClientId);
  const activeProject =
    clientProjects.find((p) => p.id === activeProjectId) ?? null;

  const [draftTitle, setDraftTitle] = useState('');
  const [draftDescription, setDraftDescription] = useState('');
  const [draftStatus, setDraftStatus] = useState('active');
  const [isSavingProject, setIsSavingProject] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setDraftTitle(activeProject?.title ?? '');
    setDraftDescription(activeProject?.description ?? '');
    setDraftStatus(activeProject?.status ?? 'active');
    setSavedNotice(false);
  }, [
    activeProject?.id,
    activeProject?.title,
    activeProject?.description,
    activeProject?.status,
  ]);

  const hasDescriptionChanges =
    activeProject !== null &&
    (draftTitle.trim() !== activeProject.title ||
      draftDescription !== activeProject.description ||
      draftStatus !== activeProject.status);

  const handleSaveProjectDetails = async () => {
    if (!activeProject || isSavingProject || !draftTitle.trim()) return;
    setIsSavingProject(true);
    try {
      await updateProject(activeProject.id, {
        title: draftTitle,
        description: draftDescription,
        status: draftStatus,
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2000);
    } finally {
      setIsSavingProject(false);
    }
  };

  const sidebarContent = (
    <aside className="flex h-full w-72 shrink-0 flex-col border-r border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/80">
      {/* Clients Section */}
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
        <div className="flex items-center gap-2 text-xs font-semibold tracking-wide text-slate-600 dark:text-slate-300">
          <Users className="h-4 w-4 text-slate-500 dark:text-slate-400" />
          <span>Clientes</span>
          <span className="font-mono text-slate-400 tabular-nums dark:text-slate-500">
            ({clients.length})
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenNewClient}
            className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Nuevo Cliente</span>
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Cerrar barra lateral"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 lg:hidden dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="max-h-56 overflow-y-auto border-b border-slate-200 p-2 custom-scrollbar dark:border-slate-800">
        {clients.length === 0 ? (
          <div className="px-3 py-6 text-center">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No hay clientes registrados.
            </p>
            <button
              type="button"
              onClick={onOpenNewClient}
              className="mt-2 text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
            >
              Crear primer cliente
            </button>
          </div>
        ) : (
          <ul className="space-y-1">
            {clients.map((client) => {
              const count = projects.filter(
                (p) => p.client_id === client.id,
              ).length;
              const isSelected = client.id === activeClientId;
              return (
                <li key={client.id}>
                  <div
                    className={`group flex w-full items-center justify-between rounded-lg px-3 py-2 transition-colors ${
                      isSelected
                        ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-50 dark:ring-slate-700'
                        : 'text-slate-700 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActiveClientId(client.id);
                      }}
                      className="min-w-0 flex-1 pr-2 text-left"
                    >
                      <div className="truncate text-sm font-medium">
                        {client.name}
                      </div>
                      {client.company && (
                        <div className="flex items-center gap-1 truncate text-xs text-slate-500 dark:text-slate-400">
                          <Building2 className="h-3 w-3 shrink-0" />
                          <span className="truncate">{client.company}</span>
                        </div>
                      )}
                    </button>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onEditClient(client);
                        }}
                        title="Editar cliente o empresa"
                        aria-label={`Editar ${client.name}`}
                        className={`rounded p-1 text-slate-400 transition-opacity hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200 ${
                          isSelected
                            ? 'opacity-100'
                            : 'opacity-0 group-hover:opacity-100'
                        }`}
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <span className="font-mono text-xs text-slate-400 tabular-nums dark:text-slate-500">
                        {count}
                      </span>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Projects Section */}
      <div className="flex items-center justify-between px-4 py-3">
        <div className="flex items-center gap-2 text-xs font-semibold tracking-wide text-slate-600 dark:text-slate-300">
          <FolderKanban className="h-4 w-4 text-slate-500 dark:text-slate-400" />
          <span className="truncate">
            {activeClient ? `Proyectos` : 'Proyectos'}
          </span>
        </div>
        {activeClient && (
          <button
            type="button"
            onClick={onOpenNewProject}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-indigo-600 transition-colors hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/50 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Proyecto</span>
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-2 pb-4 custom-scrollbar">
        {!activeClient ? (
          <p className="px-3 py-4 text-xs text-slate-500 dark:text-slate-400">
            Selecciona un cliente para ver sus proyectos.
          </p>
        ) : clientProjects.length === 0 ? (
          <div className="px-3 py-4 text-center">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {activeClient.name} aún no tiene proyectos.
            </p>
            <button
              type="button"
              onClick={onOpenNewProject}
              className="mt-2 inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Crear proyecto</span>
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <ul className="space-y-1">
              {clientProjects.map((project) => {
                const projectTaskCount = tasks.filter(
                  (t) => t.project_id === project.id,
                ).length;
                const isSelected = project.id === activeProjectId;
                return (
                  <li key={project.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveProjectId(project.id);
                        onCloseMobile();
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left transition-colors ${
                        isSelected
                          ? 'bg-indigo-50 text-indigo-950 ring-1 ring-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-100 dark:ring-indigo-800/80'
                          : 'text-slate-700 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <span className="truncate pr-2 text-sm font-medium">
                        {project.title}
                      </span>
                      <span className="shrink-0 font-mono text-xs text-slate-400 tabular-nums dark:text-slate-500">
                        {projectTaskCount}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>

            {/* Editable Project Title, Description & Status */}
            {activeProject && (
              <div className="border-t border-slate-200 px-2 pt-3 dark:border-slate-800">
                <div className="mb-2">
                  <label
                    htmlFor="project-title-input"
                    className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300"
                  >
                    Nombre del proyecto
                  </label>
                  <input
                    id="project-title-input"
                    type="text"
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-100"
                  />
                </div>

                <div className="mb-2 flex items-center justify-between">
                  <label
                    htmlFor="project-description-input"
                    className="text-xs font-semibold text-slate-600 dark:text-slate-300"
                  >
                    Descripción del proyecto
                  </label>
                  <select
                    aria-label="Estado del proyecto"
                    value={draftStatus}
                    onChange={(e) => setDraftStatus(e.target.value)}
                    className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    {PROJECT_STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <textarea
                  id="project-description-input"
                  rows={4}
                  value={draftDescription}
                  onChange={(e) => setDraftDescription(e.target.value)}
                  placeholder="Describe el alcance, entregables o notas clave del proyecto..."
                  className="w-full resize-none rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs leading-relaxed text-slate-700 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-200 dark:placeholder:text-slate-500"
                />

                <div className="mt-2 flex items-center justify-between">
                  <span className="text-[11px] text-slate-400 dark:text-slate-500">
                    {savedNotice ? (
                      <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                        <Check className="h-3 w-3" />
                        Guardado
                      </span>
                    ) : hasDescriptionChanges ? (
                      'Cambios sin guardar'
                    ) : (
                      'Sincronizado'
                    )}
                  </span>
                  {hasDescriptionChanges && (
                    <button
                      type="button"
                      disabled={isSavingProject}
                      onClick={() => void handleSaveProjectDetails()}
                      className="rounded-md bg-slate-900 px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-indigo-600 dark:hover:bg-indigo-500"
                    >
                      {isSavingProject ? 'Guardando...' : 'Guardar'}
                    </button>
                  )}
                </div>

                {activeClient.notes && (
                  <div className="mt-4 border-t border-slate-200 pt-3 dark:border-slate-800">
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      Notas de {activeClient.name}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {activeClient.notes}
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden h-full lg:block">{sidebarContent}</div>

      {isOpenMobile && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
