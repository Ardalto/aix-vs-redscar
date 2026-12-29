/**
 * SupabaseConfig — Credenciais públicas do projeto Supabase (aix-vs-redscar, sa-east-1).
 * Utiliza exclusivamente a chave pública publishable/anon (segura para frontend estático no GitHub Pages),
 * com todas as tabelas protegidas por Row-Level Security (RLS) e constraints SQL.
 */

export const SUPABASE_URL = 'https://theigivtzwmuqandrvjk.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_CdRf2JGgdfU7STWzl3VVsw_jIU5ZuRO';
// Chave JWT anon (usada pelo WebSocket Realtime Phoenix v1 como fallback compatível se necessário)
export const SUPABASE_ANON_JWT = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRoZWlnaXZ0endtdXFhbmRydmprIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTg1NTEyMDMsImV4cCI6MjExNDEyNzIwM30.sQVGsMU4CjyLB_Ywb9gaOVQUcrqz6Eu24LqOBrtoOlQ';

export const SUPABASE_REALTIME_WS =
  SUPABASE_URL.replace(/^https:/, 'wss:') + '/realtime/v1/websocket';

export function isSupabaseConfigured() {
  return Boolean(SUPABASE_URL && (SUPABASE_PUBLISHABLE_KEY || SUPABASE_ANON_JWT));
}
