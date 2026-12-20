import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { supabase } from "../../lib/supabase";
import { AccountForm } from "./form";

const roles = ["Jungle", "Gold lane", "Mid lane", "EXP lane", "Roam"];
const authTitles: Record<string, string> = {
  login: "Sign in",
  register: "Create account",
  recovery: "Recover password",
  "reset-password": "Set new password",
};
const workspaces = {
  organizer: "Organizer",
  referee: "Referee",
  admin: "Platform administration",
  competition: "Tournament management",
};
type Client = NonNullable<Awaited<ReturnType<typeof supabase>>>;
type Profile = {
  id: string;
  handle: string;
  display_name: string;
  ign: string;
  role: string;
  bio: string;
};
type Squad = {
  id: string;
  slug: string;
  name: string;
  tag: string;
  bio: string;
  owner_id: string;
};
type Member = {
  role: string;
  slot: string;
  joined_at: string;
  left_at: string | null;
  squad_id: string;
  player_profiles: Profile;
};
type Invite = {
  id: string;
  slot: string;
  squads: { name: string };
  player_profiles: { handle: string };
};
type Org = { id: string; slug: string; name: string; bio: string };
type OrgRole = { role: string; organizations: Org };
const button = (label: string, href: string) => (
  <Link className="btn" href={href}>
    {label}
  </Link>
);

