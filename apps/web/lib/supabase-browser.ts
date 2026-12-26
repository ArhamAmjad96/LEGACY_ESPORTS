"use client";
import { createBrowserClient } from "@supabase/ssr";
import { supabaseConfig } from "./supabase-config";

let client: ReturnType<typeof createBrowserClient> | null = null;

/** Browser client for direct Storage uploads; Storage policies check scope. */
export function browserSupabase() {
  if (client) return client;
  const config = supabaseConfig();
  if (!config) return null;
  client = createBrowserClient(config.url, config.key);
  return client;
}
