import { Suspense } from "react";
import Link from "next/link";
import {
  can,
  staffPermissions,
  type Access,
  type StaffPermission,
  type SupabaseClient,
} from "../../lib/access";
import { AccountForm } from "./form";
import {
  AuditList,
  Badge,
  Bio,
  Button,
  DataError,
  EmailLine,
  Hidden,
  Line,
  PeopleList,
  Saved,
  Stat,
  TournamentForm,
  WorkspaceSkeleton,
  tournamentStatuses,
  type AuditRow,
  type Person,
} from "./parts";

type Props = {
  client: SupabaseClient;
  access: Access;
  saved: boolean;
  selected?: string;
};
type From = "/super-admin" | "/admin";

type AccountRow = {
  user_id: string;
  email: string | null;
  display_name: string;
  suspended: boolean;
  created_at: string;
};
type OrgRow = {
  id: string;
  slug: string;
  name: string;
  unlimited_hosting: boolean;
};
type HostingRequest = {
  id: string;
  event_name: string;
  note: string;
  status: string;
  created_at: string;
  organizations: { name: string } | null;
};
type Entitlement = {
  id: string;
  event_name: string;
  consumed_at: string | null;
  organizations: { name: string } | null;
};
type TournamentRow = {
  id: string;
  slug: string;
  name: string;
  status: string;
  published: boolean;
  organizations: { name: string } | null;
};
type PrivateIds = { game_id: string; server_id: string; contact_note: string };
type Profile = {
  id: string;
  handle: string;
  display_name: string;
  ign: string;
  role: string;
  bio: string;
  user_id: string | null;
  player_private_ids?: PrivateIds | PrivateIds[] | null;
};

const permissionLabel = (key: StaffPermission) =>
  staffPermissions.find(([k]) => k === key)?.[1] ?? key;

function NoAccess() {
  return (
    <div className="account-tile">
      <p role="alert">This dashboard is not part of your account&apos;s roles.</p>
      <Link className="btn" href="/dashboard">
        Go to your dashboard
      </Link>
    </div>
  );
}

async function PlatformStaffList({
  client,
  from,
}: {
  client: SupabaseClient;
  from: From;
}) {
  const staff = await client.rpc("scope_people", { p_kind: "platform" });
  if (staff.error) return <DataError />;
  return (
    <PeopleList
      people={(staff.data ?? []) as Person[]}
      empty="No Platform Staff yet."
      remove={(p) =>
        p.role === "platform_staff" && p.email ? (
          <Button
            action="platform-staff"
            label="Revoke"
            from={from}
            fields={{ operation: "revoke", email: p.email }}
          />
        ) : null
      }
    />
  );
}

