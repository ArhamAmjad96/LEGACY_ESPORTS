import { cache } from "react";
import { hasAuthCookie, supabase } from "./supabase";
import type { Access } from "./roles";

export * from "./roles";
export type SupabaseClient = NonNullable<Awaited<ReturnType<typeof supabase>>>;

/** Loads every role scope of the signed-in account in one database call. */
async function loadAccess(client: SupabaseClient) {
  const { data, error } = await client.rpc("my_access");
  if (error || !data) return null;
  return data as Access;
}

/**
 * Strict live auth check for Server Actions and auth callbacks.
 * Validates the session against Supabase Auth, then loads the account's roles.
 * Suspended accounts get no access.
 */
export async function currentAccess(client: SupabaseClient | null) {
  if (!client) return { user: null, access: null as Access | null };
  const { data } = await client.auth.getUser();
  if (!data.user) return { user: null, access: null as Access | null };
  const access = await loadAccess(client);
  return {
    user: data.user,
    access: access && !access.suspended ? access : null,
  };
}

/**
 * Fast, request-memoized access lookup for Server Component page renders.
 * Skips Supabase when no session cookie exists, verifies the JWT locally via
 * JWKS getClaims(), and runs at most one my_access call per request.
 */
export const getRequestAccess = cache(async () => {
  const client = await supabase();
  const none = {
    client,
    userId: null as string | null,
    access: null as Access | null,
    onboardingPath: null as "/org-admin" | null,
  };
  if (!client || !(await hasAuthCookie())) return none;
  const { data, error } = await client.auth.getClaims();
  const userId =
    !error && typeof data?.claims?.sub === "string" ? data.claims.sub : null;
  if (!userId) return none;
  const meta =
    !error && data?.claims && typeof data.claims.user_metadata === "object"
      ? (data.claims.user_metadata as Record<string, unknown>)
      : null;
  const onboardingPath =
    meta?.onboarding_path === "/org-admin" ? "/org-admin" : null;
  const access = await loadAccess(client);
  return {
    client,
    userId,
    access: access && !access.suspended ? access : null,
    onboardingPath,
  };
});
