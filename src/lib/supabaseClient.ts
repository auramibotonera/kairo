import {createClient, type SupabaseClient} from '@supabase/supabase-js';
import type {SupabaseCredentials} from '../types/kanban';

const STORAGE_KEY = 'kairo_supabase_credentials';

let cachedClient: SupabaseClient | null = null;
let cachedSignature = '';

export function getEnvSupabaseCredentials(): SupabaseCredentials | null {
  const url = import.meta.env.VITE_SUPABASE_URL?.trim();
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();
  if (url && anonKey) {
    return {url, anonKey};
  }
  return null;
}

export function getStoredSupabaseCredentials(): SupabaseCredentials | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SupabaseCredentials>;
    if (parsed.url?.trim() && parsed.anonKey?.trim()) {
      return {url: parsed.url.trim(), anonKey: parsed.anonKey.trim()};
    }
    return null;
  } catch {
    return null;
  }
}

export function getActiveSupabaseCredentials(): SupabaseCredentials | null {
  return getEnvSupabaseCredentials() ?? getStoredSupabaseCredentials();
}

export function saveSupabaseCredentials(creds: SupabaseCredentials): void {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      url: creds.url.trim(),
      anonKey: creds.anonKey.trim(),
    }),
  );
  cachedClient = null;
  cachedSignature = '';
}

export function clearStoredSupabaseCredentials(): void {
  localStorage.removeItem(STORAGE_KEY);
  cachedClient = null;
  cachedSignature = '';
}

export function getSupabaseClient(): SupabaseClient | null {
  const creds = getActiveSupabaseCredentials();
  if (!creds) return null;

  const signature = `${creds.url}::${creds.anonKey}`;
  if (cachedClient && cachedSignature === signature) {
    return cachedClient;
  }

  cachedClient = createClient(creds.url, creds.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
    realtime: {
      params: {
        eventsPerSecond: 10,
      },
    },
  });
  cachedSignature = signature;
  return cachedClient;
}

export async function testSupabaseConnection(
  url: string,
  anonKey: string,
): Promise<{ok: boolean; error?: string}> {
  try {
    const cleanUrl = url.trim();
    const cleanKey = anonKey.trim();
    if (!cleanUrl.startsWith('https://') && !cleanUrl.startsWith('http://')) {
      return {
        ok: false,
        error: 'La URL de Supabase debe comenzar con https://',
      };
    }

    const tempClient = createClient(cleanUrl, cleanKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    // Verify Supabase Auth endpoint is reachable with the provided Anon Key
    // (works even when RLS blocks anonymous table reads before sign-in).
    const {error} = await tempClient.auth.getSession();
    if (error) {
      return {ok: false, error: error.message};
    }
    return {ok: true};
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'No se pudo conectar con Supabase.',
    };
  }
}
