"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import {
  canAccess,
  currentStaff,
  homeForRole,
  parsePortal,
  roleLabel,
} from "../../lib/staff";
import { supabase } from "../../lib/supabase";

const email = z.email();
const password = z.string().min(8).max(72);
const handle = z.string().regex(/^[a-z0-9][a-z0-9-]{2,29}$/);
const tournamentSlug = z.string().regex(/^[a-z0-9][a-z0-9-]{2,49}$/);
const uuid = z.uuid();
const name = z.string().trim().min(2).max(50);
const bio = z.string().trim().max(500);
const tag = z.string().regex(/^[A-Z0-9]{2,6}$/);

export async function accountAction(
  _: string,
  form: FormData,
): Promise<string> {
  const client = await supabase();
  if (!client)
    return "Connect Supabase in apps/web/.env.local to activate staff sign-in and dashboards.";
  const action = form.get("action");
  const address = email.safeParse(form.get("email"));
  const secret = password.safeParse(form.get("password"));
  const site = process.env.LEGACY_SITE_URL || "http://127.0.0.1:3100";

  if (action === "login" || action === "recovery") {
    if (!address.success || (action === "login" && !secret.success))
      return "Enter a valid email and password.";
    if (action === "login" && secret.success) {
      const portal = parsePortal(
        typeof form.get("portal") === "string"
          ? String(form.get("portal"))
          : undefined,
      );
      const { error } = await client.auth.signInWithPassword({
        email: address.data,
        password: secret.data,
      });
      if (error) return "Sign-in failed. Check your email and password.";
      const { staff } = await currentStaff(client);
      if (!staff) {
        await client.auth.signOut({ scope: "local" });
        return "Access denied. Only active Super Admin, Admin, or Organizer accounts can sign in.";
      }
      if (staff.role !== portal) {
        await client.auth.signOut({ scope: "local" });
        return `This account is a ${roleLabel(staff.role)}, not ${roleLabel(portal)}. Select the ${roleLabel(staff.role)} tab to sign in.`;
      }
      redirect(homeForRole(staff.role));
    }
    const { error } = await client.auth.resetPasswordForEmail(address.data, {
      redirectTo: site + "/auth/confirm?type=recovery",
    });
    if (error) return "Could not send a recovery link. Try again shortly.";
    return "If this staff email has an account, a recovery link has been sent.";
  }

  const { user, staff } = await currentStaff(client);
  if (!user || !staff) {
    if (user) await client.auth.signOut({ scope: "local" });
    redirect("/login?message=denied");
  }
  if (action === "logout") {
    const { error } = await client.auth.signOut({ scope: "local" });
    if (error) return "Could not sign out. Try again.";
    redirect("/login");
  }
  if (action === "reset-password") {
    if (!secret.success) return "Enter a password between 8 and 72 characters.";
    const { error } = await client.auth.updateUser({ password: secret.data });
    if (error)
      return "Could not change the password. Request a new recovery link.";
    redirect(homeForRole(staff.role));
  }

  const values = Object.fromEntries(form);
  let result;
  let destination = homeForRole(staff.role);

  switch (action) {
    case "manage-staff": {
      if (!canAccess(staff.role, "admin"))
        return "Admin or Super Admin access required.";
      const fields = z
        .object({
          operation: z.enum(["assign", "suspend", "unsuspend", "revoke"]),
          user_id: uuid,
          email: z.string().trim().max(120).default(""),
          name: z.string().trim().max(50).default(""),
          role: z.enum(["", "admin", "organizer"]).default(""),
          from: z.enum(["/super-admin", "/admin"]).default("/admin"),
        })
        .safeParse(values);
      if (!fields.success) return "Check the staff account UUID and details.";
      const f = fields.data;
      if (f.operation === "assign") {
        if (!email.safeParse(f.email).success || !name.safeParse(f.name).success)
          return "Enter a valid staff email and display name.";
        if (f.role !== "admin" && f.role !== "organizer")
          return "Choose Admin or Organizer.";
        if (f.role === "admin" && !canAccess(staff.role, "super_admin"))
          return "Only the Super Admin can assign Admin accounts.";
      }
      result = await client.rpc("manage_staff", {
        p_action: f.operation,
        p_user_id: f.user_id,
        p_email: f.email,
        p_name: f.name,
        p_role: f.role,
      });
      destination = `${f.from}?saved=1`;
      break;
    }
    case "save-player": {
      const fields = z
        .object({
          handle,
          name,
          ign: z.string().trim().min(2).max(40),
          role: z.string().trim().min(2).max(40),
          bio: bio.default(""),
          game_id: z.string().trim().min(2).max(40),
          server_id: z.string().trim().max(20).default(""),
          contact: z.string().trim().max(120).default(""),
        })
        .safeParse(values);
      if (!fields.success)
        return "Check the player handle, names, role, and private game ID.";
      const f = fields.data;
      result = await client.rpc("save_player", {
        p_handle: f.handle,
        p_name: f.name,
        p_ign: f.ign,
        p_role: f.role,
        p_bio: f.bio,
        p_game_id: f.game_id,
        p_server_id: f.server_id,
        p_contact: f.contact,
      });
      destination = "/organizer/players?saved=1";
      break;
    }
    case "create-squad": {
      const fields = z
        .object({ slug: handle, name, tag, bio: bio.default("") })
        .safeParse(values);
      if (!fields.success) return "Check the squad name, URL handle, and tag.";
      const f = fields.data;
      result = await client.rpc("create_squad", {
        p_slug: f.slug,
        p_name: f.name,
        p_tag: f.tag,
        p_bio: f.bio,
      });
      destination = "/organizer/squads?saved=1";
      break;
    }
    case "manage-squad": {
      const fields = z
        .object({
          squad: uuid,
          operation: z.enum(["edit", "add", "role", "slot", "remove"]),
          target: z.string().trim().min(2).max(50),
          value: z.string().trim().max(20).default(""),
          extra: z.string().trim().max(500).default(""),
        })
        .safeParse(values);
      if (!fields.success) return "Check the squad roster fields.";
      const f = fields.data;
      result = await client.rpc("manage_squad", {
        p_squad: f.squad,
        p_action: f.operation,
        p_target: f.target,
        p_value: f.value,
        p_extra: f.extra,
      });
      destination = "/organizer/squads?saved=1";
      break;
    }
    case "create-organization": {
      const fields = z
        .object({ slug: handle, name, bio: bio.default("") })
        .safeParse(values);
      if (!fields.success)
        return "Check the organization name and URL handle.";
      const f = fields.data;
      result = await client.rpc("create_organization", {
        p_slug: f.slug,
        p_name: f.name,
        p_bio: f.bio,
      });
      destination = "/organizer?saved=1";
      break;
    }
    case "manage-organization": {
      const fields = z
        .object({ org: uuid, name, bio: bio.default("") })
        .safeParse(values);
      if (!fields.success) return "Check the organization fields.";
      const f = fields.data;
      result = await client.rpc("manage_organization", {
        p_org: f.org,
        p_name: f.name,
        p_bio: f.bio,
      });
      destination = "/organizer?saved=1";
      break;
    }
    case "save-tournament": {
      const fields = z
        .object({
          slug: tournamentSlug,
          name: z.string().trim().min(2).max(80),
          org: z.string().trim().default(""),
          game: z.string().trim().min(2).max(60),
          status: z.enum([
            "Registration Open",
            "Upcoming",
            "Ongoing",
            "Completed",
          ]),
          prize: z.string().trim().max(40).default(""),
          max_squads: z.coerce.number().int().min(2).max(128).default(16),
          starts_on: z.string().trim().default(""),
          description: z.string().trim().max(1000).default(""),
          published: z.enum(["true", "false"]).default("false"),
        })
        .safeParse(values);
      if (!fields.success) return "Check the tournament fields.";
      const f = fields.data;
      const orgId = f.org ? uuid.safeParse(f.org) : null;
      if (orgId && !orgId.success) return "Select a valid organization.";
      const startsOn =
        f.starts_on && /^\d{4}-\d{2}-\d{2}$/.test(f.starts_on)
          ? f.starts_on
          : null;
      result = await client.rpc("save_tournament", {
        p_slug: f.slug,
        p_name: f.name,
        p_org: orgId?.success ? orgId.data : null,
        p_game: f.game,
        p_status: f.status,
        p_prize: f.prize,
        p_max: f.max_squads,
        p_starts: startsOn,
        p_desc: f.description,
        p_published: f.published === "true",
      });
      destination = "/organizer/tournaments?saved=1";
      break;
    }
    default:
      return "Action unavailable.";
  }

  if (result.error) {
    if (result.error.code === "23505")
      return "That URL handle, tag, email, game ID, or active squad spot is already in use.";
    if (result.error.code === "23503")
      return "Referenced user or organization was not found in the database.";
    return result.error.message || "Could not save. Check your permissions and fields.";
  }
  redirect(destination);
}
