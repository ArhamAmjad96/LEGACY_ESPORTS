"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  currentAccess,
  dashboardPaths,
  primaryDashboard,
  staffPermissionKeys,
} from "../../lib/access";
import { supabase } from "../../lib/supabase";

// Every form posts here. Inputs are validated, then passed to a database
// function that checks the caller's role and scope again. Roles are never
// read from the form: the database derives them from the signed-in account.

const email = z.string().trim().toLowerCase().pipe(z.email());
const password = z.string().min(8).max(72);
const handle = z.string().regex(/^[a-z0-9][a-z0-9-]{2,29}$/);
const tournamentSlug = z.string().regex(/^[a-z0-9][a-z0-9-]{2,49}$/);
const uuid = z.uuid();
const maybeUuid = z
  .union([z.literal(""), z.uuid()])
  .default("")
  .transform((v) => v || null);
const name = z.string().trim().min(2).max(50);
const bio = z.string().trim().max(500).default("");
const tag = z.string().regex(/^[A-Z0-9]{2,6}$/);
const from = z.enum(dashboardPaths);
const evidence = z
  .string()
  .trim()
  .max(300)
  .regex(/^(https:\/\/.+)?$/)
  .default("");
const score = z.union([z.literal(""), z.coerce.number().int().min(0).max(99)]);
const bestOf = z.coerce
  .number()
  .int()
  .refine((n) => [1, 3, 5, 7].includes(n));
const points = z.coerce.number().int().min(0).max(10);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
// A datetime-local value, read as Pakistan time (UTC+5).
const localTime = z
  .string()
  .trim()
  .regex(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})?$/)
  .default("");
const pakistanTime = (value: string) =>
  value ? new Date(value + "+05:00").toISOString() : null;
const mediaPath = z
  .string()
  .regex(
    /^(organizations\/[0-9a-f-]{36}\/(logo|banner)|squads\/[0-9a-f-]{36}\/logo|tournaments\/[0-9a-f-]{36}\/banner)-[a-z0-9-]{1,40}\.(png|jpg|jpeg|webp)$/,
  );
const evidencePath = z
  .string()
  .regex(/^matches\/[0-9a-f-]{36}\/[a-z0-9-]{1,40}\.(png|jpg|jpeg|webp|pdf)$/);

type Prepared =
  | { error: string }
  | { rpc: string; args: Record<string, unknown>; back: string };

function form<S extends z.ZodType>(
  schema: S,
  error: string,
  run: (f: z.output<S>) => [string, Record<string, unknown>],
) {
  return (values: Record<string, unknown>): Prepared => {
    const parsed = schema.safeParse(values);
    if (!parsed.success) return { error };
    const [rpc, args] = run(parsed.data);
    const back = from.safeParse(values.from);
    return { rpc, args, back: back.success ? back.data : "/dashboard" };
  };
}

const tournamentFields = z.object({
  id: maybeUuid,
  slug: tournamentSlug,
  name: z.string().trim().min(2).max(80),
  org: maybeUuid,
  game: z.string().trim().min(2).max(60),
  status: z.enum(["Registration Open", "Upcoming", "Ongoing", "Completed"]),
  prize: z.string().trim().max(40).default(""),
  max_squads: z.coerce.number().int().min(2).max(128).default(16),
  starts_on: z
    .string()
    .trim()
    .regex(/^(\d{4}-\d{2}-\d{2})?$/)
    .default(""),
  description: z.string().trim().max(1000).default(""),
  published: z.enum(["true", "false"]).default("false"),
});

const profileFields = z.object({
  handle,
  name,
  ign: z.string().trim().min(2).max(40),
  role: z.string().trim().min(2).max(40),
  bio,
  game_id: z.string().trim().min(2).max(40),
  server_id: z.string().trim().max(20).default(""),
  contact: z.string().trim().max(120).default(""),
});
const profileArgs = (f: z.output<typeof profileFields>) => ({
  p_handle: f.handle,
  p_name: f.name,
  p_ign: f.ign,
  p_role: f.role,
  p_bio: f.bio,
  p_game_id: f.game_id,
  p_server_id: f.server_id,
  p_contact: f.contact,
});

