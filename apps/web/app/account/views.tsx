import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  canAccess,
  getRequestStaff,
  homeForRole,
  parsePortal,
  roleLabel,
  staffPortals,
  type StaffAccount,
  type StaffRole,
  type SupabaseClient,
} from "../../lib/staff";
import { supabase } from "../../lib/supabase";
import { AccountForm } from "./form";
import { DashboardLink } from "./nav-link";

type Profile = {
  id: string;
  handle: string;
  display_name: string;
  ign: string;
  role: string;
  bio: string;
  player_private_ids?:
    | { game_id: string; server_id: string; contact_note: string }
    | { game_id: string; server_id: string; contact_note: string }[]
    | null;
};
type Squad = {
  id: string;
  slug: string;
  name: string;
  tag: string;
  bio: string;
};
type Member = {
  role: string;
  slot: string;
  squad_id: string;
  player_profiles: Profile;
};
type Org = {
  id: string;
  slug: string;
  name: string;
  bio: string;
  owner_user_id: string | null;
};
type Tournament = {
  id: string;
  slug: string;
  name: string;
  game: string;
  status: string;
  prize_pool: string;
  max_squads: number;
  starts_on: string | null;
  description: string;
  published: boolean;
  created_by: string | null;
  organizations: { name: string } | null;
};
type AuditRow = {
  id: string;
  actor_role: string;
  action: string;
  target: string;
  details: string;
  created_at: string;
};

const portalOrder: StaffRole[] = ["super_admin", "admin", "organizer"];
const tournamentStatuses = [
  "Registration Open",
  "Upcoming",
  "Ongoing",
  "Completed",
];

function Panel({
  title,
  path,
  staff,
  children,
}: {
  title: string;
  path?: string;
  staff?: StaffAccount;
  children: React.ReactNode;
}) {
  const body = (
    <>
      <div className="heading">
        <h1>{title}</h1>
      </div>
      {children}
    </>
  );
  return path && staff ? (
    <section className="section account dashboard">
      <DashboardNav path={path} staff={staff} />
      <div className="dashboard-main">{body}</div>
    </section>
  ) : (
    <section className="section account">{body}</section>
  );
}

function DashboardNav({ path, staff }: { path: string; staff: StaffAccount }) {
  const links: [string, string][] = [];
  if (canAccess(staff.role, "super_admin"))
    links.push(["Super Admin", "/super-admin"]);
  if (canAccess(staff.role, "admin")) links.push(["Admin Panel", "/admin"]);
  links.push(
    ["Organizer Hub", "/organizer"],
    ["Players", "/organizer/players"],
    ["Squads", "/organizer/squads"],
    ["Tournaments", "/organizer/tournaments"],
    ["Change password", "/reset-password"],
  );
  return (
    <nav className="account-nav" aria-label="Staff dashboard">
      <Link href="/" className="account-brand">
        <img
          src="/logo-mark.webp"
          alt=""
          width={452}
          height={512}
          aria-hidden
        />
        <span>Legacy Esports</span>
      </Link>
      <div className="staff-meta">
        <strong>{staff.display_name}</strong>
        <span className="role-badge">{roleLabel(staff.role)}</span>
      </div>
      {links.map(([label, href]) => (
        <DashboardLink key={href} href={href} active={path === href}>
          {label}
        </DashboardLink>
      ))}
      <div className="account-nav-footer">
        <AccountForm action="logout" label="Sign out" />
      </div>
    </nav>
  );
}

function Line({
  name,
  label,
  value = "",
  pattern,
  max = 50,
  required = true,
  placeholder,
  type = "text",
}: {
  name: string;
  label: string;
  value?: string;
  pattern?: string;
  max?: number;
  required?: boolean;
  placeholder?: string;
  type?: string;
}) {
  return (
    <label>
      {label}
      <input
        name={name}
        type={type}
        defaultValue={value}
        required={required}
        pattern={pattern}
        maxLength={max}
        placeholder={placeholder}
      />
    </label>
  );
}

function Bio({ value = "", label = "About" }: { value?: string; label?: string }) {
  return (
    <label>
      {label}
      <textarea name="bio" maxLength={500} defaultValue={value} />
    </label>
  );
}

