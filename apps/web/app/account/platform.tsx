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

export async function SuperAdminWorkspace({ client, access, saved }: Props) {
  if (access.platform_role !== "super_admin") return <NoAccess />;
  const from: From = "/super-admin";
  const [accounts, orgs, tournaments, pending, staff] = await Promise.all([
    client.from("accounts").select("user_id", { count: "exact", head: true }),
    client.from("organizations").select("id", { count: "exact", head: true }),
    client.from("tournaments").select("id", { count: "exact", head: true }),
    client
      .from("hosting_requests")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending"),
    client.rpc("scope_people", { p_kind: "platform" }),
  ]);
  return (
    <>
      <Saved show={saved} />
      <div className="grid3 staff-stats">
        <Stat label="Accounts" value={accounts.count ?? 0} />
        <Stat label="Organizations" value={orgs.count ?? 0} />
        <Stat label="Tournaments" value={tournaments.count ?? 0} />
        <Stat label="Pending hosting requests" value={pending.count ?? 0} />
      </div>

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
      {staff.error ? (
        <DataError />
      ) : (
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
      )}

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
      <Modules client={client} access={access} from="/admin" />
    </>
  );
}

/** Admin modules shared by the Super Admin and Platform Staff dashboards. */
async function Modules({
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
        <UsersModule client={client} access={access} from={from} />
      )}
      {can(access, "organizations") && (
        <OrganizationsModule client={client} access={access} from={from} />
      )}
      {can(access, "hosting") && (
        <HostingModule client={client} from={from} />
      )}
      {can(access, "tournaments") && (
        <TournamentsModule client={client} from={from} />
      )}
      {can(access, "players") && (
        <PlayersModule client={client} from={from} />
      )}
      {can(access, "audit") && <AuditModule client={client} />}
      {(["content", "support", "rankings"] as const)
        .filter((key) => can(access, key))
        .map((key) => (
          <div key={key} className="account-tile">
            <h2>{permissionLabel(key)}</h2>
            <p>
              This module is granted, but its tools are not built yet. They
              will use this permission when they arrive.
            </p>
          </div>
        ))}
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