const forms: Record<string, (values: Record<string, unknown>) => Prepared> = {
  // Platform
  "platform-staff": form(
    z.object({
      email,
      operation: z.enum(["grant", "revoke"]),
      permissions: z.array(z.enum(staffPermissionKeys)).default([]),
    }),
    "Enter the account email and pick at least one module.",
    (f) => [
      "set_platform_staff",
      { p_email: f.email, p_permissions: f.permissions, p_action: f.operation },
    ],
  ),
  suspension: form(
    z.object({ email, suspend: z.enum(["true", "false"]) }),
    "Enter a valid account email.",
    (f) => [
      "set_account_suspension",
      { p_email: f.email, p_suspend: f.suspend === "true" },
    ],
  ),
  "review-hosting": form(
    z.object({ request: uuid, decision: z.enum(["approve", "reject"]) }),
    "Hosting request not found.",
    (f) => ["review_hosting", { p_request: f.request, p_decision: f.decision }],
  ),
  "unlimited-hosting": form(
    z.object({ org: uuid, enabled: z.enum(["true", "false"]) }),
    "Organization not found.",
    (f) => [
      "set_unlimited_hosting",
      { p_org: f.org, p_enabled: f.enabled === "true" },
    ],
  ),
  "save-player": form(
    profileFields,
    "Check the player handle, names, role, and private game ID.",
    (f) => ["save_player", profileArgs(f)],
  ),

  // Organizations
  "create-organization": form(
    z.object({ slug: handle, name, bio }),
    "Check the organization name and URL handle.",
    (f) => [
      "create_organization",
      { p_slug: f.slug, p_name: f.name, p_bio: f.bio },
    ],
  ),
  "update-organization": form(
    z.object({ org: uuid, name, bio }),
    "Check the organization fields.",
    (f) => [
      "update_organization",
      { p_org: f.org, p_name: f.name, p_bio: f.bio },
    ],
  ),
  "org-admin": form(
    z.object({ org: uuid, email, operation: z.enum(["add", "remove"]) }),
    "Pick an organization and enter a valid account email.",
    (f) => [
      "manage_org_admin",
      { p_org: f.org, p_email: f.email, p_action: f.operation },
    ],
  ),
  "request-hosting": form(
    z.object({
      org: uuid,
      event: z.string().trim().min(2).max(80),
      note: z.string().trim().max(500).default(""),
    }),
    "Enter the event name.",
    (f) => [
      "request_hosting",
      { p_org: f.org, p_event: f.event, p_note: f.note },
    ],
  ),

  // Tournaments
  "save-tournament": form(
    tournamentFields,
    "Check the tournament fields.",
    (f) => [
      "save_tournament",
      {
        p_id: f.id,
        p_slug: f.slug,
        p_name: f.name,
        p_org: f.org,
        p_game: f.game,
        p_status: f.status,
        p_prize: f.prize,
        p_max: f.max_squads,
        p_starts: f.starts_on || null,
        p_desc: f.description,
        p_published: f.published === "true",
      },
    ],
  ),
  "tournament-staff": form(
    z.object({
      tournament: uuid,
      email,
      role: z.enum(["tournament_admin", "referee"]),
      operation: z.enum(["add", "remove"]),
      match: maybeUuid,
    }),
    "Pick a tournament and enter a valid account email.",
    (f) => [
      "assign_tournament_staff",
      {
        p_tournament: f.tournament,
        p_email: f.email,
        p_role: f.role,
        p_action: f.operation,
        p_match: f.match,
      },
    ],
  ),
  "review-registration": form(
    z.object({ registration: uuid, decision: z.enum(["approve", "reject"]) }),
    "Registration not found.",
    (f) => [
      "review_registration",
      { p_registration: f.registration, p_decision: f.decision },
    ],
  ),
  "save-match": form(
    z.object({
      tournament: uuid,
      match: maybeUuid,
      round: z.string().trim().min(1).max(40),
      squad_a: uuid,
      squad_b: uuid,
      scheduled_at: z
        .string()
        .trim()
        .regex(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})?$/)
        .default(""),
    }),
    "Pick two squads and a round name.",
    (f) => [
      "save_match",
      {
        p_tournament: f.tournament,
        p_match: f.match,
        p_round: f.round,
        p_squad_a: f.squad_a,
        p_squad_b: f.squad_b,
        p_scheduled: f.scheduled_at
          ? new Date(f.scheduled_at + "+05:00").toISOString()
          : null,
      },
    ],
  ),
  "review-result": form(
    z.object({
      match: uuid,
      decision: z.enum(["verify", "publish", "reject"]),
    }),
    "Match not found.",
    (f) => ["review_match_result", { p_match: f.match, p_decision: f.decision }],
  ),
  referee: form(
    z.object({
      match: uuid,
      operation: z.enum([
        "checkin_a",
        "checkin_b",
        "submit",
        "dispute",
        "incident",
      ]),
      score_a: score.default(""),
      score_b: score.default(""),
      evidence,
      details: z.string().trim().max(1000).default(""),
    }),
    "Check the scores, the evidence link (https only) and the details.",
    (f) => [
      "referee_action",
      {
        p_match: f.match,
        p_action: f.operation,
        p_score_a: f.score_a === "" ? null : f.score_a,
        p_score_b: f.score_b === "" ? null : f.score_b,
        p_evidence: f.evidence,
        p_details: f.details,
      },
    ],
  ),

  // Squads
  "create-squad": form(
    z.object({ slug: handle, name, tag, bio }),
    "Check the squad name, URL handle, and tag.",
    (f) => [
      "create_squad",
      { p_slug: f.slug, p_name: f.name, p_tag: f.tag, p_bio: f.bio },
    ],
  ),
  "update-squad": form(
    z.object({ squad: uuid, name, tag, bio }),
    "Check the squad name and tag.",
    (f) => [
      "update_squad",
      { p_squad: f.squad, p_name: f.name, p_tag: f.tag, p_bio: f.bio },
    ],
  ),
  roster: form(
    z.object({
      squad: uuid,
      operation: z.enum(["add", "role", "slot", "remove"]),
      handle,
      value: z.string().trim().max(20).default(""),
      slot: z.enum(["starter", "substitute"]).default("starter"),
    }),
    "Check the roster fields.",
    (f) => [
      "manage_roster",
      {
        p_squad: f.squad,
        p_action: f.operation,
        p_handle: f.handle,
        p_value: f.value,
        p_slot: f.slot,
      },
    ],
  ),
  invite: form(
    z.object({
      squad: uuid,
      handle,
      slot: z.enum(["starter", "substitute"]).default("starter"),
    }),
    "Enter the player's URL handle.",
    (f) => [
      "invite_player",
      { p_squad: f.squad, p_handle: f.handle, p_slot: f.slot },
    ],
  ),
  "cancel-invite": form(z.object({ invite: uuid }), "Invite not found.", (f) => [
    "cancel_invite",
    { p_invite: f.invite },
  ]),
  "squad-leader": form(
    z.object({
      squad: uuid,
      email,
      operation: z.enum(["add", "remove", "transfer"]),
    }),
    "Enter a valid account email.",
    (f) => [
      "manage_squad_leader",
      { p_squad: f.squad, p_email: f.email, p_action: f.operation },
    ],
  ),
  register: form(
    z.object({ tournament: uuid, squad: uuid }),
    "Pick a tournament.",
    (f) => ["register_squad", { p_tournament: f.tournament, p_squad: f.squad }],
  ),
  withdraw: form(
    z.object({ registration: uuid }),
    "Registration not found.",
    (f) => ["withdraw_registration", { p_registration: f.registration }],
  ),

  // Players
  "save-profile": form(
    profileFields,
    "Check your handle, names, position, and game ID.",
    (f) => ["save_my_profile", profileArgs(f)],
  ),
  "respond-invite": form(
    z.object({ invite: uuid, accept: z.enum(["true", "false"]) }),
    "Invite not found.",
    (f) => [
      "respond_invite",
      { p_invite: f.invite, p_accept: f.accept === "true" },
    ],
  ),
  "leave-squad": form(z.object({}), "Could not leave the squad.", () => [
    "leave_squad",
    {},
  ]),

  // Groups and brackets
  "generate-groups": form(
    z.object({
      tournament: uuid,
      groups: z.coerce.number().int().min(1).max(16),
      best_of: bestOf.default(1),
    }),
    "Pick between 1 and 16 groups.",
    (f) => [
      "generate_groups",
      { p_tournament: f.tournament, p_groups: f.groups, p_best_of: f.best_of },
    ],
  ),
  "generate-bracket": form(
    z.object({
      tournament: uuid,
      best_of: bestOf.default(3),
      source: z.enum(["registration", "groups"]).default("registration"),
      advance: z.coerce.number().int().min(1).max(8).default(2),
    }),
    "Check the bracket settings.",
    (f) => [
      "generate_bracket",
      {
        p_tournament: f.tournament,
        p_seeds: null,
        p_best_of: f.best_of,
        p_advance: f.source === "groups" ? f.advance : null,
      },
    ],
  ),
  "reset-stage": form(
    z.object({ tournament: uuid, stage: z.enum(["group", "bracket"]) }),
    "Pick a stage to remove.",
    (f) => ["reset_stage", { p_tournament: f.tournament, p_stage: f.stage }],
  ),
  "schedule-match": form(
    z.object({
      match: uuid,
      scheduled_at: localTime,
      best_of: bestOf.default(1),
    }),
    "Check the match time and series length.",
    (f) => [
      "schedule_match",
      {
        p_match: f.match,
        p_scheduled: pakistanTime(f.scheduled_at),
        p_best_of: f.best_of,
      },
    ],
  ),

  // Announcements
  announcement: form(
    z.object({
      id: maybeUuid,
      scope: z.enum(["platform", "organization", "tournament"]),
      target: maybeUuid,
      title: z.string().trim().min(3).max(120),
      body: z.string().trim().min(1).max(4000),
      pinned: z.enum(["true", "false"]).default("false"),
      published: z.enum(["true", "false"]).default("false"),
    }),
    "Add a title of 3 to 120 characters and the announcement text.",
    (f) => [
      "save_announcement",
      {
        p_id: f.id,
        p_scope: f.scope,
        p_target: f.target,
        p_title: f.title,
        p_body: f.body,
        p_pinned: f.pinned === "true",
        p_published: f.published === "true",
      },
    ],
  ),
  "delete-announcement": form(
    z.object({ id: uuid }),
    "Announcement not found.",
    (f) => ["delete_announcement", { p_id: f.id }],
  ),

  // Uploads: the browser stores the file first, then records it here.
  "set-media": form(
    z.object({
      kind: z.enum([
        "organization-logo",
        "organization-banner",
        "squad-logo",
        "tournament-banner",
      ]),
      target: uuid,
      path: z.union([z.literal(""), mediaPath]).default(""),
    }),
    "That image could not be saved.",
    (f) => [
      "set_media",
      { p_kind: f.kind, p_target: f.target, p_path: f.path },
    ],
  ),
  "add-evidence": form(
    z.object({
      match: uuid,
      path: evidencePath,
      note: z.string().trim().max(300).default(""),
    }),
    "That evidence file could not be saved.",
    (f) => [
      "add_match_evidence",
      { p_match: f.match, p_path: f.path, p_note: f.note },
    ],
  ),

  // Support requests
  "ticket-open": form(
    z.object({
      subject: z.string().trim().min(3).max(120),
      category: z.enum(["account", "tournament", "squad", "report", "other"]),
      body: z.string().trim().min(5).max(2000),
      tournament: maybeUuid,
    }),
    "Add a subject of 3 to 120 characters and describe the problem.",
    (f) => [
      "open_ticket",
      {
        p_subject: f.subject,
        p_category: f.category,
        p_body: f.body,
        p_tournament: f.tournament,
      },
    ],
  ),
  "ticket-reply": form(
    z.object({ ticket: uuid, body: z.string().trim().min(1).max(2000) }),
    "Write a reply of up to 2000 characters.",
    (f) => ["reply_ticket", { p_ticket: f.ticket, p_body: f.body }],
  ),
  "ticket-status": form(
    z.object({
      ticket: uuid,
      status: z.enum(["open", "answered", "closed"]),
    }),
    "Support request not found.",
    (f) => ["set_ticket_status", { p_ticket: f.ticket, p_status: f.status }],
  ),

  // Rankings
  "ranking-season": form(
    z.object({
      id: maybeUuid,
      slug: tournamentSlug,
      name: z.string().trim().min(2).max(80),
      starts_on: date,
      ends_on: z.union([z.literal(""), date]).default(""),
      points_win: points.default(3),
      points_draw: points.default(1),
      points_loss: points.default(0),
      status: z.enum(["draft", "active", "closed"]).default("draft"),
      published: z.enum(["true", "false"]).default("false"),
    }),
    "Check the season name, URL handle, dates and points (0 to 10).",
    (f) => [
      "save_ranking_season",
      {
        p_id: f.id,
        p_slug: f.slug,
        p_name: f.name,
        p_starts: f.starts_on,
        p_ends: f.ends_on || null,
        p_win: f.points_win,
        p_draw: f.points_draw,
        p_loss: f.points_loss,
        p_status: f.status,
        p_published: f.published === "true",
      },
    ],
  ),
  "ranking-recompute": form(
    z.object({ season: uuid }),
    "Season not found.",
    (f) => ["recompute_rankings", { p_season: f.season }],
  ),
  "ranking-adjust": form(
    z.object({
      season: uuid,
      squad: uuid,
      points: z.coerce
        .number()
        .int()
        .min(-100)
        .max(100)
        .refine((n) => n !== 0),
      reason: z.string().trim().min(5).max(300),
    }),
    "Enter -100 to 100 points (not 0) and a reason of 5 to 300 characters.",
    (f) => [
      "adjust_ranking",
      {
        p_season: f.season,
        p_squad: f.squad,
        p_points: f.points,
        p_reason: f.reason,
      },
    ],
  ),
};

