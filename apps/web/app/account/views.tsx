import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  dashboards,
  dashboardsFor,
  getRequestAccess,
  primaryDashboard,
  type Access,
  type DashboardKey,
  type SupabaseClient,
} from "../../lib/access";
import { mediaUrl } from "../../lib/media";
import { supabase } from "../../lib/supabase";
import { SignUpPathPicker, type SignUpPathKey } from "./auth-picker";
import { AccountForm } from "./form";
import { OrgAdminWorkspace } from "./organization";
import { DataError, Panel, WorkspaceSkeleton } from "./parts";
import { StaffWorkspace, SuperAdminWorkspace } from "./platform";
import { PlayerWorkspace, SquadWorkspace } from "./squad";
import { RefereeWorkspace, TournamentAdminWorkspace } from "./tournament";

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
  logo_path?: string;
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
  logo_path?: string;
  banner_path?: string;
};
type PublicAnnouncement = {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  published_at: string | null;
  created_at: string;
};

type WorkspaceProps = {
  client: SupabaseClient;
  access: Access;
  saved: boolean;
  selected?: string;
};
const workspaces: Record<
  DashboardKey,
  (props: WorkspaceProps) => Promise<React.ReactNode>
> = {
  "super-admin": SuperAdminWorkspace,
  admin: StaffWorkspace,
  "org-admin": OrgAdminWorkspace,
  "tournament-admin": TournamentAdminWorkspace,
  referee: RefereeWorkspace,
  squad: SquadWorkspace,
  player: PlayerWorkspace,
};

export const accountSections = new Set<string>([
  "login",
  "register",
  "recovery",
  "reset-password",
  "dashboard",
  ...Object.keys(dashboards),
]);

function AuthBrand() {
  return (
    <div className="auth-brand">
      <img src="/logo-mark.webp" alt="" width={452} height={512} aria-hidden />
      <span>Legacy Esports</span>
    </div>
  );
}

function AuthLayout({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <Panel title={title}>
      <div className="grid2 feature">
        <img
          className="b"
          src="/b9.webp"
          alt="Esports competitors on a tournament stage"
        />
        {children}
      </div>
    </Panel>
  );
}

function NotConnected({ what }: { what: string }) {
  return (
    <p role="status" className="account-notice">
      Connect Supabase in apps/web/.env.local to activate {what}.
    </p>
  );
}

function NoAccess({ access, current }: { access: Access; current: DashboardKey }) {
  const home = primaryDashboard(access);
  return (
    <div className="account-tile">
      <p role="alert">
        Your account does not hold the {dashboards[current].label} role, so
        this dashboard is not available to you.
      </p>
      <Link className="btn" href={"/" + home}>
        Open the {dashboards[home].label} dashboard
      </Link>
    </div>
  );
}

