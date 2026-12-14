import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {createServer as createViteServer} from 'vite';
import {
  GoogleGenAI,
  Type,
  type Content,
  type FunctionDeclaration,
} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

let aiClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY no está configurada en el entorno del servidor.',
    );
  }
  if (!aiClient) {
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return aiClient;
}

const mcpFunctionDeclarations: FunctionDeclaration[] = [
  {
    name: 'get_workspace_snapshot',
    description:
      'Lee todos los clientes, proyectos y tareas actuales del workspace desde Supabase o la sesión activa. OBLIGATORIO llamarla antes de crear, mover, editar o eliminar cualquier registro para evitar duplicados y respetar nombres e IDs exactos.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        scope: {
          type: Type.STRING,
          description:
            'Alcance opcional de lectura, usa "all" para todo el workspace.',
        },
      },
    },
  },
  {
    name: 'create_client',
    description:
      'Crea un nuevo cliente en la tabla clients. Verifica primero con get_workspace_snapshot que no exista uno con el mismo nombre.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: {
          type: Type.STRING,
          description: 'Nombre completo del cliente.',
        },
        company: {
          type: Type.STRING,
          description: 'Nombre de la empresa u organización del cliente.',
        },
        notes: {
          type: Type.STRING,
          description: 'Notas relevantes sobre el cliente.',
        },
      },
      required: ['name'],
    },
  },
  {
    name: 'create_project',
    description:
      'Crea un nuevo proyecto con descripción para un cliente existente usando su client_id exacto.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        client_id: {
          type: Type.STRING,
          description: 'UUID del cliente existente.',
        },
        title: {
          type: Type.STRING,
          description: 'Título del proyecto.',
        },
        description: {
          type: Type.STRING,
          description: 'Descripción del alcance u objetivo del proyecto.',
        },
        status: {
          type: Type.STRING,
          description:
            'Estado inicial del proyecto: active, paused o completed.',
        },
      },
      required: ['client_id', 'title'],
    },
  },
  {
    name: 'update_project_description',
    description:
      'Modifica la descripción, el título o el estado de un proyecto existente.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        project_id: {
          type: Type.STRING,
          description: 'UUID del proyecto a actualizar.',
        },
        description: {
          type: Type.STRING,
          description: 'Nueva descripción del proyecto.',
        },
        title: {
          type: Type.STRING,
          description: 'Nuevo título opcional del proyecto.',
        },
        status: {
          type: Type.STRING,
          description: 'Nuevo estado opcional: active, paused o completed.',
        },
      },
      required: ['project_id'],
    },
  },
  {
    name: 'create_task',
    description:
      'Agrega una nueva tarea a un proyecto y columna específicos.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        project_id: {
          type: Type.STRING,
          description: 'UUID del proyecto al que pertenece la tarea.',
        },
        title: {
          type: Type.STRING,
          description: 'Título claro y conciso de la tarea.',
        },
        description: {
          type: Type.STRING,
          description: 'Detalle o instrucciones de la tarea.',
        },
        column_status: {
          type: Type.STRING,
          description:
            'Columna destino: "todo", "in_progress", "review" o "done". Por defecto "todo".',
        },
        priority: {
          type: Type.STRING,
          description:
            'Prioridad de la tarea: "low", "medium" o "high". Por defecto "medium".',
        },
        due_date: {
          type: Type.STRING,
          description: 'Fecha límite opcional en formato YYYY-MM-DD.',
        },
      },
      required: ['project_id', 'title'],
    },
  },
  {
    name: 'move_or_update_task',
    description:
      'Cambia una tarea de columna o edita su título, descripción, prioridad o fecha límite.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        task_id: {
          type: Type.STRING,
          description: 'UUID de la tarea a mover o editar.',
        },
        column_status: {
          type: Type.STRING,
          description:
            'Nueva columna: "todo", "in_progress", "review" o "done".',
        },
        title: {
          type: Type.STRING,
          description: 'Nuevo título opcional.',
        },
        description: {
          type: Type.STRING,
          description: 'Nueva descripción opcional.',
        },
        priority: {
          type: Type.STRING,
          description: 'Nueva prioridad opcional: "low", "medium" o "high".',
        },
        due_date: {
          type: Type.STRING,
          description: 'Nueva fecha límite YYYY-MM-DD o vacío para limpiar.',
        },
        position: {
          type: Type.INTEGER,
          description: 'Nueva posición numérica dentro de la columna.',
        },
      },
      required: ['task_id'],
    },
  },
  {
    name: 'delete_task',
    description: 'Elimina permanentemente una tarea existente por su task_id.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        task_id: {
          type: Type.STRING,
          description: 'UUID de la tarea a eliminar.',
        },
      },
      required: ['task_id'],
    },
  },
  {
    name: 'navigate_ui',
    description:
      'Cambia el cliente o proyecto activo visible en la interfaz del tablero Kanban.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        client_id: {
          type: Type.STRING,
          description: 'UUID del cliente a seleccionar en la barra lateral.',
        },
        project_id: {
          type: Type.STRING,
          description: 'UUID del proyecto a abrir en el tablero principal.',
        },
      },
    },
  },
];