const allowedNextPaths = new Set(["/org-admin", "/player"]);

function safeNext(raw: unknown): string | null {
  return typeof raw === "string" && allowedNextPaths.has(raw) ? raw : null;
}

export async function accountAction(
  _: string,
  data: FormData,
): Promise<string> {
  const client = await supabase();
  if (!client)
    return "Connect Supabase in apps/web/.env.local to activate accounts and dashboards.";
  const action = data.get("action");
  const address = email.safeParse(data.get("email"));
  const secret = password.safeParse(data.get("password"));
  const site = process.env.LEGACY_SITE_URL || "http://127.0.0.1:3100";

  if (action === "login") {
    if (!address.success || !secret.success)
      return "Enter a valid email and password.";
    const { error } = await client.auth.signInWithPassword({
      email: address.data,
      password: secret.data,
    });
    if (error) return "Sign-in failed. Check your email and password.";
    const { user, access } = await currentAccess(client);
    if (!access) {
      await client.auth.signOut({ scope: "local" });
      return "This account is suspended or not set up. Contact Legacy Esports support.";
    }
    const jar = await cookies();
    const preferredNext =
      safeNext(user?.user_metadata?.onboarding_path) ??
      safeNext(jar.get("legacy_next")?.value);
    if (jar.has("legacy_next")) jar.delete("legacy_next");
    const defaultDash = primaryDashboard(access);
    if (defaultDash !== "player") redirect("/" + defaultDash);
    redirect(preferredNext === "/org-admin" ? "/org-admin" : "/player");
  }

  if (action === "sign-up") {
    const displayName = name.safeParse(data.get("name"));
    if (!address.success || !secret.success || !displayName.success)
      return "Enter your name, a valid email and a password of 8 to 72 characters.";
    const nextPath = safeNext(data.get("next"));
    const jar = await cookies();
    // Every new account starts as a Player; platform roles can never be chosen
    // here. onboarding_path is strictly a UI redirect preference (allowlisted
    // to "/org-admin" or "/player"), never a role, and Postgres completely
    // ignores it for authorization.
    const { data: created, error } = await client.auth.signUp({
      email: address.data,
      password: secret.data,
      options: {
        data: {
          display_name: displayName.data,
          ...(nextPath ? { onboarding_path: nextPath } : {}),
        },
        emailRedirectTo:
          site +
          "/auth/confirm" +
          (nextPath ? "?next=" + encodeURIComponent(nextPath) : ""),
      },
    });
    if (error)
      return "Could not create the account. Try another email or try again shortly.";
    if (created.session) {
      jar.delete("legacy_next");
      redirect(nextPath ?? "/player");
    }
    if (nextPath) {
      jar.set("legacy_next", nextPath, {
        httpOnly: true,
        maxAge: 60 * 60,
        path: "/",
        sameSite: "lax",
      });
    } else {
      jar.delete("legacy_next");
    }
    return "Check your email for a confirmation link, then sign in once confirmed.";
  }

  if (action === "recovery") {
    if (!address.success) return "Enter a valid email.";
    const { error } = await client.auth.resetPasswordForEmail(address.data, {
      redirectTo: site + "/auth/confirm?type=recovery",
    });
    if (error) return "Could not send a recovery link. Try again shortly.";
    return "If this email has an account, a recovery link has been sent.";
  }

  const { user, access } = await currentAccess(client);
  if (!user || !access) {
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
    redirect("/" + primaryDashboard(access));
  }

  const handler = typeof action === "string" ? forms[action] : undefined;
  if (!handler) return "Action unavailable.";
  const values: Record<string, unknown> = Object.fromEntries(data);
  values.permissions = data.getAll("permissions").map(String);
  const prepared = handler(values);
  if ("error" in prepared) return prepared.error;

  const result = await client.rpc(prepared.rpc, prepared.args);
  if (result.error) {
    if (result.error.code === "23505")
      return "That URL handle, tag, email, game ID or squad spot is already in use.";
    if (result.error.code === "23503")
      return "Something this refers to no longer exists. Refresh and try again.";
    if (result.error.code === "23514") return "Check the fields and try again.";
    return result.error.message || "Could not save. Check your access and fields.";
  }
  const back =
    prepared.back === "/dashboard"
      ? "/" + primaryDashboard(access)
      : prepared.back;
  const selected = uuid.safeParse(values.t);
  redirect(back + "?saved=1" + (selected.success ? "&t=" + selected.data : ""));
}