export async function AccountView({
  path,
  message,
  saved,
  selected,
  roleParam,
  nextParam,
}: {
  path: string[];
  message?: string;
  saved: boolean;
  selected?: string;
  roleParam?: string;
  nextParam?: string;
}) {
  const [section] = path;
  if (!accountSections.has(section) || path.length > 1) notFound();
  const { client, userId, access, onboardingPath } = await getRequestAccess();

  if (section === "login") {
    return (
      <AuthLayout title="Sign in">
        <AccountForm action="login" label="Sign in">
          <AuthBrand />
          <p className="portal-note">
            Sign in with your email and password. Your account opens the right
            dashboard automatically.
          </p>
          {!client && <NotConnected what="sign-in" />}
          {message === "denied" && (
            <p role="alert">
              Access denied. This account is suspended or not set up.
            </p>
          )}
          {message === "link" && (
            <p role="alert">
              This link is invalid or has expired. Request a new one.
            </p>
          )}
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
          <div className="auth-switch">
            <span>Don&apos;t have an account?</span>{" "}
            <Link href="/register">Sign up</Link>
          </div>
          <div className="auth-links">
            <Link href="/recovery">Forgot password?</Link>
            <Link href="/">Return to site →</Link>
          </div>
        </AccountForm>
      </AuthLayout>
    );
  }

  if (section === "register") {
    const initialPath: SignUpPathKey =
      roleParam === "organization" || nextParam === "/org-admin"
        ? "organization"
        : roleParam === "referee"
          ? "referee"
          : "player";
    return (
      <AuthLayout title="Create your account">
        <AccountForm action="sign-up" label="Create account">
          <AuthBrand />
          <SignUpPathPicker initialPath={initialPath} />
          <p className="portal-note">
            Super Admin and Platform Staff (Admin) accounts are assigned by the
            Super Admin — sign in directly on the{" "}
            <Link href="/login">Sign in page</Link>.
          </p>
          {!client && <NotConnected what="sign-up" />}
          <label>
            Display name
            <input
              autoComplete="nickname"
              name="name"
              minLength={2}
              maxLength={50}
              required
            />
          </label>
          <label>
            Email
            <input autoComplete="email" name="email" type="email" required />
          </label>
          <label>
            Password
            <input
              autoComplete="new-password"
              name="password"
              type="password"
              minLength={8}
              maxLength={72}
              required
            />
          </label>
          <div className="auth-links">
            <Link href="/login">Already have an account? Sign in</Link>
            <Link href="/">Return to site →</Link>
          </div>
        </AccountForm>
      </AuthLayout>
    );
  }

  if (section === "recovery") {
    return (
      <AuthLayout title="Recover your password">
        <AccountForm action="recovery" label="Send recovery link">
          <AuthBrand />
          <p className="portal-note">
            Enter your account email to receive a password recovery link.
          </p>
          {!client && <NotConnected what="password recovery" />}
          <label>
            Email
            <input autoComplete="email" name="email" type="email" required />
          </label>
          <Link href="/login">Back to sign in</Link>
        </AccountForm>
      </AuthLayout>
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
              Dashboards open once you sign in with a Legacy Esports account.
            </p>
            <div className="actions">
              <Link className="btn" href="/login">
                Sign in
              </Link>
              <Link href="/">Return to Legacy Esports →</Link>
            </div>
          </div>
        </div>
      </Panel>
    );
  }

  if (!userId) redirect(section === "reset-password" ? "/recovery" : "/login");
  if (!access) {
    await client.auth.signOut({ scope: "local" });
    redirect("/login?message=denied");
  }

  if (section === "reset-password") {
    return (
      <Panel
        title="Change password"
        path="/reset-password"
        access={access}
        onboardingPath={onboardingPath}
      >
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

  if (section === "dashboard") redirect("/" + primaryDashboard(access));

  const key = section as DashboardKey;
  const Workspace = workspaces[key];
  return (
    <Panel
      title={dashboards[key].title}
      path={"/" + key}
      access={access}
      onboardingPath={onboardingPath}
    >
      {dashboardsFor(access).includes(key) ? (
        <Suspense fallback={<WorkspaceSkeleton />}>
          <Workspace
            client={client}
            access={access}
            saved={saved}
            selected={selected}
          />
        </Suspense>
      ) : (
        <NoAccess access={access} current={key} />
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
                {"logo_path" in item && mediaUrl(item.logo_path) && (
                  <img
                    className="s"
                    src={mediaUrl(item.logo_path) ?? undefined}
                    alt={item.name + " logo"}
                    width={125}
                    height={125}
                    loading="lazy"
                  />
                )}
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
  const logo = "logo_path" in data ? mediaUrl(data.logo_path) : null;
  const banner = "banner_path" in data ? mediaUrl(data.banner_path) : null;
  const name = "display_name" in data ? data.display_name : data.name;
  const summary = (
    <>
      <p>
        {"ign" in data
          ? data.ign + " · " + data.role
          : "tag" in data
            ? data.tag
            : "Official organizer"}
      </p>
      {data.bio && <p>{data.bio}</p>}
    </>
  );
  return (
    <Panel title={name}>
      {banner && <img className="b" src={banner} alt={name + " banner"} />}
      {logo ? (
        <div className="profile">
          <img
            className="s"
            src={logo}
            alt={name + " logo"}
            width={250}
            height={250}
          />
          <div>{summary}</div>
        </div>
      ) : (
        summary
      )}
      {"tag" in data && <PublicRoster client={client} id={data.id} />}
      {"handle" in data && <CurrentSquad client={client} id={data.id} />}
      {kind === "organizations" && (
        <OrgAnnouncements client={client} id={data.id} />
      )}
    </Panel>
  );
}

function pkDate(iso: string) {
  return (
    new Date(iso).toLocaleString("en-GB", {
      timeZone: "Asia/Karachi",
      dateStyle: "medium",
      timeStyle: "short",
    }) + " PKT"
  );
}

async function OrgAnnouncements({
  client,
  id,
}: {
  client: SupabaseClient;
  id: string;
}) {
  const { data, error } = await client
    .from("announcements")
    .select("id,title,body,pinned,published_at,created_at")
    .eq("scope", "organization")
    .eq("organization_id", id)
    .eq("published", true)
    .order("pinned", { ascending: false })
    .order("published_at", { ascending: false })
    .limit(20)
    .returns<PublicAnnouncement[]>();
  if (error) return <DataError />;
  if (!data.length) return null;
  return (
    <>
      <h3>Announcements</h3>
      {data.map((a) => (
        <article key={a.id} className="account-tile">
          <h3>{a.title}</h3>
          <p>
            {a.pinned && <span className="role-badge">Pinned</span>}{" "}
            {pkDate(a.published_at ?? a.created_at)}
          </p>
          {a.body
            .split("\n")
            .filter((line) => line.trim())
            .map((line, i) => (
              <p key={i}>{line}</p>
            ))}
        </article>
      ))}
    </>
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
    .select("role,slot,player_profiles(id,handle,display_name,ign,role,bio)")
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
