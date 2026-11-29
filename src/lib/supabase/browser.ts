"use client";

import { createBrowserClient } from "@supabase/ssr";
import { isSupabaseConfigured, supabaseConfig } from "./config";

/** Browser Supabase client, or null when Supabase isn't configured. */
export function getSupabaseBrowser() {
  if (!isSupabaseConfigured()) return null;
  return createBrowserClient(supabaseConfig.url!, supabaseConfig.anonKey!);
}
