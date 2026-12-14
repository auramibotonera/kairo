import type {AgentLog, Client, Project, Task} from '../types/kanban';

function offsetIsoDate(daysFromToday: number): string {
  const date = new Date();
  date.setDate(date.getDate() + daysFromToday);
  return date.toISOString().slice(0, 10);
}

export interface DemoDataset {
  clients: Client[];
  projects: Project[];
  tasks: Task[];
  agentLogs: AgentLog[];
}

export function createInitialDemoDataset(): DemoDataset {
  const now = new Date().toISOString();

  const clients: Client[] = [
    {
      id: 'c1000000-0000-4000-8000-000000000001',
      name: 'Juan Pérez',
      company: 'Pérez & Asociados',
      notes: 'Cliente B2B prioritario. Prefiere revisiones semanales los jueves.',
      created_at: now,
    },
    {
      id: 'c1000000-0000-4000-8000-000000000002',
      name: 'Carlos Mendoza',
      company: 'Studio Norte',
      notes: 'Enfocado en experiencia móvil y lanzamiento Q1.',
      created_at: now,
    },
    {
      id: 'c1000000-0000-4000-8000-000000000003',
      name: 'Sofía Ramírez',
      company: 'Vértice Logística',
      notes: 'Integración con sistemas internos de despacho.',
      created_at: now,
    },
  ];

  const projects: Project[] = [
    {
      id: 'p2000000-0000-4000-8000-000000000001',
      client_id: clients[0].id,
      title: 'Rediseño Portal Corporativo',
      description:
        'Modernización integral del portal de clientes con área privada, descarga de facturas y seguimiento de pedidos en tiempo real.',
      status: 'active',
      created_at: now,
    },
    {
      id: 'p2000000-0000-4000-8000-000000000002',
      client_id: clients[1].id,
      title: 'Lanzamiento App Móvil',
      description:
        'Aplicación nativa para reservas y fidelización con sistema de notificaciones push y pagos integrados.',
      status: 'active',
      created_at: now,
    },
    {
      id: 'p2000000-0000-4000-8000-000000000003',
      client_id: clients[2].id,
      title: 'Automatización ERP',
      description:
        'Sincronización automática de inventarios y órdenes de despacho entre bodega central y sucursales.',
      status: 'active',
      created_at: now,
    },
  ];

  const tasks: Task[] = [
    {
      id: 't3000000-0000-4000-8000-000000000001',
      project_id: projects[0].id,
      title: 'Definir arquitectura de navegación',
      description: 'Validar mapa del sitio y flujos de acceso para clientes recurrentes.',
      column_status: 'done',
      priority: 'medium',
      due_date: offsetIsoDate(-2),
      position: 0,
      updated_at: now,
    },
    {
      id: 't3000000-0000-4000-8000-000000000002',
      project_id: projects[0].id,
      title: 'Integrar pasarela de facturación',
      description: 'Conectar webhook de cobros y generación automática de comprobantes PDF.',
      column_status: 'in_progress',
      priority: 'high',
      due_date: offsetIsoDate(3),
      position: 0,
      updated_at: now,
    },
    {
      id: 't3000000-0000-4000-8000-000000000003',
      project_id: projects[0].id,
      title: 'Revisión de accesibilidad WCAG AA',
      description: 'Auditar contrastes y navegación por teclado en formularios principales.',
      column_status: 'review',
      priority: 'medium',
      due_date: offsetIsoDate(5),
      position: 0,
      updated_at: now,
    },
    {
      id: 't3000000-0000-4000-8000-000000000004',
      project_id: projects[0].id,
      title: 'Configurar dominio y certificados SSL',
      description: 'Apuntar DNS de producción y habilitar renovación automática.',
      column_status: 'todo',
      priority: 'low',
      due_date: offsetIsoDate(8),
      position: 0,
      updated_at: now,
    },
    {
      id: 't3000000-0000-4000-8000-000000000005',
      project_id: projects[1].id,
      title: 'Diseño de pantallas principales',
      description: 'Prototipo interactivo en alta fidelidad para flujo de reservas.',
      column_status: 'todo',
      priority: 'high',
      due_date: offsetIsoDate(2),
      position: 0,
      updated_at: now,
    },
    {
      id: 't3000000-0000-4000-8000-000000000006',
      project_id: projects[1].id,
      title: 'Configurar notificaciones push',
      description: 'Implementar envío segmentado para confirmaciones y recordatorios.',
      column_status: 'in_progress',
      priority: 'medium',
      due_date: offsetIsoDate(6),
      position: 0,
      updated_at: now,
    },
    {
      id: 't3000000-0000-4000-8000-000000000007',
      project_id: projects[2].id,
      title: 'Mapeo de endpoints de inventario',
      description: 'Documentar contratos JSON de stock y movimientos entre bodegas.',
      column_status: 'review',
      priority: 'high',
      due_date: offsetIsoDate(1),
      position: 0,
      updated_at: now,
    },
  ];

  const agentLogs: AgentLog[] = [];

  return {clients, projects, tasks, agentLogs};
}