function Panel({
  title,
  path,
  children,
}: {
  title: string;
  path?: string;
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
  return path ? (
    <section className="section account dashboard">
      <DashboardNav path={path} />
      <div className="dashboard-main">{body}</div>
    </section>
  ) : (
    <section className="section account">{body}</section>
  );
}
function Line({
  name,
  label,
  value = "",
  pattern,
  max = 50,
  disabled = false,
}: {
  name: string;
  label: string;
  value?: string;
  pattern?: string;
  max?: number;
  disabled?: boolean;
}) {
  return (
    <label>
      {label}
      <input
        name={name}
        defaultValue={value}
        required
        pattern={pattern}
        maxLength={max}
        readOnly={disabled}
      />
    </label>
  );
}
function Bio({ value = "" }: { value?: string }) {
  return (
    <label>
      About
      <textarea name="bio" maxLength={500} defaultValue={value} />
    </label>
  );
}
function EntityFields({ squad = false }: { squad?: boolean }) {
  return (
    <>
      <Line name="name" label={squad ? "Squad name" : "Organization name"} />
      <Line
        name="slug"
        label="Public URL handle"
        pattern="[a-z0-9][a-z0-9\\-]{2,29}"
        max={30}
      />
      {squad && (
        <Line
          name="tag"
          label="Squad tag (2–6 uppercase letters or digits)"
          pattern="[A-Z0-9]{2,6}"
          max={6}
        />
      )}
      <Bio />
    </>
  );
}
function Slot() {
  return (
    <label>
      Roster slot
      <select name="value">
        <option value="starter">Starter</option>
        <option value="substitute">Substitute</option>
      </select>
    </label>
  );
}
function RosterForm({
  id,
  operation,
  label,
  target,
  children,
}: {
  id: string;
  operation: string;
  label: string;
  target?: string;
  children?: React.ReactNode;
}) {
  return (
    <AccountForm action="squad" label={label}>
      <input type="hidden" name="squad" value={id} />
      <input type="hidden" name="operation" value={operation} />
      {target !== undefined && (
        <input type="hidden" name="target" value={target} />
      )}
      {children}
    </AccountForm>
  );
}
function DashboardNav({ path }: { path: string }) {
  return (
    <nav className="account-nav" aria-label="Dashboard">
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
      {[
        ["Overview", "/dashboard"],
        ["Player profile", "/dashboard/profile"],
        ["My squad", "/dashboard/squad"],
        ["Organizer", "/organizer"],
        ["Change password", "/reset-password"],
      ].map(([label, href]) => (
        <Link
          key={href}
          href={href}
          aria-current={path === href ? "page" : undefined}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
function DataError() {
  return (
    <p role="alert">
      Could not load this data. Check the development database setup and try
      again.
    </p>
  );
}

async function PlayerEditor({
  client,
  id,
  saved,
}: {
  client: Client;
  id: string;
  saved: boolean;
}) {
  const [profile, account] = await Promise.all([
    client
      .from("player_profiles")
      .select("*")
      .eq("id", id)
      .maybeSingle<Profile>(),
    client
      .from("mlbb_accounts")
      .select("player_id,server_id")
      .eq("user_id", id)
      .maybeSingle(),
  ]);
  if (profile.error || account.error) return <DataError />;
  const p = profile.data;
  return (
    <>
      {saved && <p role="status">Profile saved.</p>}
      <AccountForm action="profile" label="Save profile">
        <Line
          name="handle"
          label="Public URL handle"
          value={p?.handle}
          pattern="[a-z0-9][a-z0-9\\-]{2,29}"
          max={30}
          disabled={!!p}
        />
        <Line name="name" label="Display name" value={p?.display_name} />
        <Line name="ign" label="MLBB in-game name" value={p?.ign} max={40} />
        <label>
          Preferred role
          <select name="role" defaultValue={p?.role}>
            {roles.map((role) => (
              <option key={role}>{role}</option>
            ))}
          </select>
        </label>
        <div className="grid2">
          <Line
            name="player"
            label="MLBB player ID (private)"
            value={account.data?.player_id}
            pattern="[0-9]{4,20}"
            max={20}
          />
          <Line
            name="server"
            label="MLBB server ID (private)"
            value={account.data?.server_id}
            pattern="[0-9]{2,10}"
            max={10}
          />
        </div>
        <Bio value={p?.bio} />
        {p && <Link href={"/players/" + p.handle}>View public profile →</Link>}
      </AccountForm>
    </>
  );
}

async function SquadEditor({
  client,
  id,
  saved,
}: {
  client: Client;
  id: string;
  saved: boolean;
}) {
  const own = await client
    .from("squad_memberships")
    .select("role,squads(*)")
    .eq("player_id", id)
    .is("left_at", null)
    .maybeSingle<{ role: string; squads: Squad }>();
  if (own.error) return <DataError />;
  if (!own.data) {
    const profile = await client
      .from("player_profiles")
      .select("id")
      .eq("id", id)
      .maybeSingle();
    if (profile.error) return <DataError />;
    return profile.data ? (
      <AccountForm action="create-squad" label="Create squad">
        <EntityFields squad />
      </AccountForm>
    ) : (
      <>{button("Create your player profile", "/dashboard/profile")}</>
    );
  }
  const { role, squads: team } = own.data;
  const canManage = role === "owner" || role === "manager";
  const [roster, invites] = await Promise.all([
    client
      .from("squad_memberships")
      .select("role,slot,player_profiles(*)")
      .eq("squad_id", team.id)
      .is("left_at", null)
      .returns<Member[]>(),
    client
      .from("squad_invites")
      .select("id,slot,player_profiles(handle)")
      .eq("squad_id", team.id)
      .eq("status", "pending")
      .returns<Invite[]>(),
  ]);
  if (roster.error || invites.error) return <DataError />;
  return (
    <>
      <h2>{team.name}</h2>
      <p>
        {team.tag} · {role} · Mobile Legends: Bang Bang
      </p>
      <Link href={"/squads/" + team.slug}>View squad profile →</Link>
      {saved && <p role="status">Squad updated.</p>}
      <div className="grid2 account-tools">
        {canManage && (
          <>
            <RosterForm id={team.id} operation="edit" label="Save squad">
              <Line name="target" label="Squad name" value={team.name} />
              <Line
                name="value"
                label="Squad tag"
                value={team.tag}
                pattern="[A-Z0-9]{2,6}"
              />
              <Bio value={team.bio} />
            </RosterForm>
            <RosterForm
              id={team.id}
              operation="invite"
              label="Send squad invitation"
            >
              <Line name="target" label="Player URL handle" max={30} />
              <Slot />
            </RosterForm>
          </>
        )}
      </div>
      {canManage && !!invites.data.length && (
        <>
          <h3>Pending invitations</h3>
          {invites.data.map((invite) => (
            <RosterForm
              key={invite.id}
              id={team.id}
              operation="revoke"
              label="Revoke invitation"
              target={invite.player_profiles.handle}
            >
              <p>
                {invite.player_profiles.handle} · {invite.slot}
              </p>
            </RosterForm>
          ))}
        </>
      )}
      <h3>Active roster</h3>
      <div className="roster">
        {roster.data.map(({ player_profiles: p, role: memberRole, slot }) => (
          <details key={p.id}>
            <summary>
              {p.display_name} · {p.role} · {slot} · {memberRole}
            </summary>
            <Link href={"/players/" + p.handle}>View player profile →</Link>
            {role === "owner" && p.id !== id && (
              <div className="account-tools">
                <RosterForm
                  id={team.id}
                  operation="role"
                  target={p.handle}
                  label="Update role"
                >
                  <label>
                    Squad role
                    <select name="value" defaultValue={memberRole}>
                      <option>player</option>
                      <option>manager</option>
                      <option>captain</option>
                    </select>
                  </label>
                </RosterForm>
                <RosterForm
                  id={team.id}
                  operation="slot"
                  target={p.handle}
                  label="Update slot"
                >
                  <Slot />
                </RosterForm>
                <RosterForm
                  id={team.id}
                  operation="remove"
                  target={p.handle}
                  label="Remove from squad"
                />
                <details>
                  <summary>Transfer ownership</summary>
                  <p>{p.display_name} will become the squad owner.</p>
                  <RosterForm
                    id={team.id}
                    operation="transfer"
                    target={p.handle}
                    label="Confirm transfer"
                  />
                </details>
              </div>
            )}
          </details>
        ))}
      </div>
      {role !== "owner" && (
        <RosterForm
          id={team.id}
          operation="leave"
          target=""
          label="Leave squad"
        />
      )}
    </>
  );
}

async function Overview({ client, id }: { client: Client; id: string }) {
  const [profile, memberships, invites, staff, orgs] = await Promise.all([
    client
      .from("player_profiles")
      .select("*")
      .eq("id", id)
      .maybeSingle<Profile>(),
    client
      .from("squad_memberships")
      .select("role,joined_at,left_at,squads(name,slug)")
      .eq("player_id", id)
      .order("joined_at", { ascending: false })
      .returns<
        {
          role: string;
          left_at: string | null;
          squads: { name: string; slug: string };
        }[]
      >(),
    client
      .from("squad_invites")
      .select("id,slot,squads(name)")
      .eq("player_id", id)
      .eq("status", "pending")
      .returns<Invite[]>(),
    client
      .from("platform_staff")
      .select("role")
      .eq("user_id", id)
      .maybeSingle(),
    client.from("organization_memberships").select("role").eq("user_id", id),
  ]);
  if (
    profile.error ||
    memberships.error ||
    invites.error ||
    staff.error ||
    orgs.error
  )
    return <DataError />;
  return (
    <>
      <h2>
        {profile.data ? profile.data.display_name : "Create your MLBB profile"}
      </h2>
      {!profile.data && (
        <p>{button("Set up player profile", "/dashboard/profile")}</p>
      )}
      <h3>Squad history</h3>
      {memberships.data.length ? (
        <ul>
          {memberships.data.map((m, index) => (
            <li key={index}>
              <Link href={"/squads/" + m.squads.slug}>{m.squads.name}</Link> ·{" "}
              {m.left_at ? "Former member" : m.role}
            </li>
          ))}
        </ul>
      ) : (
        <p>You haven’t joined a squad yet.</p>
      )}
      <h3>Squad invitations</h3>
      {!invites.data.length && <p>No pending invitations.</p>}
      {invites.data.map((invite) => (
        <AccountForm key={invite.id} action="invite-response">
          <input type="hidden" name="invite" value={invite.id} />
          <p>
            {invite.squads.name} invited you as a {invite.slot}.
          </p>
          <div className="actions">
            <button className="btn" name="response" value="accept">
              Accept
            </button>
            <button className="btn outline" name="response" value="decline">
              Decline
            </button>
          </div>
        </AccountForm>
      ))}
      <div className="actions account-tools">
        {staff.data && button("Platform dashboard", "/admin")}
        {orgs.data.some((m) =>
          ["owner", "admin", "tournament_admin"].includes(m.role),
        ) && button("Tournament dashboard", "/competition")}
        {orgs.data.some((m) => m.role === "referee") &&
          button("Referee dashboard", "/referee")}
      </div>
      <AccountForm action="logout" label="Sign out" />
    </>
  );
}

async function Workspace({
  client,
  id,
  kind,
}: {
  client: Client;
  id: string;
  kind: keyof typeof workspaces;
}) {
  if (kind === "admin") {
    const result = await client
      .from("platform_staff")
      .select("role")
      .eq("user_id", id)
      .maybeSingle();
    if (result.error) return <DataError />;
    return result.data ? (
      <p>
        Signed in as {result.data.role.replaceAll("_", " ")}. Tournament
        operations are scheduled for Phase 2.
      </p>
    ) : (
      <p>Your account has no platform staff assignment.</p>
    );
  }
  const result = await client
    .from("organization_memberships")
    .select("role,organizations(*)")
    .eq("user_id", id)
    .returns<OrgRole[]>();
  if (result.error) return <DataError />;
  const allowed = result.data.filter((m) =>
    kind === "referee"
      ? m.role === "referee"
      : kind === "competition"
        ? m.role !== "referee"
        : ["owner", "admin"].includes(m.role),
  );
  return (
    <>
      {!allowed.length && <p>No organizations assigned to this dashboard.</p>}
      {allowed.map(({ role, organizations: o }) => (
        <article key={o.id} className="account-tile">
          <h3>
            <Link href={"/organizations/" + o.slug}>{o.name}</Link>
          </h3>
          <p>
            {role.replaceAll("_", " ")} · {o.bio}
          </p>
          {kind === "organizer" && role === "owner" && (
            <OrganizationTools org={o} />
          )}
        </article>
      ))}
      {kind === "organizer" && (
        <>
          <h3>Create an organization</h3>
          <AccountForm action="create-organization" label="Create organization">
            <EntityFields />
          </AccountForm>
        </>
      )}
      {kind !== "organizer" && allowed.length > 0 && (
        <p>
          Match assignments and tournament operations are scheduled for Phase 2.
        </p>
      )}
    </>
  );
}

export async function AccountView({
  path,
  message,
  saved,
}: {
  path: string[];
  message?: string;
  saved: boolean;
}) {
  const [section, tab] = path;
  const client = await supabase();
  const title =
    authTitles[section] ||
    (section === "dashboard"
      ? tab === "profile"
        ? "Player profile"
        : tab === "squad"
          ? "My squad"
          : "Player dashboard"
      : workspaces[section as keyof typeof workspaces]);
  if (
    !title ||
    path.length > 2 ||
    (tab && (section !== "dashboard" || !["profile", "squad"].includes(tab)))
  )
    notFound();
  if (!client)
    return (
      <Panel title={title}>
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
              {authTitles[section]
                ? "Accounts aren’t connected yet. Sign-in and registration will open once they are."
                : "Accounts aren’t connected yet, so this page is locked. It will need a signed-in account."}
            </p>
            <Link href="/">Return to Legacy Esports →</Link>
          </div>
        </div>
      </Panel>
    );
  if (authTitles[section]) {
    if (section === "reset-password") {
      const { data } = await client.auth.getUser();
      if (!data.user) redirect("/recovery");
    }
    return (
      <Panel title={title}>
        <div className="grid2 feature">
          <img
            className="b"
            src="/b9.webp"
            alt="MLBB competitors on a tournament stage"
          />
          <AccountForm
            action={section}
            label={section === "recovery" ? "Send recovery link" : title}
          >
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
            {message === "link" && (
              <p role="alert">
                This link is invalid or has expired. Request a new link.
              </p>
            )}
            {section !== "reset-password" && (
              <label>
                Email
                <input
                  autoComplete="email"
                  name="email"
                  type="email"
                  required
                />
              </label>
            )}
            {section !== "recovery" && (
              <label>
                Password
                <input
                  autoComplete={
                    section === "login" ? "current-password" : "new-password"
                  }
                  name="password"
                  type="password"
                  minLength={8}
                  maxLength={72}
                  required
                />
              </label>
            )}
            {section === "login" ? (
              <>
                <Link href="/register">Create account</Link>
                <Link href="/recovery">Forgot password?</Link>
              </>
            ) : (
              <Link href="/login">Sign in</Link>
            )}
          </AccountForm>
        </div>
      </Panel>
    );
  }
  const { data } = await client.auth.getUser();
  if (!data.user) redirect("/login");
  const id = data.user.id;
  return (
    <Panel title={title} path={"/" + path.join("/")}>
      {section !== "dashboard" ? (
        <Workspace
          client={client}
          id={id}
          kind={section as keyof typeof workspaces}
        />
      ) : tab === "profile" ? (
        <PlayerEditor client={client} id={id} saved={saved} />
      ) : tab === "squad" ? (
        <SquadEditor client={client} id={id} saved={saved} />
      ) : (
        <Overview client={client} id={id} />
      )}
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
                      : "MLBB"}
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
            ? data.tag + " · MLBB"
            : "MLBB organizer"}
      </p>
      {data.bio && <p>{data.bio}</p>}
      {"tag" in data && <PublicRoster client={client} id={data.id} />}
      {"handle" in data && <CurrentSquad client={client} id={data.id} />}
    </Panel>
  );
}
async function PublicRoster({ client, id }: { client: Client; id: string }) {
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
async function CurrentSquad({ client, id }: { client: Client; id: string }) {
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

function OrganizationTools({ org }: { org: Org }) {
  return (
    <details>
      <summary>Manage organization</summary>
      <AccountForm action="organization" label="Save organization">
        <input type="hidden" name="org" value={org.id} />
        <input type="hidden" name="operation" value="edit" />
        <Line name="target" label="Organization name" value={org.name} />
        <Bio value={org.bio} />
      </AccountForm>
      <AccountForm action="organization" label="Assign staff role">
        <input type="hidden" name="org" value={org.id} />
        <input type="hidden" name="operation" value="assign" />
        <Line name="target" label="Player URL handle" max={30} />
        <label>
          Organization role
          <select name="role">
            <option value="admin">Administrator</option>
            <option value="tournament_admin">Tournament administrator</option>
            <option value="referee">Referee</option>
          </select>
        </label>
      </AccountForm>
      <AccountForm action="organization" label="Revoke staff role">
        <input type="hidden" name="org" value={org.id} />
        <input type="hidden" name="operation" value="revoke" />
        <Line name="target" label="Player URL handle" max={30} />
      </AccountForm>
    </details>
  );
}
