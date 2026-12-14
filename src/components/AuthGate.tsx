import React, {useState} from 'react';
import {
  Database,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  ShieldAlert,
} from 'lucide-react';
import {useWorkspace} from '../context/WorkspaceContext';

interface AuthGateProps {
  onOpenSupabaseConfig: () => void;
}

export function AuthGate({onOpenSupabaseConfig}: AuthGateProps) {
  const {authStatus, signInWithEmailPassword, switchToDemoMode} =
    useWorkspace();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (authStatus === 'checking') {
    return (
      <div className="flex flex-1 items-center justify-center bg-slate-50/70 p-6 dark:bg-slate-950">
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 text-sm text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-600 dark:text-indigo-400" />
          <span>Verificando sesión activa en Supabase Auth...</span>
        </div>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password || submitting) return;

    setSubmitting(true);
    setError(null);
    const result = await signInWithEmailPassword(email, password);
    setSubmitting(false);

    if (!result.ok) {
      setError(result.error || 'No se pudo iniciar sesión.');
    }
  };

  return (
    <main className="flex flex-1 items-center justify-center overflow-y-auto bg-slate-50/70 p-4 sm:p-6 dark:bg-slate-950">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-slate-900">
        {/* Explicit Auth State Confirmation */}
        <div className="mb-5 flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-700 dark:text-amber-400">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>Estado de autenticación: Sesión cerrada</span>
          </div>
          <Lock className="h-4 w-4 text-slate-400" />
        </div>

        <div className="space-y-1.5">
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-50">
            Iniciar sesión en Kairo
          </h1>
          <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Ingresa con tu usuario de Supabase Auth. Tu sesión se guardará de
            forma segura y autenticará todas las consultas y herramientas MCP
            bajo las políticas RLS.
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="auth-email"
              className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Correo electrónico
            </label>
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="usuario@empresa.com"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Contraseña
            </label>
            <div className="relative">
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pr-10 pl-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={
                  showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'
                }
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !email.trim() || !password}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-indigo-700 disabled:opacity-50"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Iniciando sesión...</span>
              </>
            ) : (
              <span>Iniciar sesión</span>
            )}
          </button>
        </form>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4 text-xs dark:border-slate-800">
          <button
            type="button"
            onClick={onOpenSupabaseConfig}
            className="inline-flex items-center gap-1.5 font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
          >
            <Database className="h-3.5 w-3.5" />
            <span>Configurar Supabase</span>
          </button>

          <button
            type="button"
            onClick={switchToDemoMode}
            className="font-medium text-indigo-600 hover:underline dark:text-indigo-400"
          >
            Usar Modo Demo Temporal
          </button>
        </div>
      </div>
    </main>
  );
}
