import { cache } from "react";
import { hasAuthCookie, supabase } from "./supabase";
import type { StaffAccount } from "./roles";

export * from "./roles";
export type SupabaseClient = NonNullable<Awaited<ReturnType<typeof supabase>>>;

/**
 * Strict live auth check for Server Actions and auth callbacks.
 * Validates the session against Supabase Auth and verifies an active staff row.
 */
export async function currentStaff(client: SupabaseClient | null) {
  if (!client) return { user: null, staff: null as StaffAccount | null };
  const { data } = await client.auth.getUser();
  if (!data.user) return { user: null, staff: null as StaffAccount | null };
  const result = await client
    .from("staff_accounts")
    .select("user_id,email,display_name,role,suspended,created_at")
    .eq("user_id", data.user.id)
    .maybeSingle<StaffAccount>();
  if (result.error || !result.data || result.data.suspended)
    return { user: data.user, staff: null as StaffAccount | null };
  return { user: data.user, staff: result.data };
}

/**
 * Fast, request-memoized staff lookup for Server Component page renders.
 * Skips Supabase when no session cookie exists, verifies JWT locally via JWKS
 * getClaims(), and runs at most one staff_accounts query per request.
 */
export const getRequestStaff = cache(async () => {
  const client = await supabase();
  if (!client || !(await hasAuthCookie()))
    return {
      client,
      userId: null as string | null,
      staff: null as StaffAccount | null,
    };
  const { data, error } = await client.auth.getClaims();
  const userId =
    !error && typeof data?.claims?.sub === "string" ? data.claims.sub : null;
  if (!userId)
    return {
      client,
      userId: null as string | null,
      staff: null as StaffAccount | null,
    };
  const result = await client
    .from("staff_accounts")
    .select("user_id,email,display_name,role,suspended,created_at")
    .eq("user_id", userId)
    .maybeSingle<StaffAccount>();
  if (result.error || !result.data || result.data.suspended)
    return { client, userId, staff: null as StaffAccount | null };
  return { client, userId, staff: result.data };
});
