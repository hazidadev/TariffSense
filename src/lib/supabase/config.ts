/** Supabase is optional in Phase 1: the app runs fully without it. */
export const supabaseConfig = {
  url: process.env.NEXT_PUBLIC_SUPABASE_URL,
  anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
};

export const isSupabaseConfigured = () => Boolean(supabaseConfig.url && supabaseConfig.anonKey);