function DataError() {
  return (
    <p role="alert">
      Could not load private data. Check your Supabase connection and database
      migration, then try again.
    </p>
  );
}

function WorkspaceSkeleton() {
  return (
    <div
      className="workspace-skeleton"
      role="status"
      aria-label="Loading workspace"
    >
      <div className="grid3 staff-stats">
        <div className="skeleton sk-card" />
        <div className="skeleton sk-card" />
        <div className="skeleton sk-card" />
      </div>
      <div className="skeleton sk-panel" />
      <div className="skeleton sk-row" />
      <div className="skeleton sk-row" />
    </div>
  );
}

function AccessDenied({ staff }: { staff: StaffAccount }) {
  return (
    <div className="account-tile">
      <p role="alert">
        Your account ({roleLabel(staff.role)}) does not have access to this
        private workspace.
      </p>
      <Link className="btn" href={homeForRole(staff.role)}>
        Return to {roleLabel(staff.role)} dashboard
      </Link>
    </div>
  );
}

function StaffManager({
  staff,
  members,
  audits,
  from,
  saved,
}: {
  staff: StaffAccount;
  members: StaffAccount[];
  audits: AuditRow[];
  from: "/super-admin" | "/admin";
  saved: boolean;
}) {
  const superMode = from === "/super-admin";
  const visible = superMode
    ? members
    : members.filter((m) => m.role === "organizer");
  return (
    <>
      {saved && <p role="status">Staff permissions updated.</p>}
      <div className="account-tile">
        <h2>
          {superMode ? "Assign Admin or Organizer" : "Assign Organizer"}
        </h2>
        <p>
          Create the user in Supabase Authentication first, then assign their
          UUID here to grant private dashboard access.
        </p>
        <AccountForm
          action="manage-staff"
          label={superMode ? "Save staff role" : "Assign organizer"}
        >
          <input type="hidden" name="operation" value="assign" />
          <input type="hidden" name="from" value={from} />
          <div className="grid2">
            <Line
              name="user_id"
              label="Supabase Auth User UUID"
              max={36}
              placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
            />
            <Line
              name="email"
              label="Staff email"
              type="email"
              max={120}
              placeholder="staff@legacyesports.gg"
            />
          </div>
          <div className="grid2">
            <Line
              name="name"
              label="Display name"
              max={50}
              placeholder="Tournament Lead"
            />
            {superMode ? (
              <label>
                Assigned role
                <select name="role" defaultValue="organizer">
                  <option value="admin">Admin</option>
                  <option value="organizer">Organizer</option>
                </select>
              </label>
            ) : (
              <input type="hidden" name="role" value="organizer" />
            )}
          </div>
        </AccountForm>
      </div>

      <h2>{superMode ? "Authorized staff accounts" : "Organizer accounts"}</h2>
      {!visible.length ? (
        <p>No accounts assigned yet.</p>
      ) : (
        <div className="staff-list">
          {visible.map((m) => {
            const canEdit =
              m.user_id !== staff.user_id &&
              m.role !== "super_admin" &&
              (superMode || m.role === "organizer");
            return (
              <article key={m.user_id} className="account-tile staff-row">
                <div>
                  <h3>{m.display_name}</h3>
                  <p>
                    {m.email} ·{" "}
                    <span className="role-badge">{roleLabel(m.role)}</span>{" "}
                    {m.suspended && (
                      <span className="role-badge suspended">Suspended</span>
                    )}
                  </p>
                </div>
                {canEdit && (
                  <div className="actions">
                    <AccountForm
                      action="manage-staff"
                      label={m.suspended ? "Unsuspend" : "Suspend"}
                    >
                      <input
                        type="hidden"
                        name="operation"
                        value={m.suspended ? "unsuspend" : "suspend"}
                      />
                      <input type="hidden" name="user_id" value={m.user_id} />
                      <input type="hidden" name="from" value={from} />
                    </AccountForm>
                    <AccountForm action="manage-staff" label="Revoke">
                      <input type="hidden" name="operation" value="revoke" />
                      <input type="hidden" name="user_id" value={m.user_id} />
                      <input type="hidden" name="from" value={from} />
                    </AccountForm>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      <h2>Recent audit log</h2>
      {!audits.length ? (
        <p>No staff activity recorded yet.</p>
      ) : (
        <ul className="audit-list">
          {audits.map((row) => (
            <li key={row.id}>
              <strong>{row.action}</strong> · {row.actor_role} → {row.target}
              {row.details ? ` (${row.details})` : ""}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

async function SuperAdminWorkspace({
  client,
  staff,
  saved,
}: {
  client: SupabaseClient;
  staff: StaffAccount;
  saved: boolean;
}) {
  if (!canAccess(staff.role, "super_admin")) return <AccessDenied staff={staff} />;
  const [members, audits, players, squads, tournaments] = await Promise.all([
    client
      .from("staff_accounts")
      .select("user_id,email,display_name,role,suspended,created_at")
      .order("created_at", { ascending: true })
      .returns<StaffAccount[]>(),
    client
      .from("audit_logs")
      .select("id,actor_role,action,target,details,created_at")
      .order("created_at", { ascending: false })
      .limit(20)
      .returns<AuditRow[]>(),
    client.from("player_profiles").select("id", { count: "exact", head: true }),
    client.from("squads").select("id", { count: "exact", head: true }),
    client.from("tournaments").select("id", { count: "exact", head: true }),
  ]);
  if (members.error || audits.error) return <DataError />;
  const adminCount = members.data.filter(
    (m) => m.role === "admin" && !m.suspended,
  ).length;
  const orgCount = members.data.filter(
    (m) => m.role === "organizer" && !m.suspended,
  ).length;
  return (
    <>
      <div className="grid3 staff-stats">
        <div className="account-tile">
          <small>Active Admins</small>
          <h3>{adminCount}</h3>
        </div>
        <div className="account-tile">
          <small>Active Organizers</small>
          <h3>{orgCount}</h3>
        </div>
        <div className="account-tile">
          <small>Players / Squads / Tournaments</small>
          <h3>
            {players.count ?? 0} / {squads.count ?? 0} /{" "}
            {tournaments.count ?? 0}
          </h3>
        </div>
      </div>
      <StaffManager
        staff={staff}
        members={members.data}
        audits={audits.data}
        from="/super-admin"
        saved={saved}
      />
    </>
  );
}

async function AdminWorkspace({
  client,
  staff,
  saved,
}: {
  client: SupabaseClient;
  staff: StaffAccount;
  saved: boolean;
}) {
  if (!canAccess(staff.role, "admin")) return <AccessDenied staff={staff} />;
  const [members, audits] = await Promise.all([
    client
      .from("staff_accounts")
      .select("user_id,email,display_name,role,suspended,created_at")
      .order("created_at", { ascending: true })
      .returns<StaffAccount[]>(),
    client
      .from("audit_logs")
      .select("id,actor_role,action,target,details,created_at")
      .order("created_at", { ascending: false })
      .limit(20)
      .returns<AuditRow[]>(),
  ]);
  if (members.error || audits.error) return <DataError />;
  return (
    <StaffManager
      staff={staff}
      members={members.data}
      audits={audits.data}
      from="/admin"
      saved={saved}
    />
  );
}

async function OrganizerOverview({
  client,
  staff,
  saved,
}: {
  client: SupabaseClient;
  staff: StaffAccount;
  saved: boolean;
}) {
  const [orgs, players, squads, tournaments] = await Promise.all([
    client
      .from("organizations")
      .select("id,slug,name,bio,owner_user_id")
      .order("name")
      .returns<Org[]>(),
    client.from("player_profiles").select("id", { count: "exact", head: true }),
    client.from("squads").select("id", { count: "exact", head: true }),
    client.from("tournaments").select("id", { count: "exact", head: true }),
  ]);
  if (orgs.error) return <DataError />;
  const manageable = canAccess(staff.role, "admin")
    ? orgs.data
    : orgs.data.filter((o) => o.owner_user_id === staff.user_id);
  return (
    <>
      {saved && <p role="status">Organization saved.</p>}
      <div className="grid3 staff-stats">
        <Link className="account-tile" href="/organizer/players">
          <small>Managed Players</small>
          <h3>{players.count ?? 0} →</h3>
        </Link>
        <Link className="account-tile" href="/organizer/squads">
          <small>Managed Squads</small>
          <h3>{squads.count ?? 0} →</h3>
        </Link>
        <Link className="account-tile" href="/organizer/tournaments">
          <small>Tournaments (Draft &amp; Live)</small>
          <h3>{tournaments.count ?? 0} →</h3>
        </Link>
      </div>

      <div className="account-tile">
        <h2>Create organization</h2>
        <AccountForm action="create-organization" label="Create organization">
          <div className="grid2">
            <Line name="name" label="Organization name" />
            <Line
              name="slug"
              label="Public URL handle"
              pattern="[a-z0-9][a-z0-9\\-]{2,29}"
              max={30}
              placeholder="legacy-arena"
            />
          </div>
          <Bio />
        </AccountForm>
      </div>

      <h2>Organizations</h2>
      {!manageable.length ? (
        <p>No organizations assigned to your account yet.</p>
      ) : (
        manageable.map((o) => (
          <article key={o.id} className="account-tile">
            <h3>
              <Link href={"/organizations/" + o.slug}>{o.name}</Link>
            </h3>
            {o.bio && <p>{o.bio}</p>}
            <details>
              <summary>Edit organization</summary>
              <AccountForm action="manage-organization" label="Save changes">
                <input type="hidden" name="org" value={o.id} />
                <Line name="name" label="Organization name" value={o.name} />
                <Bio value={o.bio} />
              </AccountForm>
            </details>
          </article>
        ))
      )}
    </>
  );
}

async function PlayersWorkspace({
  client,
  saved,
}: {
  client: SupabaseClient;
  saved: boolean;
}) {
  const result = await client
    .from("player_profiles")
    .select(
      "id,handle,display_name,ign,role,bio,player_private_ids(game_id,server_id,contact_note)",
    )
    .order("display_name")
    .limit(100)
    .returns<Profile[]>();
  if (result.error) return <DataError />;
  return (
    <>
      {saved && <p role="status">Player saved.</p>}
      <div className="account-tile">
        <h2>Add or update player</h2>
        <p>
          Public profiles appear on the website. Game IDs, Server IDs, and
          contact notes stay private to Super Admin, Admin, and Organizers.
        </p>
        <AccountForm action="save-player" label="Save player">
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

      <h2>Managed players ({result.data.length})</h2>
      {!result.data.length ? (
        <p>No players added yet.</p>
      ) : (
        <div className="roster">
          {result.data.map((p) => {
            const priv = Array.isArray(p.player_private_ids)
              ? p.player_private_ids[0]
              : p.player_private_ids;
            return (
              <details key={p.id}>
                <summary>
                  {p.display_name} (@{p.handle}) · {p.ign} · {p.role}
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

async function SquadsWorkspace({
  client,
  saved,
}: {
  client: SupabaseClient;
  saved: boolean;
}) {
  const [squads, members] = await Promise.all([
    client
      .from("squads")
      .select("id,slug,name,tag,bio")
      .order("name")
      .returns<Squad[]>(),
    client
      .from("squad_memberships")
      .select("squad_id,role,slot,player_profiles(id,handle,display_name,ign,role,bio)")
      .is("left_at", null)
      .returns<Member[]>(),
  ]);
  if (squads.error || members.error) return <DataError />;
  return (
    <>
      {saved && <p role="status">Squad updated.</p>}
      <div className="account-tile">
        <h2>Create squad</h2>
        <AccountForm action="create-squad" label="Create squad">
          <div className="grid3">
            <Line name="name" label="Squad name" />
            <Line
              name="slug"
              label="Public URL handle"
              pattern="[a-z0-9][a-z0-9\\-]{2,29}"
              max={30}
            />
            <Line
              name="tag"
              label="Tag (2–6 uppercase)"
              pattern="[A-Z0-9]{2,6}"
              max={6}
            />
          </div>
          <Bio />
        </AccountForm>
      </div>

      <h2>Managed squads ({squads.data.length})</h2>
      {!squads.data.length ? (
        <p>No squads created yet.</p>
      ) : (
        squads.data.map((team) => {
          const roster = members.data.filter((m) => m.squad_id === team.id);
          return (
            <article key={team.id} className="account-tile">
              <h3>
                <Link href={"/squads/" + team.slug}>
                  {team.name} [{team.tag}]
                </Link>
              </h3>
              {team.bio && <p>{team.bio}</p>}
              <div className="grid2 account-tools">
                <details>
                  <summary>Edit squad</summary>
                  <AccountForm action="manage-squad" label="Save squad">
                    <input type="hidden" name="squad" value={team.id} />
                    <input type="hidden" name="operation" value="edit" />
                    <Line name="target" label="Squad name" value={team.name} />
                    <Line
                      name="value"
                      label="Squad tag"
                      value={team.tag}
                      pattern="[A-Z0-9]{2,6}"
                      max={6}
                    />
                    <label>
                      About
                      <textarea
                        name="extra"
                        maxLength={500}
                        defaultValue={team.bio}
                      />
                    </label>
                  </AccountForm>
                </details>
                <details>
                  <summary>Add player to roster</summary>
                  <AccountForm action="manage-squad" label="Add player">
                    <input type="hidden" name="squad" value={team.id} />
                    <input type="hidden" name="operation" value="add" />
                    <Line
                      name="target"
                      label="Player URL handle"
                      max={30}
                      placeholder="zain"
                    />
                    <label>
                      Squad role
                      <select name="value" defaultValue="player">
                        <option value="player">Player</option>
                        <option value="captain">Captain</option>
                        <option value="manager">Manager</option>
                      </select>
                    </label>
                    <label>
                      Roster slot
                      <select name="extra" defaultValue="starter">
                        <option value="starter">Starter</option>
                        <option value="substitute">Substitute</option>
                      </select>
                    </label>
                  </AccountForm>
                </details>
              </div>
              <h4>Active roster ({roster.length})</h4>
              {!roster.length ? (
                <p>No active players assigned yet.</p>
              ) : (
                <div className="roster">
                  {roster.map((m) => (
                    <details key={m.player_profiles.id}>
                      <summary>
                        {m.player_profiles.display_name} ·{" "}
                        {m.player_profiles.role} · {m.slot} · {m.role}
                      </summary>
                      <div className="account-tools">
                        <AccountForm action="manage-squad" label="Update role">
                          <input type="hidden" name="squad" value={team.id} />
                          <input type="hidden" name="operation" value="role" />
                          <input
                            type="hidden"
                            name="target"
                            value={m.player_profiles.handle}
                          />
                          <select name="value" defaultValue={m.role}>
                            <option value="player">Player</option>
                            <option value="captain">Captain</option>
                            <option value="manager">Manager</option>
                          </select>
                        </AccountForm>
                        <AccountForm action="manage-squad" label="Update slot">
                          <input type="hidden" name="squad" value={team.id} />
                          <input type="hidden" name="operation" value="slot" />
                          <input
                            type="hidden"
                            name="target"
                            value={m.player_profiles.handle}
                          />
                          <select name="value" defaultValue={m.slot}>
                            <option value="starter">Starter</option>
                            <option value="substitute">Substitute</option>
                          </select>
                        </AccountForm>
                        <AccountForm action="manage-squad" label="Remove">
                          <input type="hidden" name="squad" value={team.id} />
                          <input
                            type="hidden"
                            name="operation"
                            value="remove"
                          />
                          <input
                            type="hidden"
                            name="target"
                            value={m.player_profiles.handle}
                          />
                        </AccountForm>
                      </div>
                    </details>
                  ))}
                </div>
              )}
            </article>
          );
        })
      )}
    </>
  );
}

async function TournamentsWorkspace({
  client,
  staff,
  saved,
}: {
  client: SupabaseClient;
  staff: StaffAccount;
  saved: boolean;
}) {
  const [tournaments, orgs] = await Promise.all([
    client
      .from("tournaments")
      .select(
        "id,slug,name,game,status,prize_pool,max_squads,starts_on,description,published,created_by,organizations(name)",
      )
      .order("created_at", { ascending: false })
      .returns<Tournament[]>(),
    client.from("organizations").select("id,slug,name,bio,owner_user_id").order("name").returns<Org[]>(),
  ]);
  if (tournaments.error || orgs.error) return <DataError />;
  const visible = canAccess(staff.role, "admin")
    ? tournaments.data
    : tournaments.data.filter((t) => t.created_by === staff.user_id || t.published);
  return (
    <>
      {saved && <p role="status">Tournament saved.</p>}
      <div className="account-tile">
        <h2>Create or update tournament</h2>
        <p>
          Drafts stay private to staff. Switch visibility to Published when
          ready for visitors to view.
        </p>
        <AccountForm action="save-tournament" label="Save tournament">
          <div className="grid2">
            <Line name="name" label="Tournament name" max={80} />
            <Line
              name="slug"
              label="URL slug"
              pattern="[a-z0-9][a-z0-9\\-]{2,49}"
              max={50}
              placeholder="winter-clash-2026"
            />
          </div>
          <div className="grid3">
            <Line
              name="game"
              label="Game title"
              value="Mobile Legends: Bang Bang"
              max={60}
            />
            <label>
              Status
              <select name="status" defaultValue="Registration Open">
                {tournamentStatuses.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label>
              Organization
              <select name="org" defaultValue="">
                <option value="">Legacy Esports (unassigned)</option>
                {orgs.data.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="grid3">
            <Line
              name="prize"
              label="Prize pool (optional)"
              max={40}
              required={false}
              placeholder="PKR 200,000"
            />
            <Line
              name="max_squads"
              label="Max squads"
              type="number"
              value="16"
              max={3}
            />
            <Line
              name="starts_on"
              label="Start date (optional)"
              type="date"
              required={false}
            />
          </div>
          <label>
            Visibility
            <select name="published" defaultValue="false">
              <option value="false">Private draft (staff only)</option>
              <option value="true">Published (publicly viewable)</option>
            </select>
          </label>
          <label>
            Description
            <textarea name="description" maxLength={1000} />
          </label>
        </AccountForm>
      </div>

      <h2>Tournaments ({visible.length})</h2>
      {!visible.length ? (
        <p>No tournaments created yet.</p>
      ) : (
        visible.map((t) => (
          <article key={t.id} className="account-tile">
            <h3>{t.name}</h3>
            <p>
              {t.game} · {t.status} ·{" "}
              <span
                className={
                  t.published ? "role-badge" : "role-badge suspended"
                }
              >
                {t.published ? "Published" : "Private draft"}
              </span>
              {t.prize_pool ? ` · ${t.prize_pool}` : ""}
              {t.organizations?.name ? ` · ${t.organizations.name}` : ""}
            </p>
            {t.description && <p>{t.description}</p>}
          </article>
        ))
      )}
    </>
  );
}

export async function AccountView({
  path,
  message,
  saved,
  portalParam,
}: {
  path: string[];
  message?: string;
  saved: boolean;
  portalParam?: string;
}) {
  const [section, tab] = path;
  const { client, userId, staff } = await getRequestStaff();
  const portal = parsePortal(portalParam);

  const authRoutes = new Set(["login", "recovery", "reset-password"]);
  const validOrganizerTabs = new Set(["players", "squads", "tournaments"]);
  const validSections = new Set([
    "login",
    "recovery",
    "reset-password",
    "dashboard",
    "super-admin",
    "admin",
    "organizer",
  ]);
  if (
    !validSections.has(section) ||
    path.length > 2 ||
    (tab && (section !== "organizer" || !validOrganizerTabs.has(tab)))
  )
    notFound();

  if (section === "login") {
    const info = staffPortals[portal];
    return (
      <Panel title="Staff & Organizer Login">
        <div className="grid2 feature">
          <img
            className="b"
            src="/b9.webp"
            alt="Esports competitors on a tournament stage"
          />
          <AccountForm action="login" label={info.heading}>
            <div className="auth-brand">
              <img
                src="/logo-mark.webp"
                alt=""
                width={452}
                height={512}
                aria-hidden
              />
              <span>Legacy Esports</span>
            </div>
            <div className="portal-tabs" role="tablist" aria-label="Login role">
              {portalOrder.map((role) => (
                <Link
                  key={role}
                  href={`/login?role=${role}`}
                  role="tab"
                  aria-selected={portal === role}
                  className={
                    portal === role ? "portal-tab active" : "portal-tab"
                  }
                >
                  {staffPortals[role].label}
                </Link>
              ))}
            </div>
            <p className="portal-note">{info.note}</p>
            {!client && (
              <p className="account-notice">
                Connect Supabase in apps/web/.env.local to activate live sign-in
                for Super Admin, Admin, and Organizer accounts.
              </p>
            )}
            {message === "denied" && (
              <p role="alert">
                Access denied. Only active Super Admin, Admin, or Organizer
                accounts can access private workspaces.
              </p>
            )}
            {message === "link" && (
              <p role="alert">
                This link is invalid or has expired. Request a new recovery
                link.
              </p>
            )}
            <input type="hidden" name="portal" value={portal} />
            <label>
              Email
              <input autoComplete="email" name="email" type="email" required />
            </label>
            <label>
              Password
              <input
                autoComplete="current-password"
                name="password"
                type="password"
                minLength={8}
                maxLength={72}
                required
              />
            </label>
            <div className="auth-links">
              <Link href="/recovery">Forgot password?</Link>
              <Link href="/">Return to site →</Link>
            </div>
          </AccountForm>
        </div>
      </Panel>
    );
  }

  if (section === "recovery") {
    return (
      <Panel title="Recover staff password">
        <div className="grid2 feature">
          <img
            className="b"
            src="/b9.webp"
            alt="Esports competitors on a tournament stage"
          />
          <AccountForm action="recovery" label="Send recovery link">
            <div className="auth-brand">
              <img
                src="/logo-mark.webp"
                alt=""
                width={452}
                height={512}
                aria-hidden
              />
              <span>Legacy Esports</span>
            </div>
            <p className="portal-note">
              Enter your authorized Super Admin, Admin, or Organizer email to
              receive a password recovery link.
            </p>
            {!client && (
              <p role="status" className="account-notice">
                Connect Supabase in apps/web/.env.local to enable password
                recovery.
              </p>
            )}
            <label>
              Staff email
              <input autoComplete="email" name="email" type="email" required />
            </label>
            <Link href="/login">Back to Staff Login</Link>
          </AccountForm>
        </div>
      </Panel>
    );
  }

  if (!client) {
    return (
      <Panel title="Private workspace">
        <div className="account-lockup">
          <img
            src="/logo.webp"
            alt="The Legacy Esports"
            width={1024}
            height={967}
            className="brand-showcase"
          />
          <div>
            <p role="status">
              This private workspace is restricted to authorized Super Admin,
              Admin, and Organizer accounts.
            </p>
            <div className="actions">
              <Link className="btn" href="/login">
                Staff Login
              </Link>
              <Link href="/">Return to Legacy Esports →</Link>
            </div>
          </div>
        </div>
      </Panel>
    );
  }

  if (!userId) redirect(authRoutes.has(section) ? "/recovery" : "/login");
  if (!staff) {
    await client.auth.signOut({ scope: "local" });
    redirect("/login?message=denied");
  }

  if (section === "reset-password") {
    return (
      <Panel title="Change password" path="/reset-password" staff={staff}>
        <div className="account-tile">
          <AccountForm action="reset-password" label="Save new password">
            <label>
              New password
              <input
                autoComplete="new-password"
                name="password"
                type="password"
                minLength={8}
                maxLength={72}
                required
              />
            </label>
          </AccountForm>
        </div>
      </Panel>
    );
  }

  if (section === "dashboard") redirect(homeForRole(staff.role));

  const fullPath = "/" + path.join("/");
  const title =
    section === "super-admin"
      ? "Super Admin Dashboard"
      : section === "admin"
        ? "Admin Dashboard"
        : tab === "players"
          ? "Manage Players"
          : tab === "squads"
            ? "Manage Squads"
            : tab === "tournaments"
              ? "Manage Tournaments"
              : "Organizer Dashboard";

  return (
    <Panel title={title} path={fullPath} staff={staff}>
      <Suspense fallback={<WorkspaceSkeleton />}>
        {section === "super-admin" ? (
          <SuperAdminWorkspace client={client} staff={staff} saved={saved} />
        ) : section === "admin" ? (
          <AdminWorkspace client={client} staff={staff} saved={saved} />
        ) : tab === "players" ? (
          <PlayersWorkspace client={client} saved={saved} />
        ) : tab === "squads" ? (
          <SquadsWorkspace client={client} saved={saved} />
        ) : tab === "tournaments" ? (
          <TournamentsWorkspace client={client} staff={staff} saved={saved} />
        ) : (
          <OrganizerOverview client={client} staff={staff} saved={saved} />
        )}
      </Suspense>
    </Panel>
  );
}

export async function PublicDirectory({
  kind,
  slug,
  query = "",
}: {
  kind: string;
  slug?: string;
  query?: string;
}) {
  const client = await supabase();
  if (!client)
    return (
      <Panel title={kind}>
        <p>Connect Supabase to see real {kind}.</p>
      </Panel>
    );
  const table = kind === "players" ? "player_profiles" : kind;
  const field = kind === "players" ? "handle" : "slug";
  const nameField = kind === "players" ? "display_name" : "name";
  if (!slug) {
    let request = client.from(table).select("*").order(nameField).limit(50);
    if (query.trim())
      request = request.ilike(
        nameField,
        "%" + query.trim().slice(0, 50).replace(/[%_]/g, "") + "%",
      );
    const result = await request.returns<(Profile | Squad | Org)[]>();
    return (
      <Panel title={kind}>
        <form className="account-search">
          <label>
            Search by name
            <input name="q" defaultValue={query} maxLength={50} />
          </label>
          <button className="btn">Search</button>
        </form>
        {result.error ? (
          <DataError />
        ) : result.data.length ? (
          <div className="directory">
            {result.data.map((item) => (
              <Link
                className="tile"
                key={item.id}
                href={
                  "/" +
                  kind +
                  "/" +
                  ("handle" in item ? item.handle : item.slug)
                }
              >
                <h3>
                  {"display_name" in item ? item.display_name : item.name}
                </h3>
                <small>
                  {"role" in item
                    ? item.role
                    : "tag" in item
                      ? item.tag
                      : "Organizer"}
                </small>
              </Link>
            ))}
          </div>
        ) : (
          <p>No {kind} found.</p>
        )}
      </Panel>
    );
  }
  const { data, error } = await client
    .from(table)
    .select("*")
    .eq(field, slug)
    .maybeSingle<Profile | Squad | Org>();
  if (error)
    return (
      <Panel title={kind}>
        <DataError />
      </Panel>
    );
  if (!data) notFound();
  return (
    <Panel title={"display_name" in data ? data.display_name : data.name}>
      <p>
        {"ign" in data
          ? data.ign + " · " + data.role
          : "tag" in data
            ? data.tag
            : "Official organizer"}
      </p>
      {data.bio && <p>{data.bio}</p>}
      {"tag" in data && <PublicRoster client={client} id={data.id} />}
      {"handle" in data && <CurrentSquad client={client} id={data.id} />}
    </Panel>
  );
}

async function PublicRoster({
  client,
  id,
}: {
  client: SupabaseClient;
  id: string;
}) {
  const { data, error } = await client
    .from("squad_memberships")
    .select("role,slot,player_profiles(*)")
    .eq("squad_id", id)
    .is("left_at", null)
    .returns<Member[]>();
  if (error) return <DataError />;
  return (
    <>
      <h3>Active roster</h3>
      <ul>
        {data.map((m) => (
          <li key={m.player_profiles.id}>
            <Link href={"/players/" + m.player_profiles.handle}>
              {m.player_profiles.display_name}
            </Link>{" "}
            · {m.player_profiles.role} · {m.slot}
          </li>
        ))}
      </ul>
    </>
  );
}

async function CurrentSquad({
  client,
  id,
}: {
  client: SupabaseClient;
  id: string;
}) {
  const { data, error } = await client
    .from("squad_memberships")
    .select("squads(name,slug)")
    .eq("player_id", id)
    .is("left_at", null)
    .maybeSingle<{ squads: { slug: string; name: string } }>();
  if (error) return <DataError />;
  return (
    data && (
      <p>
        Current squad ·{" "}
        <Link href={"/squads/" + data.squads.slug}>{data.squads.name}</Link>
      </p>
    )
  );
}
