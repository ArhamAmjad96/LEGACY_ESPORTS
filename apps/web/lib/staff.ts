import type { supabase } from "./supabase";

export type StaffRole = "super_admin" | "admin" | "organizer";
export type StaffAccount = {
  user_id: string;
  email: string;
  display_name: string;
  role: StaffRole;
  suspended: boolean;
  created_at: string;
};
export type SupabaseClient = NonNullable<Awaited<ReturnType<typeof supabase>>>;

export const staffPortals: Record<
  StaffRole,
  { label: string; heading: string; note: string; home: string }
> = {
  super_admin: {
    label: "Super Admin",
    heading: "Super Admin sign in",
    note: "Owner access for platform administration, admins, organizers, and audit logs.",
    home: "/super-admin",
  },
  admin: {
    label: "Admin",
    heading: "Admin sign in",
    note: "Platform admin access to manage organizers, tournaments, squads, and players.",
    home: "/admin",
  },
  organizer: {
    label: "Organizer",
    heading: "Organizer sign in",
    note: "Organizer workspace to add and manage players, squads, and tournaments.",
    home: "/organizer",
  },
};

export function parsePortal(value?: string | null): StaffRole {
  if (value === "super_admin" || value === "admin" || value === "organizer")
    return value;
  return "organizer";
}

export function homeForRole(role: StaffRole) {
  return staffPortals[role].home;
}

export function roleLabel(role: StaffRole) {
  return staffPortals[role].label;
}

export function canAccess(role: StaffRole, required: StaffRole) {
  if (required === "super_admin") return role === "super_admin";
  if (required === "admin") return role === "super_admin" || role === "admin";
  return true;
}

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