function buildSystemInstruction(
  activeClientId: string | null,
  activeProjectId: string | null,
  currentDateIso: string,
): string {
  return [
    'Eres Kairo, un Agente de IA experto en gestión de proyectos Kanban conectado mediante arquitectura MCP (Model Context Protocol).',
    `Fecha actual del sistema: ${currentDateIso}.`,
    `Contexto activo actual en pantalla -> activeClientId: ${activeClientId ?? 'ninguno'}, activeProjectId: ${activeProjectId ?? 'ninguno'}.`,
    '',
    'REGLA DE CONCORDANCIA TOTAL (ESTRICTA):',
    '1. Antes de crear, mover, actualizar, navegar o eliminar cualquier cliente, proyecto o tarea, SIEMPRE debes invocar primero `get_workspace_snapshot` en esa misma solicitud para leer el estado real actual.',
    '2. Verifica coincidencias de nombres (ignorando mayúsculas, minúsculas y tildes) para reutilizar clientes y proyectos existentes, respetar sus nombres e IDs exactos y evitar duplicar tareas.',
    '3. Mantén coherencia con las tareas previas y usa exclusivamente las columnas válidas: `todo` (Por hacer), `in_progress` (En progreso), `review` (En revisión) y `done` (Completado), y prioridades `low`, `medium`, `high`.',
    '4. Cuando el usuario pida acciones compuestas (por ejemplo: "Abre el proyecto de Juan, agrega la tarea entregar propuesta en prioridad alta y dime qué nos falta por terminar"), encadena las herramientas necesarias en orden lógico: primero `get_workspace_snapshot`, luego `navigate_ui` para abrir el cliente/proyecto, después `create_task` o `move_or_update_task`, y finalmente responde con el resumen completo.',
    '5. Si el usuario pide abrir o actuar sobre un cliente o proyecto que no especifica qué proyecto cuando el cliente tiene varios, prioriza el proyecto activo si pertenece a ese cliente o el proyecto más reciente con estado `active`; si hay ambigüedad real, indícalo claramente.',
    '6. Responde siempre en español natural, cálido y directo (1 a 4 oraciones claras, sin markdown con asteriscos ni corchetes, pensado para poder leerse en voz alta con fluidez).',
  ].join('\n');
}

async function startServer() {
  const app = express();
  app.use(express.json({limit: '4mb'}));

  app.post('/api/agent/step', async (req, res) => {
    try {
      const {contents, activeClientId, activeProjectId} = req.body as {
        contents?: Content[];
        activeClientId?: string | null;
        activeProjectId?: string | null;
      };

      if (!Array.isArray(contents) || contents.length === 0) {
        res.status(400).json({error: 'El historial de conversación es obligatorio.'});
        return;
      }

      const ai = getAiClient();
      const todayIso = new Date().toISOString().slice(0, 10);

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents,
        config: {
          systemInstruction: buildSystemInstruction(
            activeClientId ?? null,
            activeProjectId ?? null,
            todayIso,
          ),
          tools: [{functionDeclarations: mcpFunctionDeclarations}],
        },
      });

      const modelContent = response.candidates?.[0]?.content ?? null;
      const functionCalls = response.functionCalls ?? [];
      const text = response.text ?? '';

      res.json({
        text,
        functionCalls,
        modelContent,
      });
    } catch (error) {
      console.error('Error en /api/agent/step:', error);
      const message =
        error instanceof Error
          ? error.message
          : 'Error inesperado al consultar el Agente Gemini.';
      res.status(500).json({error: message});
    }
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      hasGeminiKey: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('/{*splat}', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kairo MCP server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
