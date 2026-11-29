/**
 * Centralized API URL builder & environment capability helper.
 * Routes to an external FastAPI backend when VITE_API_BASE_URL is configured,
 * or falls back cleanly to same-origin Express /api/* routes on port 3000.
 */

const rawBaseUrl = String(import.meta.env.VITE_API_BASE_URL ?? '').trim();
export const API_BASE_URL = rawBaseUrl.replace(/\/+$/, '');

export const SUPABASE_PUBLIC_CONFIGURED = Boolean(
  String(import.meta.env.VITE_SUPABASE_URL ?? '').trim() &&
    String(import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim()
);

export function isExternalFastApiConfigured(): boolean {
  return API_BASE_URL.length > 0;
}

export function apiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalized}` : normalized;
}
