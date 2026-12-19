"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { supabase } from "../../lib/supabase";

const email = z.email();
const password = z.string().min(8).max(72);
const handle = z.string().regex(/^[a-z0-9][a-z0-9-]{2,29}$/);
const uuid = z.uuid();
const name = z.string().trim().min(2).max(50);
const bio = z.string().trim().max(500);
const tag = z.string().regex(/^[A-Z0-9]{2,6}$/);
const role = z.enum(["Jungle", "Gold lane", "Mid lane", "EXP lane", "Roam"]);

export async function accountAction(
  _: string,
  form: FormData,
): Promise<string> {
  const client = await supabase();
  if (!client) return "Connect the development Supabase project to continue.";
  const action = form.get("action");
  const address = email.safeParse(form.get("email"));
  const secret = password.safeParse(form.get("password"));
  const site = process.env.LEGACY_SITE_URL || "http://127.0.0.1:3100";
  if (action === "login" || action === "register" || action === "recovery") {
    if (!address.success || (action !== "recovery" && !secret.success))
      return "Enter a valid email and password.";
    if (action === "login" && secret.success) {
      const { error } = await client.auth.signInWithPassword({
        email: address.data,
        password: secret.data,
      });
      if (error)
        return "Sign-in failed. Check your credentials and confirm your email.";
      redirect("/dashboard");
    }
    if (action === "register" && secret.success) {
      const { data, error } = await client.auth.signUp({
        email: address.data,
        password: secret.data,
        options: { emailRedirectTo: site + "/auth/confirm" },
      });
      if (error)
        return "Account creation failed. Check your details or try again later.";
      if (data.session) redirect("/dashboard");
      return "Check your inbox for the confirmation link.";
    }
    const { error } = await client.auth.resetPasswordForEmail(address.data, {
      redirectTo: site + "/auth/confirm?type=recovery",
    });
    if (error) return "Could not request a recovery link. Try again shortly.";
    return "If this email has an account, you’ll receive a recovery link.";
  }

  const { data } = await client.auth.getUser();
  if (!data.user) redirect("/login");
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
    redirect("/dashboard");
  }

  const values = Object.fromEntries(form);
  let result;
  let destination = "/dashboard";
  switch (action) {
    case "profile": {
      const fields = z
        .object({
          handle,
          name,
          bio,
          role,
          ign: z.string().trim().min(2).max(40),
          player: z.string().regex(/^[0-9]{4,20}$/),
          server: z.string().regex(/^[0-9]{2,10}$/),
        })
        .safeParse(values);
      if (!fields.success)
        return "Check the profile fields and enter numeric MLBB IDs.";
      const f = fields.data;
      result = await client.rpc("save_player_profile", {
        p_handle: f.handle,
        p_name: f.name,
        p_ign: f.ign,
        p_bio: f.bio,
        p_role: f.role,
        p_player: f.player,
        p_server: f.server,
      });
      destination = "/dashboard/profile?saved=1";
      break;
    }
    case "create-squad":
    case "create-organization": {
      const fields = z
        .object({
          slug: handle,
          name,
          bio,
          tag: action === "create-squad" ? tag : tag.optional(),
        })
        .safeParse(values);
      if (!fields.success) return "Check the name, URL handle and squad tag.";
      const f = fields.data;
      const args = { p_slug: f.slug, p_name: f.name, p_bio: f.bio };
      result =
        action === "create-squad"
          ? await client.rpc("create_squad", { ...args, p_tag: f.tag })
          : await client.rpc("create_organization", args);
      destination =
        action === "create-squad" ? "/dashboard/squad" : "/organizer";
      break;
    }
    case "invite-response": {
      const fields = z
        .object({ invite: uuid, response: z.enum(["accept", "decline"]) })
        .safeParse(values);
      if (!fields.success) return "Invitation unavailable.";
      result = await client.rpc("respond_squad_invite", {
        p_invite: fields.data.invite,
        p_accept: fields.data.response === "accept",
      });
      break;
    }
    case "organization": {
      const fields = z
        .object({
          org: uuid,
          operation: z.enum(["edit", "assign", "revoke"]),
          target: z.string().trim().min(2).max(50),
          role: z.string().max(20).default(""),
          bio: bio.default(""),
        })
        .safeParse(values);
      if (!fields.success) return "Check the organization fields.";
      const f = fields.data;
      result = await client.rpc("manage_organization", {
        p_org: f.org,
        p_action: f.operation,
        p_target: f.target,
        p_role: f.role,
        p_bio: f.bio,
      });
      destination = "/organizer?saved=1";
      break;
    }
    case "squad": {
      const fields = z
        .object({
          squad: uuid,
          operation: z.enum([
            "invite",
            "edit",
            "revoke",
            "remove",
            "leave",
            "role",
            "slot",
            "transfer",
          ]),
          target: z.string().max(50),
          value: z.string().max(20).default(""),
          bio: bio.default(""),
        })
        .safeParse(values);
      if (!fields.success) return "Check the roster fields.";
      const f = fields.data;
      result = await client.rpc("manage_squad", {
        p_squad: f.squad,
        p_action: f.operation,
        p_target: f.target,
        p_value: f.value,
        p_extra: f.bio,
      });
      destination = "/dashboard/squad?saved=1";
      break;
    }
    default:
      return "Action unavailable.";
  }
  if (result.error) {
    if (result.error.code === "23505")
      return "That URL, tag, game account, membership or invitation is already in use.";
    if (result.error.code === "23503")
      return "Complete your player profile before joining or creating a squad.";
    return "Could not save. Check the details, current roster and your permissions.";
  }
  redirect(destination);
}