export async function SuperAdminWorkspace({ client, access, saved }: Props) {
  if (access.platform_role !== "super_admin") return <NoAccess />;
  const from: From = "/super-admin";
  return (
    <>
      <Saved show={saved} />
      <Suspense fallback={<WorkspaceSkeleton />}>
        <Analytics client={client} />
      </Suspense>

      <h2>Platform Staff</h2>
      <div className="account-tile">
        <h3>Grant or update Platform Staff</h3>
        <p>
          The person must create an account first. Staff only get the modules
          you tick here.
        </p>
        <AccountForm action="platform-staff" label="Save Platform Staff">
          <Hidden name="from" value={from} />
          <Hidden name="operation" value="grant" />
          <EmailLine label="Staff account email" />
          <fieldset>
            <legend>Modules</legend>
            <div className="grid3">
              {staffPermissions.map(([key, label]) => (
                <label key={key}>
                  <input type="checkbox" name="permissions" value={key} />{" "}
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
        </AccountForm>
      </div>
      <Suspense fallback={<WorkspaceSkeleton />}>
        <PlatformStaffList client={client} from={from} />
      </Suspense>

      <Modules client={client} access={access} from={from} />
    </>
  );
}

export async function StaffWorkspace({ client, access, saved }: Props) {
  if (access.platform_role !== "platform_staff") return <NoAccess />;
  return (
    <>
      <Saved show={saved} />
      <div className="account-tile">
        <h2>Your modules</h2>
        {access.permissions.length ? (
          <p>
            {access.permissions.map((key) => (
              <Badge key={key}>{permissionLabel(key)}</Badge>
            ))}
          </p>
        ) : (
          <p>
            No modules have been granted to your account yet. Ask the Super
            Admin to grant the modules you need.
          </p>
        )}
      </div>
      {access.permissions.length > 0 && (
        <Suspense fallback={<WorkspaceSkeleton />}>
          <Analytics client={client} />
        </Suspense>
      )}
      <Modules client={client} access={access} from="/admin" />
    </>
  );
}

/** Admin modules shared by the Super Admin and Platform Staff dashboards. */
function Modules({
  client,
  access,
  from,
}: {
  client: SupabaseClient;
  access: Access;
  from: From;
}) {
  return (
    <>
      {can(access, "users") && (
        <Suspense fallback={<WorkspaceSkeleton />}>
          <UsersModule client={client} access={access} from={from} />
        </Suspense>
      )}
      {can(access, "organizations") && (
        <Suspense fallback={<WorkspaceSkeleton />}>
          <OrganizationsModule client={client} access={access} from={from} />
        </Suspense>
      )}
      {can(access, "hosting") && (
        <Suspense fallback={<WorkspaceSkeleton />}>
          <HostingModule client={client} from={from} />
        </Suspense>
      )}
      {can(access, "tournaments") && (
        <Suspense fallback={<WorkspaceSkeleton />}>
          <TournamentsModule client={client} from={from} />
        </Suspense>
      )}
      {can(access, "players") && (
        <Suspense fallback={<WorkspaceSkeleton />}>
          <PlayersModule client={client} from={from} />
        </Suspense>
      )}
      {can(access, "content") && (
        <Suspense fallback={<WorkspaceSkeleton />}>
          <ContentModule client={client} from={from} />
        </Suspense>
      )}
      {can(access, "support") && (
        <Suspense fallback={<WorkspaceSkeleton />}>
          <SupportModule client={client} from={from} />
        </Suspense>
      )}
      {can(access, "rankings") && (
        <Suspense fallback={<WorkspaceSkeleton />}>
          <RankingsModule client={client} from={from} />
        </Suspense>
      )}
      {can(access, "audit") && (
        <Suspense fallback={<WorkspaceSkeleton />}>
          <AuditModule client={client} />
        </Suspense>
      )}
    </>
  );
}

async function UsersModule({
  client,
  access,
  from,
}: {
  client: SupabaseClient;
  access: Access;
  from: From;
}) {
  const result = await client
    .from("accounts")
    .select("user_id,email,display_name,suspended,created_at")
    .order("created_at", { ascending: false })
    .limit(50)
    .returns<AccountRow[]>();
  return (
    <>
      <h2>Users and suspensions</h2>
      <div className="account-tile">
        <h3>Suspend or restore an account</h3>
        <AccountForm action="suspension" label="Save">
          <Hidden name="from" value={from} />
          <div className="grid2">
            <EmailLine />
            <label>
              Access
              <select name="suspend" defaultValue="true">
                <option value="true">Suspend</option>
                <option value="false">Restore</option>
              </select>
            </label>
          </div>
        </AccountForm>
      </div>
      {result.error ? (
        <DataError />
      ) : !result.data.length ? (
        <p>No accounts yet.</p>
      ) : (
        <div className="staff-list">
          {result.data.map((a) => (
            <article key={a.user_id} className="account-tile staff-row">
              <div>
                <h3>{a.display_name}</h3>
                <p>
                  {a.email ?? "No email"}{" "}
                  {a.suspended && <Badge muted>Suspended</Badge>}
                </p>
              </div>
              {a.user_id !== access.user_id && a.email && (
                <div className="actions">
                  <Button
                    action="suspension"
                    label={a.suspended ? "Unsuspend" : "Suspend"}
                    from={from}
                    fields={{
                      email: a.email,
                      suspend: a.suspended ? "false" : "true",
                    }}
                  />
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </>
  );
}

async function OrganizationsModule({
  client,
  access,
  from,
}: {
  client: SupabaseClient;
  access: Access;
  from: From;
}) {
  const [orgs, members] = await Promise.all([
    client
      .from("organizations")
      .select("id,slug,name,unlimited_hosting")
      .order("name")
      .returns<OrgRow[]>(),
    client
      .from("organization_members")
      .select("organization_id")
      .returns<{ organization_id: string }[]>(),
  ]);
  if (orgs.error || members.error)
    return (
      <>
        <h2>Organizations</h2>
        <DataError />
      </>
    );
  const counts = new Map<string, number>();
  for (const m of members.data)
    counts.set(m.organization_id, (counts.get(m.organization_id) ?? 0) + 1);
  const superAdmin = access.platform_role === "super_admin";
  return (
    <>
      <h2>Organizations</h2>
      {orgs.data.length > 0 && (
        <div className="account-tile">
          <h3>Add or remove an Organization Admin</h3>
          <AccountForm action="org-admin" label="Save">
            <Hidden name="from" value={from} />
            <div className="grid3">
              <label>
                Organization
                <select name="org">
                  {orgs.data.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </label>
              <EmailLine />
              <label>
                Change
                <select name="operation" defaultValue="add">
                  <option value="add">Add as Organization Admin</option>
                  <option value="remove">Remove as Organization Admin</option>
                </select>
              </label>
            </div>
          </AccountForm>
        </div>
      )}
      {!orgs.data.length ? (
        <p>No organizations yet.</p>
      ) : (
        <div className="staff-list">
          {orgs.data.map((o) => {
            const admins = counts.get(o.id) ?? 0;
            return (
              <article key={o.id} className="account-tile staff-row">
                <div>
                  <h3>
                    <Link href={"/organizations/" + o.slug}>{o.name}</Link>
                  </h3>
                  <p>
                    {admins} Organization Admin{admins === 1 ? "" : "s"}{" "}
                    {admins === 0 && <Badge muted>No admin</Badge>}{" "}
                    {o.unlimited_hosting && <Badge>Unlimited hosting</Badge>}
                  </p>
                </div>
                {superAdmin && (
                  <div className="actions">
                    <Button
                      action="unlimited-hosting"
                      label={
                        o.unlimited_hosting
                          ? "Require hosting approval"
                          : "Allow unlimited hosting"
                      }
                      from={from}
                      fields={{
                        org: o.id,
                        enabled: o.unlimited_hosting ? "false" : "true",
                      }}
                    />
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}

async function HostingModule({
  client,
  from,
}: {
  client: SupabaseClient;
  from: From;
}) {
  const [requests, entitlements] = await Promise.all([
    client
      .from("hosting_requests")
      .select("id,event_name,note,status,created_at,organizations(name)")
      .eq("status", "pending")
      .order("created_at")
      .returns<HostingRequest[]>(),
    client
      .from("hosting_entitlements")
      .select("id,event_name,consumed_at,organizations(name)")
      .order("granted_at", { ascending: false })
      .limit(20)
      .returns<Entitlement[]>(),
  ]);
  return (
    <>
      <h2>Hosting requests</h2>
      {requests.error ? (
        <DataError />
      ) : !requests.data.length ? (
        <p>No pending hosting requests.</p>
      ) : (
        <div className="staff-list">
          {requests.data.map((r) => (
            <article key={r.id} className="account-tile staff-row">
              <div>
                <h3>{r.event_name}</h3>
                <p>
                  {r.organizations?.name ?? "Unknown organization"}
                  {r.note ? ` · ${r.note}` : ""}
                </p>
              </div>
              <div className="actions">
                <Button
                  action="review-hosting"
                  label="Approve"
                  from={from}
                  fields={{ request: r.id, decision: "approve" }}
                />
                <Button
                  action="review-hosting"
                  label="Reject"
                  from={from}
                  fields={{ request: r.id, decision: "reject" }}
                />
              </div>
            </article>
          ))}
        </div>
      )}
      <h3>Recent hosting entitlements</h3>
      {entitlements.error ? (
        <DataError />
      ) : !entitlements.data.length ? (
        <p>No entitlements granted yet.</p>
      ) : (
        <ul className="audit-list">
          {entitlements.data.map((e) => (
            <li key={e.id}>
              <strong>{e.event_name}</strong> ·{" "}
              {e.organizations?.name ?? "Unknown organization"}{" "}
              {e.consumed_at ? <Badge muted>Used</Badge> : <Badge>Available</Badge>}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

async function TournamentsModule({
  client,
  from,
}: {
  client: SupabaseClient;
  from: From;
}) {
  const [tournaments, orgs] = await Promise.all([
    client
      .from("tournaments")
      .select("id,slug,name,status,published,organizations(name)")
      .order("created_at", { ascending: false })
      .returns<TournamentRow[]>(),
    client
      .from("organizations")
      .select("id,name")
      .order("name")
      .returns<{ id: string; name: string }[]>(),
  ]);
  return (
    <>
      <h2>Tournaments</h2>
      <details className="account-tile">
        <summary>Create Legacy Esports tournament</summary>
        <TournamentForm
          from={from}
          orgs={orgs.data ?? []}
          allowUnassigned
        />
      </details>
      {tournaments.error ? (
        <DataError />
      ) : !tournaments.data.length ? (
        <p>No tournaments yet.</p>
      ) : (
        <div className="staff-list">
          {tournaments.data.map((t) => (
            <article key={t.id} className="account-tile staff-row">
              <div>
                <h3>{t.name}</h3>
                <p>
                  {t.status} ·{" "}
                  <Badge muted={!t.published}>
                    {t.published ? "Published" : "Private draft"}
                  </Badge>
                  {` · ${t.organizations?.name ?? "Legacy Esports"}`}
                </p>
              </div>
              <div className="actions">
                <Link className="btn" href={"/tournament-admin?t=" + t.id}>
                  Manage
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}

async function PlayersModule({
  client,
  from,
}: {
  client: SupabaseClient;
  from: From;
}) {
  const result = await client
    .from("player_profiles")
    .select(
      "id,handle,display_name,ign,role,bio,user_id,player_private_ids(game_id,server_id,contact_note)",
    )
    .order("display_name")
    .limit(100)
    .returns<Profile[]>();
  return (
    <>
      <h2>Players and squads</h2>
      <div className="account-tile">
        <h3>Add or update a player profile</h3>
        <p>
          Public profiles appear on the website. Game IDs, Server IDs and
          contact notes stay private. Players with an account manage their own
          profile, so use this for moderation and players without an account.
        </p>
        <AccountForm action="save-player" label="Save player">
          <Hidden name="from" value={from} />
          <div className="grid2">
            <Line
              name="handle"
              label="Public URL handle"
              pattern="[a-z0-9][a-z0-9\\-]{2,29}"
              max={30}
              placeholder="zain"
            />
            <Line name="name" label="Display name" placeholder="Zain" />
          </div>
          <div className="grid2">
            <Line name="ign" label="In-game name (IGN)" max={40} />
            <Line
              name="role"
              label="Role / Position"
              max={40}
              placeholder="Jungle / Captain / IGL"
            />
          </div>
          <div className="grid3">
            <Line name="game_id" label="Private Game ID" max={40} />
            <Line
              name="server_id"
              label="Private Server ID (optional)"
              max={20}
              required={false}
            />
            <Line
              name="contact"
              label="Private contact note (optional)"
              max={120}
              required={false}
              placeholder="Discord or WhatsApp"
            />
          </div>
          <Bio />
        </AccountForm>
      </div>

      <h3>
        Player profiles ({result.error ? 0 : result.data.length})
      </h3>
      {result.error ? (
        <DataError />
      ) : !result.data.length ? (
        <p>No players yet.</p>
      ) : (
        <div className="roster">
          {result.data.map((p) => {
            const priv = Array.isArray(p.player_private_ids)
              ? p.player_private_ids[0]
              : p.player_private_ids;
            return (
              <details key={p.id}>
                <summary>
                  {p.display_name} (@{p.handle}) · {p.ign} · {p.role}{" "}
                  {p.user_id ? <Badge>Has account</Badge> : <Badge muted>No account</Badge>}
                </summary>
                <p>
                  Private ID: {priv?.game_id || "—"}
                  {priv?.server_id ? ` (${priv.server_id})` : ""}
                  {priv?.contact_note ? ` · Contact: ${priv.contact_note}` : ""}
                </p>
                <Link href={"/players/" + p.handle}>
                  View public player page →
                </Link>
              </details>
            );
          })}
        </div>
      )}
    </>
  );
}

async function AuditModule({ client }: { client: SupabaseClient }) {
  const result = await client
    .from("audit_logs")
    .select("id,actor_role,action,target,details,created_at")
    .order("created_at", { ascending: false })
    .limit(30)
    .returns<AuditRow[]>();
  return (
    <>
      <h2>Audit log</h2>
      {result.error ? <DataError /> : <AuditList rows={result.data} />}
    </>
  );
}

// Shared formatting helpers for the modules below.
const pkt = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    timeZone: "Asia/Karachi",
    dateStyle: "medium",
    timeStyle: "short",
  }) + " PKT";
const day = (date: string) =>
  new Date(date + "T00:00:00Z").toLocaleDateString("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
const n = (value: unknown) => (typeof value === "number" ? value : 0);

function Paragraphs({ text }: { text: string }) {
  return (
    <>
      {text
        .split(/\n{2,}/)
        .map((block) => block.trim())
        .filter(Boolean)
        .map((block, i) => (
          <p key={i}>
            {block.split("\n").map((line, j) => (
              <span key={j}>
                {j > 0 && <br />}
                {line}
              </span>
            ))}
          </p>
        ))}
    </>
  );
}

function TrueFalse({
  name,
  label,
  value,
  yes,
  no,
}: {
  name: string;
  label: string;
  value: boolean;
  yes: string;
  no: string;
}) {
  return (
    <label>
      {label}
      <select name={name} defaultValue={value ? "true" : "false"}>
        <option value="false">{no}</option>
        <option value="true">{yes}</option>
      </select>
    </label>
  );
}

// Analytics -----------------------------------------------------------------

type Counts = Record<string, number>;
type PlatformAnalytics = {
  users?: {
    accounts: number;
    suspended: number;
    new_7_days: number;
    new_30_days: number;
    weekly_signups: { week: string; count: number }[] | null;
  };
  organizations?: {
    total: number;
    without_admin: number;
    unlimited_hosting: number;
  };
  tournaments?: {
    by_status: Counts | null;
    published: number;
    registrations: Counts | null;
    matches: Counts | null;
    results_to_review: number;
    reports_30_days: number;
  };
  hosting?: {
    pending: number;
    approved: number;
    rejected: number;
    available: number;
    used: number;
  };
  players?: {
    profiles: number;
    linked_to_account: number;
    squads: number;
    active_members: number;
  };
  content?: { published: number; drafts: number };
  support?: { open: number; answered: number; closed: number };
  rankings?: { seasons: number; active_season: string | null };
};

/** Counts for the modules this account holds, from one database call. */
async function Analytics({ client }: { client: SupabaseClient }) {
  const { data, error } = await client.rpc("platform_analytics");
  if (error || !data)
    return (
      <>
        <h2>Analytics</h2>
        <DataError />
      </>
    );
  const a = data as PlatformAnalytics;
  const weeks = a.users?.weekly_signups ?? [];
  return (
    <>
      <h2>Analytics</h2>
      {a.users && (
        <>
          <h3>Users</h3>
          <div className="grid3 staff-stats">
            <Stat label="Accounts" value={n(a.users.accounts)} />
            <Stat label="Suspended" value={n(a.users.suspended)} />
            <Stat label="New in 7 days" value={n(a.users.new_7_days)} />
            <Stat label="New in 30 days" value={n(a.users.new_30_days)} />
          </div>
          {weeks.length > 0 && (
            <details className="account-tile">
              <summary>Sign-ups per week (last 8 weeks)</summary>
              <ul className="audit-list">
                {weeks.map((w) => (
                  <li key={w.week}>
                    Week of {day(w.week.slice(0, 10))} ·{" "}
                    <strong>{n(w.count)}</strong>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
      {a.organizations && (
        <>
          <h3>Organizations</h3>
          <div className="grid3 staff-stats">
            <Stat label="Organizations" value={n(a.organizations.total)} />
            <Stat
              label="Without an admin"
              value={n(a.organizations.without_admin)}
            />
            <Stat
              label="Unlimited hosting"
              value={n(a.organizations.unlimited_hosting)}
            />
          </div>
        </>
      )}
      {a.tournaments && (
        <>
          <h3>Tournaments</h3>
          <div className="grid3 staff-stats">
            {tournamentStatuses.map((status) => (
              <Stat
                key={status}
                label={status}
                value={n(a.tournaments?.by_status?.[status])}
              />
            ))}
            <Stat label="Published" value={n(a.tournaments.published)} />
            <Stat
              label="Registrations pending / approved"
              value={`${n(a.tournaments.registrations?.pending)} / ${n(
                a.tournaments.registrations?.approved,
              )}`}
            />
            <Stat
              label="Registrations rejected / withdrawn"
              value={`${n(a.tournaments.registrations?.rejected)} / ${n(
                a.tournaments.registrations?.withdrawn,
              )}`}
            />
            <Stat
              label="Matches scheduled / completed / byes"
              value={`${n(a.tournaments.matches?.scheduled)} / ${n(
                a.tournaments.matches?.completed,
              )} / ${n(a.tournaments.matches?.bye)}`}
            />
            <Stat
              label="Results to review"
              value={n(a.tournaments.results_to_review)}
            />
            <Stat
              label="Disputes and incidents (30 days)"
              value={n(a.tournaments.reports_30_days)}
            />
          </div>
        </>
      )}
      {a.hosting && (
        <>
          <h3>Hosting</h3>
          <div className="grid3 staff-stats">
            <Stat label="Pending requests" value={n(a.hosting.pending)} />
            <Stat
              label="Approved / rejected"
              value={`${n(a.hosting.approved)} / ${n(a.hosting.rejected)}`}
            />
            <Stat
              label="Entitlements available / used"
              value={`${n(a.hosting.available)} / ${n(a.hosting.used)}`}
            />
          </div>
        </>
      )}
      {a.players && (
        <>
          <h3>Players and squads</h3>
          <div className="grid3 staff-stats">
            <Stat label="Player profiles" value={n(a.players.profiles)} />
            <Stat
              label="Linked to an account"
              value={n(a.players.linked_to_account)}
            />
            <Stat label="Squads" value={n(a.players.squads)} />
            <Stat
              label="Active roster spots"
              value={n(a.players.active_members)}
            />
          </div>
        </>
      )}
      {(a.content || a.support || a.rankings) && (
        <>
          <h3>Content, support and rankings</h3>
          <div className="grid3 staff-stats">
            {a.content && (
              <Stat
                label="News published / drafts"
                value={`${n(a.content.published)} / ${n(a.content.drafts)}`}
              />
            )}
            {a.support && (
              <Stat
                label="Support open / answered / closed"
                value={`${n(a.support.open)} / ${n(a.support.answered)} / ${n(
                  a.support.closed,
                )}`}
              />
            )}
            {a.rankings && (
              <Stat
                label={`Ranking seasons · ${
                  a.rankings.active_season
                    ? "active: " + a.rankings.active_season
                    : "none active"
                }`}
                value={n(a.rankings.seasons)}
              />
            )}
          </div>
        </>
      )}
    </>
  );
}

// Website content: platform announcements shown on the public news page ------

type Announcement = {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  published: boolean;
  published_at: string | null;
  created_at: string;
};

function AnnouncementForm({
  from,
  item,
}: {
  from: From;
  item?: Announcement;
}) {
  return (
    <AccountForm
      action="announcement"
      label={item ? "Save announcement" : "Create announcement"}
    >
      <Hidden name="from" value={from} />
      <Hidden name="scope" value="platform" />
      <Hidden name="target" value="" />
      {item && <Hidden name="id" value={item.id} />}
      <Line name="title" label="Title" max={120} value={item?.title} />
      <label>
        Text
        <textarea
          name="body"
          maxLength={4000}
          required
          defaultValue={item?.body ?? ""}
        />
      </label>
      <div className="grid2">
        <TrueFalse
          name="published"
          label="Visibility"
          value={item?.published ?? false}
          yes="Published on the news page"
          no="Draft"
        />
        <TrueFalse
          name="pinned"
          label="Position"
          value={item?.pinned ?? false}
          yes="Pinned to the top"
          no="Normal"
        />
      </div>
    </AccountForm>
  );
}

async function ContentModule({
  client,
  from,
}: {
  client: SupabaseClient;
  from: From;
}) {
  const result = await client
    .from("announcements")
    .select("id,title,body,pinned,published,published_at,created_at")
    .eq("scope", "platform")
    .order("pinned", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(50)
    .returns<Announcement[]>();
  return (
    <>
      <h2>Website content</h2>
      <details className="account-tile">
        <summary>Write a news announcement</summary>
        <p>
          Published platform announcements appear on the public news page.
          Drafts stay private to content staff.
        </p>
        <AnnouncementForm from={from} />
      </details>
      {result.error ? (
        <DataError />
      ) : !result.data.length ? (
        <p>No platform announcements yet.</p>
      ) : (
        <div className="staff-list">
          {result.data.map((a) => (
            <article key={a.id} className="account-tile">
              <h3>{a.title}</h3>
              <p>
                {a.published ? (
                  <Badge>Published</Badge>
                ) : (
                  <Badge muted>Draft</Badge>
                )}{" "}
                {a.pinned && <Badge>Pinned</Badge>}
                {a.published_at
                  ? ` · First published ${pkt(a.published_at)}`
                  : ` · Created ${pkt(a.created_at)}`}
              </p>
              <p>
                {a.body.length > 180 ? a.body.slice(0, 180) + "…" : a.body}
              </p>
              <details>
                <summary>Edit</summary>
                <AnnouncementForm from={from} item={a} />
              </details>
              {!a.published_at && (
                <div className="actions">
                  <Button
                    action="delete-announcement"
                    label="Delete draft"
                    from={from}
                    fields={{ id: a.id }}
                  />
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </>
  );
}

// Support requests -----------------------------------------------------------

type TicketMessage = {
  id: string;
  author_name: string;
  staff: boolean;
  body: string;
  created_at: string;
};
type Ticket = {
  id: string;
  requester_name: string;
  requester_email: string | null;
  subject: string;
  category: string;
  status: string;
  created_at: string;
  support_messages: TicketMessage[] | null;
};

const ticketCategories: Record<string, string> = {
  account: "Account",
  tournament: "Tournament",
  squad: "Squad",
  report: "Report",
  other: "Other",
};
const ticketStatusActions: [string, string][] = [
  ["open", "Mark open"],
  ["answered", "Mark answered"],
  ["closed", "Close"],
];

function TicketList({
  tickets,
  from,
  empty,
}: {
  tickets: Ticket[];
  from: From;
  empty: string;
}) {
  if (!tickets.length) return <p>{empty}</p>;
  return (
    <div className="roster">
      {tickets.map((t) => (
        <details key={t.id}>
          <summary>
            {t.subject} · {ticketCategories[t.category] ?? t.category} ·{" "}
            {t.requester_name} · {pkt(t.created_at)}
          </summary>
          <p>
            Requested by {t.requester_name}
            {t.requester_email ? ` (${t.requester_email})` : ""} ·{" "}
            {t.status === "closed" ? (
              <Badge muted>Closed</Badge>
            ) : (
              <Badge>{t.status === "open" ? "Open" : "Answered"}</Badge>
            )}
          </p>
          {(t.support_messages ?? []).length > 0 ? (
            <ul className="audit-list">
              {(t.support_messages ?? []).map((m) => (
                <li key={m.id}>
                  <strong>{m.author_name}</strong>{" "}
                  {m.staff && <Badge>Support</Badge>} · {pkt(m.created_at)}
                  <Paragraphs text={m.body} />
                </li>
              ))}
            </ul>
          ) : (
            <p>No messages yet.</p>
          )}
          <AccountForm action="ticket-reply" label="Send reply">
            <Hidden name="from" value={from} />
            <Hidden name="ticket" value={t.id} />
            <label>
              Reply
              <textarea name="body" maxLength={2000} required />
            </label>
          </AccountForm>
          <div className="actions">
            {ticketStatusActions
              .filter(([status]) => status !== t.status)
              .map(([status, label]) => (
                <Button
                  key={status}
                  action="ticket-status"
                  label={label}
                  from={from}
                  fields={{ ticket: t.id, status }}
                />
              ))}
          </div>
        </details>
      ))}
    </div>
  );
}

async function SupportModule({
  client,
  from,
}: {
  client: SupabaseClient;
  from: From;
}) {
  const query = (status: string, limit: number) =>
    client
      .from("support_tickets")
      .select(
        "id,requester_name,requester_email,subject,category,status,created_at,support_messages(id,author_name,staff,body,created_at)",
      )
      .eq("status", status)
      .order("created_at", { ascending: false })
      .order("created_at", {
        referencedTable: "support_messages",
        ascending: true,
      })
      .limit(limit)
      .returns<Ticket[]>();
  const [open, answered, closed] = await Promise.all([
    query("open", 100),
    query("answered", 100),
    query("closed", 20),
  ]);
  if (open.error || answered.error || closed.error)
    return (
      <>
        <h2>Support requests</h2>
        <DataError />
      </>
    );
  return (
    <>
      <h2>Support requests</h2>
      <p>
        A staff reply marks a request answered. A reply from the requester
        opens it again.
      </p>
      <h3>Open ({open.data.length})</h3>
      <TicketList tickets={open.data} from={from} empty="No open requests." />
      <h3>Answered ({answered.data.length})</h3>
      <TicketList
        tickets={answered.data}
        from={from}
        empty="No answered requests waiting on the requester."
      />
      <h3>Recently closed</h3>
      <TicketList
        tickets={closed.data}
        from={from}
        empty="No closed requests yet."
      />
    </>
  );
}

// Rankings -------------------------------------------------------------------

type Season = {
  id: string;
  slug: string;
  name: string;
  starts_on: string;
  ends_on: string | null;
  points_win: number;
  points_draw: number;
  points_loss: number;
  rules_version: number;
  status: string;
  published: boolean;
  computed_at: string | null;
};
type SquadRef = { name: string; tag: string; slug: string } | null;
type Entry = {
  season_id: string;
  squad_id: string;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  adjustment: number;
  points: number;
  rank: number;
  squads: SquadRef;
};
type Adjustment = {
  id: string;
  season_id: string;
  points: number;
  reason: string;
  created_at: string;
  squads: SquadRef;
};

function PointsInput({
  name,
  label,
  value,
}: {
  name: string;
  label: string;
  value: number;
}) {
  return (
    <label>
      {label}
      <input
        name={name}
        type="number"
        min={0}
        max={10}
        step={1}
        defaultValue={value}
        required
      />
    </label>
  );
}

function SeasonForm({ from, season }: { from: From; season?: Season }) {
  return (
    <AccountForm
      action="ranking-season"
      label={season ? "Save season" : "Create season"}
    >
      <Hidden name="from" value={from} />
      {season && <Hidden name="id" value={season.id} />}
      <div className="grid2">
        <Line name="name" label="Season name" max={80} value={season?.name} />
        <Line
          name="slug"
          label="URL handle"
          pattern="[a-z0-9][a-z0-9\-]{2,49}"
          max={50}
          value={season?.slug}
          placeholder="season-1"
        />
      </div>
      <div className="grid2">
        <Line
          name="starts_on"
          label="Starts on"
          type="date"
          value={season?.starts_on}
        />
        <Line
          name="ends_on"
          label="Ends on (optional)"
          type="date"
          required={false}
          value={season?.ends_on ?? ""}
        />
      </div>
      <div className="grid3">
        <PointsInput
          name="points_win"
          label="Points for a win"
          value={season?.points_win ?? 3}
        />
        <PointsInput
          name="points_draw"
          label="Points for a draw"
          value={season?.points_draw ?? 1}
        />
        <PointsInput
          name="points_loss"
          label="Points for a loss"
          value={season?.points_loss ?? 0}
        />
      </div>
      <div className="grid2">
        <label>
          Status
          <select name="status" defaultValue={season?.status ?? "draft"}>
            <option value="draft">Draft</option>
            <option value="active">Active (only one at a time)</option>
            <option value="closed">Closed</option>
          </select>
        </label>
        <TrueFalse
          name="published"
          label="Visibility"
          value={season?.published ?? false}
          yes="Published on the rankings page"
          no="Private"
        />
      </div>
    </AccountForm>
  );
}

function EntriesTable({ entries }: { entries: Entry[] }) {
  if (!entries.length)
    return <p>No standings yet. Recompute the season to build them.</p>;
  return (
    <div className="table-wrap" role="region" aria-label="Season standings" tabIndex={0}>
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>Squad</th>
            <th>P</th>
            <th>W</th>
            <th>D</th>
            <th>L</th>
            <th>Adj.</th>
            <th>Pts</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((e) => (
            <tr key={e.squad_id}>
              <td>{e.rank}</td>
              <td>
                {e.squads ? `${e.squads.name} (${e.squads.tag})` : "Squad"}
              </td>
              <td>{e.played}</td>
              <td>{e.wins}</td>
              <td>{e.draws}</td>
              <td>{e.losses}</td>
              <td>{e.adjustment}</td>
              <td>{e.points}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

async function RankingsModule({
  client,
  from,
}: {
  client: SupabaseClient;
  from: From;
}) {
  const [seasons, entries, adjustments, squads] = await Promise.all([
    client
      .from("ranking_seasons")
      .select(
        "id,slug,name,starts_on,ends_on,points_win,points_draw,points_loss,rules_version,status,published,computed_at",
      )
      .order("starts_on", { ascending: false })
      .returns<Season[]>(),
    client
      .from("ranking_entries")
      .select(
        "season_id,squad_id,played,wins,draws,losses,adjustment,points,rank,squads(name,tag,slug)",
      )
      .order("rank")
      .limit(2000)
      .returns<Entry[]>(),
    client
      .from("ranking_adjustments")
      .select("id,season_id,points,reason,created_at,squads(name,tag,slug)")
      .order("created_at", { ascending: false })
      .limit(200)
      .returns<Adjustment[]>(),
    client
      .from("squads")
      .select("id,name,tag")
      .order("name")
      .limit(500)
      .returns<{ id: string; name: string; tag: string }[]>(),
  ]);
  if (seasons.error || entries.error || adjustments.error)
    return (
      <>
        <h2>Rankings</h2>
        <DataError />
      </>
    );
  return (
    <>
      <h2>Rankings</h2>
      <p>
        No official ranking formula is approved yet, so each season sets its own
        points, and only published results from published tournaments count.
      </p>
      <details className="account-tile">
        <summary>Create a ranking season</summary>
        <SeasonForm from={from} />
      </details>
      {!seasons.data.length ? (
        <p>No ranking seasons yet.</p>
      ) : (
        seasons.data.map((s) => {
          const rows = entries.data.filter((e) => e.season_id === s.id);
          const history = adjustments.data.filter((a) => a.season_id === s.id);
          const closed = s.status === "closed";
          return (
            <article key={s.id} className="account-tile">
              <h3>{s.name}</h3>
              <p>
                <Badge muted={s.status !== "active"}>
                  {s.status === "active"
                    ? "Active"
                    : closed
                      ? "Closed"
                      : "Draft"}
                </Badge>{" "}
                <Badge muted={!s.published}>
                  {s.published ? "Published" : "Private"}
                </Badge>
                {` · ${day(s.starts_on)} to ${
                  s.ends_on ? day(s.ends_on) : "open end"
                } · Rules v${s.rules_version}: win ${s.points_win}, draw ${
                  s.points_draw
                }, loss ${s.points_loss} · ${
                  s.computed_at
                    ? "Computed " + pkt(s.computed_at)
                    : "Not computed yet"
                }`}
              </p>
              {!closed && (
                <div className="actions">
                  <Button
                    action="ranking-recompute"
                    label="Recompute standings"
                    from={from}
                    fields={{ season: s.id }}
                  />
                </div>
              )}
              <EntriesTable entries={rows} />
              <details>
                <summary>Edit season</summary>
                {closed && (
                  <p>
                    This season is closed, so its dates and points are kept as
                    they were.
                  </p>
                )}
                <SeasonForm from={from} season={s} />
              </details>
              {!closed && (squads.data ?? []).length > 0 && (
                <details>
                  <summary>Adjust a squad&apos;s points</summary>
                  <AccountForm action="ranking-adjust" label="Save adjustment">
                    <Hidden name="from" value={from} />
                    <Hidden name="season" value={s.id} />
                    <div className="grid2">
                      <label>
                        Squad
                        <select name="squad">
                          {(squads.data ?? []).map((q) => (
                            <option key={q.id} value={q.id}>
                              {q.name} ({q.tag})
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Points (-100 to 100, not 0)
                        <input
                          name="points"
                          type="number"
                          min={-100}
                          max={100}
                          step={1}
                          required
                        />
                      </label>
                    </div>
                    <Line
                      name="reason"
                      label="Reason (shown to rankings staff only)"
                      max={300}
                    />
                  </AccountForm>
                </details>
              )}
              {history.length > 0 && (
                <>
                  <h4>Adjustments</h4>
                  <ul className="audit-list">
                    {history.map((a) => (
                      <li key={a.id}>
                        <strong>
                          {a.points > 0 ? "+" : ""}
                          {a.points}
                        </strong>{" "}
                        · {a.squads?.name ?? "Squad"} · {a.reason} ·{" "}
                        {pkt(a.created_at)}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </article>
          );
        })
      )}
    </>
  );
}
