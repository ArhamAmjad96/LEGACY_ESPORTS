import Link from "next/link";
import type { Access, SupabaseClient } from "../../lib/access";
import { mediaUrl } from "../../lib/media";
import { AccountForm } from "./form";
import {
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
  type Person,
} from "./parts";
import { UploadForm } from "./upload";

// Squad Leader / Manager and Player dashboards. Every action is checked again
// in the database against the signed-in account's squad and player scope.

type Workspace = {
  client: SupabaseClient;
  access: Access;
  saved: boolean;
  selected?: string;
};
type PrivateIds = { game_id: string; server_id: string; contact_note?: string };
type Profile = {
  id: string;
  handle: string;
  display_name: string;
  ign: string;
  role: string;
  bio?: string;
  player_private_ids?: PrivateIds | PrivateIds[] | null;
};
type SquadRow = {
  id: string;
  slug: string;
  name: string;
  tag: string;
  bio: string;
};
type Member = {
  squad_id: string;
  role: string;
  slot: string;
  player_profiles: Profile;
};
type SentInvite = {
  id: string;
  squad_id: string;
  slot: string;
  created_at: string;
  player_profiles: { handle: string; display_name: string } | null;
};
type Registration = {
  id: string;
  squad_id: string;
  status: string;
  created_at: string;
  tournaments: { name: string; slug: string } | null;
};
type OpenTournament = { id: string; name: string; slug: string };
type SquadName = { name: string; slug: string } | null;
type Match = {
  id: string;
  round: string;
  status: string;
  squad_a: string | null;
  squad_b: string | null;
  scheduled_at: string | null;
  score_a: number | null;
  score_b: number | null;
  result_published: boolean;
  tournaments: { name: string; slug: string } | null;
  a: SquadName;
  b: SquadName;
};
type ReceivedInvite = {
  id: string;
  slot: string;
  created_at: string;
  squads: { name: string; slug: string; tag: string } | null;
};
type SquadMedia = { id: string; logo_path: string };
type SquadAnalytics = {
  played?: number;
  wins?: number;
  draws?: number;
  losses?: number;
  win_rate?: number | null;
  tournaments_entered?: number;
  tournaments_approved?: number;
  starters?: number;
  substitutes?: number;
};
type Ticket = {
  id: string;
  subject: string;
  category: string;
  status: string;
  created_at: string;
  updated_at: string;
  support_messages: {
    id: string;
    author_name: string;
    staff: boolean;
    body: string;
    created_at: string;
  }[];
};
type Membership = {
  squad_id: string;
  role: string;
  slot: string;
  squads: { name: string; slug: string } | null;
};

const matchFields =
  "id,round,status,squad_a,squad_b,scheduled_at,score_a,score_b,result_published,tournaments(name,slug),a:squads!matches_squad_a_fkey(name,slug),b:squads!matches_squad_b_fkey(name,slug)";

function pkTime(iso: string | null) {
  if (!iso) return "Time to be announced";
  return (
    new Date(iso).toLocaleString("en-GB", {
      timeZone: "Asia/Karachi",
      dateStyle: "medium",
      timeStyle: "short",
    }) + " PKT"
  );
}

function privateIds(p: Profile) {
  return Array.isArray(p.player_private_ids)
    ? p.player_private_ids[0]
    : p.player_private_ids;
}

function matchLine(m: Match, squadId?: string) {
  if (m.status === "bye")
    return `${m.tournaments?.name ?? "Tournament"} · ${m.round} · Bye, advanced to the next round`;
  const result = m.result_published
    ? `${m.score_a ?? 0}–${m.score_b ?? 0}`
    : pkTime(m.scheduled_at);
  const versus =
    squadId === undefined
      ? `${m.a?.name ?? "TBD"} vs ${m.b?.name ?? "TBD"}`
      : `vs ${(m.squad_a === squadId ? m.b : m.a)?.name ?? "TBD"}`;
  return `${m.tournaments?.name ?? "Tournament"} · ${m.round} · ${versus} · ${result}`;
}

const statusLabel: Record<string, string> = {
  pending: "Pending review",
  approved: "Approved",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
};

function RosterForm({
  squad,
  operation,
  handle,
  label,
  children,
}: {
  squad: string;
  operation: string;
  handle: string;
  label: string;
  children?: React.ReactNode;
}) {
  return (
    <AccountForm action="roster" label={label}>
      <Hidden name="from" value="/squad" />
      <Hidden name="squad" value={squad} />
      <Hidden name="operation" value={operation} />
      <Hidden name="handle" value={handle} />
      {children}
    </AccountForm>
  );
}

function SquadAnalyticsTiles({ data }: { data: SquadAnalytics }) {
  const n = (v: number | undefined) => v ?? 0;
  return (
    <div className="grid3 staff-stats">
      <Stat
        label="Record (W-D-L)"
        value={`${n(data.wins)}-${n(data.draws)}-${n(data.losses)}`}
      />
      <Stat
        label="Win rate"
        value={data.win_rate == null ? "—" : `${data.win_rate}%`}
      />
      <Stat label="Matches played" value={n(data.played)} />
      <Stat label="Tournaments entered" value={n(data.tournaments_entered)} />
      <Stat label="Tournaments approved" value={n(data.tournaments_approved)} />
      <Stat
        label="Roster"
        value={`${n(data.starters)} starters · ${n(data.substitutes)} subs`}
      />
    </div>
  );
}

function SquadLogo({ team, path }: { team: SquadRow; path?: string }) {
  const logo = mediaUrl(path);
  return (
    <>
      {logo && (
        <div className="profile">
          <img
            className="s"
            src={logo}
            alt={team.name + " logo"}
            width={125}
            height={125}
            loading="lazy"
          />
        </div>
      )}
      <details>
        <summary>{logo ? "Change logo" : "Upload logo"}</summary>
        <p>A square PNG, JPEG or WebP image up to 2 MB works best.</p>
        <UploadForm
          kind="squad-logo"
          target={team.id}
          from="/squad"
          label="Upload logo"
        />
        {logo && (
          <Button
            action="set-media"
            label="Remove logo"
            from="/squad"
            fields={{ kind: "squad-logo", target: team.id, path: "" }}
          />
        )}
      </details>
    </>
  );
}

export async function SquadWorkspace({ client, access, saved }: Workspace) {
  const ids = access.squads.map((s) => s.id);
  const createForm = (
    <div className="account-tile">
      <h2>Create squad</h2>
      <p>
        Creating a squad makes you its Squad Leader. If you have a player
        profile and you are not on another squad, you join it as captain.
      </p>
      <AccountForm action="create-squad" label="Create squad">
        <Hidden name="from" value="/squad" />
        <div className="grid3">
          <Line name="name" label="Squad name" />
          <Line
            name="slug"
            label="Public URL handle"
            pattern="[a-z0-9][a-z0-9\\-]{2,29}"
            max={30}
            placeholder="nova-esports"
          />
          <Line
            name="tag"
            label="Tag (2–6 uppercase)"
            pattern="[A-Z0-9]{2,6}"
            max={6}
            placeholder="NOV"
          />
        </div>
        <Bio />
      </AccountForm>
    </div>
  );

  if (!ids.length)
    return (
      <>
        <Saved show={saved} text="Squad updated." />
        <p>You don&apos;t lead a squad yet.</p>
        {createForm}
      </>
    );

  const [
    squads,
    members,
    invites,
    registrations,
    open,
    matches,
    leaders,
    media,
    analytics,
  ] = await Promise.all([
      client
        .from("squads")
        .select("id,slug,name,tag,bio")
        .in("id", ids)
        .order("name")
        .returns<SquadRow[]>(),
      client
        .from("squad_memberships")
        .select(
          "squad_id,role,slot,player_profiles(id,handle,display_name,ign,role,player_private_ids(game_id,server_id))",
        )
        .in("squad_id", ids)
        .is("left_at", null)
        .returns<Member[]>(),
      client
        .from("squad_invites")
        .select("id,squad_id,slot,created_at,player_profiles(handle,display_name)")
        .in("squad_id", ids)
        .eq("status", "pending")
        .order("created_at", { ascending: false })
        .returns<SentInvite[]>(),
      client
        .from("tournament_registrations")
        .select("id,squad_id,status,created_at,tournaments(name,slug)")
        .in("squad_id", ids)
        .order("created_at", { ascending: false })
        .returns<Registration[]>(),
      client
        .from("tournaments")
        .select("id,name,slug")
        .eq("published", true)
        .eq("status", "Registration Open")
        .order("starts_on", { ascending: true })
        .returns<OpenTournament[]>(),
      client
        .from("matches")
        .select(matchFields)
        .or(
          `squad_a.in.(${ids.join(",")}),squad_b.in.(${ids.join(",")})`,
        )
        .order("scheduled_at", { ascending: true, nullsFirst: false })
        .limit(50)
        .returns<Match[]>(),
      Promise.all(
        ids.map((id) =>
          client.rpc("scope_people", { p_kind: "squad", p_id: id }),
        ),
      ),
      client
        .from("squads")
        .select("id,logo_path")
        .in("id", ids)
        .returns<SquadMedia[]>(),
      Promise.all(
        ids.map((id) => client.rpc("squad_analytics", { p_squad: id })),
      ),
    ]);
  if (
    squads.error ||
    members.error ||
    invites.error ||
    registrations.error ||
    open.error ||
    matches.error ||
    leaders.some((l) => l.error)
  )
    return <DataError />;

  const activeRegistrations = registrations.data.filter(
    (r) => r.status === "pending" || r.status === "approved",
  ).length;

  return (
    <>
      <Saved show={saved} text="Squad updated." />
      <div className="grid3 staff-stats">
        <Stat label="Squads you lead" value={squads.data.length} />
        <Stat label="Pending invites sent" value={invites.data.length} />
        <Stat label="Active registrations" value={activeRegistrations} />
      </div>
      {createForm}

      {squads.data.map((team) => {
        const roster = members.data.filter((m) => m.squad_id === team.id);
        const pending = invites.data.filter((i) => i.squad_id === team.id);
        const entries = registrations.data.filter(
          (r) => r.squad_id === team.id,
        );
        const schedule = matches.data.filter(
          (m) => m.squad_a === team.id || m.squad_b === team.id,
        );
        const people = (leaders[ids.indexOf(team.id)]?.data ?? []) as Person[];
        const stats = analytics[ids.indexOf(team.id)];
        return (
          <article key={team.id} className="account-tile">
            <h2>
              <Link href={"/squads/" + team.slug}>
                {team.name} [{team.tag}]
              </Link>
            </h2>
            {team.bio && <p>{team.bio}</p>}
            {media.error ? (
              <DataError />
            ) : (
              <SquadLogo
                team={team}
                path={media.data.find((m) => m.id === team.id)?.logo_path}
              />
            )}

            <h3>Analytics</h3>
            {stats && !stats.error && stats.data ? (
              <SquadAnalyticsTiles data={stats.data as SquadAnalytics} />
            ) : (
              <DataError />
            )}

            <div className="grid2 account-tools">
              <details>
                <summary>Edit squad</summary>
                <AccountForm action="update-squad" label="Save squad">
                  <Hidden name="from" value="/squad" />
                  <Hidden name="squad" value={team.id} />
                  <Line name="name" label="Squad name" value={team.name} />
                  <Line
                    name="tag"
                    label="Squad tag"
                    value={team.tag}
                    pattern="[A-Z0-9]{2,6}"
                    max={6}
                  />
                  <Bio value={team.bio} />
                </AccountForm>
              </details>
              <details>
                <summary>Invite a player</summary>
                <p>
                  Only players with an account and a player profile can be
                  invited. They join once they accept.
                </p>
                <AccountForm action="invite" label="Send invite">
                  <Hidden name="from" value="/squad" />
                  <Hidden name="squad" value={team.id} />
                  <Line
                    name="handle"
                    label="Player URL handle"
                    pattern="[a-z0-9][a-z0-9\\-]{2,29}"
                    max={30}
                    placeholder="zain"
                  />
                  <label>
                    Roster slot
                    <select name="slot" defaultValue="starter">
                      <option value="starter">Starter</option>
                      <option value="substitute">Substitute</option>
                    </select>
                  </label>
                </AccountForm>
              </details>
            </div>

            <h3>Active roster ({roster.length})</h3>
            {!roster.length ? (
              <p>No active players yet.</p>
            ) : (
              <div className="roster">
                {roster.map((m) => {
                  const p = m.player_profiles;
                  const priv = privateIds(p);
                  return (
                    <details key={p.id}>
                      <summary>
                        {p.display_name} · {p.role} · {m.slot} · {m.role}
                      </summary>
                      <p>
                        IGN {p.ign} · Game ID {priv?.game_id || "—"}
                        {priv?.server_id ? ` (${priv.server_id})` : ""}
                      </p>
                      <div className="account-tools">
                        <RosterForm
                          squad={team.id}
                          operation="role"
                          handle={p.handle}
                          label="Update role"
                        >
                          <select name="value" defaultValue={m.role}>
                            <option value="player">Player</option>
                            <option value="captain">Captain</option>
                            <option value="manager">Manager</option>
                          </select>
                        </RosterForm>
                        <RosterForm
                          squad={team.id}
                          operation="slot"
                          handle={p.handle}
                          label="Update slot"
                        >
                          <select name="value" defaultValue={m.slot}>
                            <option value="starter">Starter</option>
                            <option value="substitute">Substitute</option>
                          </select>
                        </RosterForm>
                        <RosterForm
                          squad={team.id}
                          operation="remove"
                          handle={p.handle}
                          label="Remove"
                        />
                      </div>
                    </details>
                  );
                })}
              </div>
            )}

            <h3>Pending invites ({pending.length})</h3>
            {!pending.length ? (
              <p>No pending invites.</p>
            ) : (
              <div className="staff-list">
                {pending.map((i) => (
                  <article key={i.id} className="account-tile staff-row">
                    <div>
                      <h3>{i.player_profiles?.display_name ?? "Player"}</h3>
                      <p>
                        @{i.player_profiles?.handle ?? "unknown"} · {i.slot}{" "}
                        · sent {pkTime(i.created_at)}
                      </p>
                    </div>
                    <div className="actions">
                      <Button
                        action="cancel-invite"
                        label="Cancel"
                        from="/squad"
                        fields={{ invite: i.id }}
                      />
                    </div>
                  </article>
                ))}
              </div>
            )}

            <h3>Squad Leaders and Managers</h3>
            <PeopleList
              people={people}
              empty="No leaders listed."
              remove={(p) =>
                p.email ? (
                  <Button
                    action="squad-leader"
                    label="Remove"
                    from="/squad"
                    fields={{
                      squad: team.id,
                      email: p.email,
                      operation: "remove",
                    }}
                  />
                ) : null
              }
            />
            <div className="grid2 account-tools">
              <details>
                <summary>Add a Squad Leader or Manager</summary>
                <AccountForm action="squad-leader" label="Add manager">
                  <Hidden name="from" value="/squad" />
                  <Hidden name="squad" value={team.id} />
                  <Hidden name="operation" value="add" />
                  <EmailLine />
                </AccountForm>
              </details>
              <details>
                <summary>Transfer leadership</summary>
                <p>
                  The new leader takes over this squad and you stop being one
                  of its leaders.
                </p>
                <AccountForm action="squad-leader" label="Transfer leadership">
                  <Hidden name="from" value="/squad" />
                  <Hidden name="squad" value={team.id} />
                  <Hidden name="operation" value="transfer" />
                  <EmailLine label="New leader's account email" />
                </AccountForm>
              </details>
            </div>

            <h3>Tournament registrations</h3>
            {!entries.length ? (
              <p>This squad has not registered for a tournament yet.</p>
            ) : (
              <div className="staff-list">
                {entries.map((r) => (
                  <article key={r.id} className="account-tile staff-row">
                    <div>
                      <h3>
                        {r.tournaments ? (
                          <Link href={"/tournaments/" + r.tournaments.slug}>
                            {r.tournaments.name}
                          </Link>
                        ) : (
                          "Tournament"
                        )}
                      </h3>
                      <p>
                        <Badge muted={r.status !== "approved"}>
                          {statusLabel[r.status] ?? r.status}
                        </Badge>{" "}
                        · {pkTime(r.created_at)}
                      </p>
                    </div>
                    {(r.status === "pending" || r.status === "approved") && (
                      <div className="actions">
                        <Button
                          action="withdraw"
                          label="Withdraw"
                          from="/squad"
                          fields={{ registration: r.id }}
                        />
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
            {!open.data.length ? (
              <p>No tournaments are open for registration right now.</p>
            ) : (
              <AccountForm action="register" label="Register squad">
                <Hidden name="from" value="/squad" />
                <Hidden name="squad" value={team.id} />
                <label>
                  Tournament open for registration
                  <select name="tournament" defaultValue={open.data[0].id}>
                    {open.data.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </label>
                <p>A squad needs at least 5 active players to register.</p>
              </AccountForm>
            )}

            <h3>Schedule</h3>
            {!schedule.length ? (
              <p>No matches scheduled yet.</p>
            ) : (
              <ul className="audit-list">
                {schedule.map((m) => (
                  <li key={m.id}>{matchLine(m, team.id)}</li>
                ))}
              </ul>
            )}
          </article>
        );
      })}
    </>
  );
}

function ProfileForm({ profile }: { profile: Profile | null }) {
  const priv = profile ? privateIds(profile) : null;
  return (
    <div className="account-tile">
      <h2>{profile ? "Your player profile" : "Create your player profile"}</h2>
      <p>
        Your game ID, server ID and contact note stay private. Only you, your
        squad leaders, and the tournament staff and referees of tournaments
        your squad enters can see them.
      </p>
      {profile && (
        <p>
          <Link href={"/players/" + profile.handle}>
            View your public profile →
          </Link>
        </p>
      )}
      <AccountForm action="save-profile" label="Save profile">
        <Hidden name="from" value="/player" />
        <div className="grid2">
          <Line
            name="handle"
            label="Public URL handle"
            pattern="[a-z0-9][a-z0-9\\-]{2,29}"
            max={30}
            value={profile?.handle}
            placeholder="zain"
          />
          <Line
            name="name"
            label="Display name"
            value={profile?.display_name}
            placeholder="Zain"
          />
        </div>
        <div className="grid2">
          <Line
            name="ign"
            label="In-game name (IGN)"
            max={40}
            value={profile?.ign}
          />
          <Line
            name="role"
            label="Position"
            max={40}
            value={profile?.role}
            placeholder="Jungle / Roam / Mid lane"
          />
        </div>
        <div className="grid3">
          <Line
            name="game_id"
            label="Private Game ID"
            max={40}
            value={priv?.game_id}
          />
          <Line
            name="server_id"
            label="Private Server ID (optional)"
            max={20}
            required={false}
            value={priv?.server_id}
          />
          <Line
            name="contact"
            label="Private contact note (optional)"
            max={120}
            required={false}
            value={priv?.contact_note}
            placeholder="Discord or WhatsApp"
          />
        </div>
        <Bio value={profile?.bio} />
      </AccountForm>
    </div>
  );
}

const ticketStatus: Record<string, string> = {
  open: "Open",
  answered: "Answered",
  closed: "Closed",
};
const ticketCategories: [string, string][] = [
  ["account", "Account"],
  ["tournament", "Tournament"],
  ["squad", "Squad"],
  ["report", "Report a player or problem"],
  ["other", "Other"],
];

function supportTickets(client: SupabaseClient, userId: string) {
  return client
    .from("support_tickets")
    .select(
      "id,subject,category,status,created_at,updated_at,support_messages(id,author_name,staff,body,created_at)",
    )
    .eq("created_by", userId)
    .order("updated_at", { ascending: false })
    .limit(20)
    .returns<Ticket[]>();
}

function Support({
  tickets,
  failed,
}: {
  tickets: Ticket[];
  failed: boolean;
}) {
  return (
    <>
      <h2>Support</h2>
      <p>
        Ask the Legacy Esports team for help with your account, a squad or a
        tournament. You can have up to 5 open requests at a time.
      </p>
      <details>
        <summary>Open a support request</summary>
        <AccountForm action="ticket-open" label="Send request">
          <Hidden name="from" value="/player" />
          <div className="grid2">
            <Line name="subject" label="Subject" max={120} />
            <label>
              Topic
              <select name="category" defaultValue="account">
                {ticketCategories.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label>
            Message
            <textarea name="body" minLength={5} maxLength={2000} required />
          </label>
        </AccountForm>
      </details>
      {failed ? (
        <DataError />
      ) : !tickets.length ? (
        <p>You have no support requests.</p>
      ) : (
        <div className="staff-list">
          {tickets.map((t) => {
            const messages = [...(t.support_messages ?? [])].sort((a, b) =>
              a.created_at.localeCompare(b.created_at),
            );
            return (
              <details key={t.id} className="account-tile">
                <summary>
                  {t.subject} ·{" "}
                  <Badge muted={t.status === "closed"}>
                    {ticketStatus[t.status] ?? t.status}
                  </Badge>{" "}
                  · updated {pkTime(t.updated_at)}
                </summary>
                {!messages.length ? (
                  <p>No messages yet.</p>
                ) : (
                  <ul className="audit-list">
                    {messages.map((m) => (
                      <li key={m.id}>
                        <strong>{m.author_name}</strong>{" "}
                        {m.staff && <Badge>Legacy Esports support</Badge>} ·{" "}
                        {pkTime(m.created_at)}
                        {m.body.split("\n").map((line, i) => (
                          <p key={i}>{line}</p>
                        ))}
                      </li>
                    ))}
                  </ul>
                )}
                {t.status !== "closed" && (
                  <div className="grid2 account-tools">
                    <AccountForm action="ticket-reply" label="Send reply">
                      <Hidden name="from" value="/player" />
                      <Hidden name="ticket" value={t.id} />
                      <label>
                        Reply
                        <textarea name="body" maxLength={2000} required />
                      </label>
                    </AccountForm>
                    <Button
                      action="ticket-status"
                      label="Close request"
                      from="/player"
                      fields={{ ticket: t.id, status: "closed" }}
                    />
                  </div>
                )}
              </details>
            );
          })}
        </div>
      )}
    </>
  );
}

export async function PlayerWorkspace({ client, access, saved }: Workspace) {
  if (!access.player) {
    const tickets = await supportTickets(client, access.user_id);
    return (
      <>
        <Saved show={saved} text="Saved." />
        <p>
          You need a player profile to receive squad invites, join a squad and
          play in tournaments.
        </p>
        <ProfileForm profile={null} />
        <Support tickets={tickets.data ?? []} failed={!!tickets.error} />
      </>
    );
  }

  const playerId = access.player.id;
  const [profile, invites, membership, tickets] = await Promise.all([
    client
      .from("player_profiles")
      .select(
        "id,handle,display_name,ign,role,bio,player_private_ids(game_id,server_id,contact_note)",
      )
      .eq("id", playerId)
      .maybeSingle<Profile>(),
    client
      .from("squad_invites")
      .select("id,slot,created_at,squads(name,slug,tag)")
      .eq("player_id", playerId)
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .returns<ReceivedInvite[]>(),
    client
      .from("squad_memberships")
      .select("squad_id,role,slot,squads(name,slug)")
      .eq("player_id", playerId)
      .is("left_at", null)
      .maybeSingle<Membership>(),
    supportTickets(client, access.user_id),
  ]);
  if (profile.error || invites.error || membership.error) return <DataError />;

  const squad = membership.data;
  const matches = squad
    ? await client
        .from("matches")
        .select(matchFields)
        .or(`squad_a.eq.${squad.squad_id},squad_b.eq.${squad.squad_id}`)
        .order("scheduled_at", { ascending: false, nullsFirst: false })
        .limit(20)
        .returns<Match[]>()
    : null;
  if (matches?.error) return <DataError />;

  return (
    <>
      <Saved show={saved} text="Saved." />
      <ProfileForm profile={profile.data} />

      <h2>Squad invites</h2>
      {!invites.data.length ? (
        <p>No pending invites. Squad leaders can invite you by your handle.</p>
      ) : (
        <div className="staff-list">
          {invites.data.map((i) => (
            <article key={i.id} className="account-tile staff-row">
              <div>
                <h3>
                  {i.squads ? (
                    <Link href={"/squads/" + i.squads.slug}>
                      {i.squads.name} [{i.squads.tag}]
                    </Link>
                  ) : (
                    "Squad"
                  )}
                </h3>
                <p>
                  {i.slot} · sent {pkTime(i.created_at)}
                </p>
              </div>
              <div className="actions">
                <Button
                  action="respond-invite"
                  label="Accept"
                  from="/player"
                  fields={{ invite: i.id, accept: "true" }}
                />
                <Button
                  action="respond-invite"
                  label="Decline"
                  from="/player"
                  fields={{ invite: i.id, accept: "false" }}
                />
              </div>
            </article>
          ))}
        </div>
      )}

      <h2>Current squad</h2>
      {!squad ? (
        <p>You are not on a squad yet. Accept an invite to join one.</p>
      ) : (
        <article className="account-tile staff-row">
          <div>
            <h3>
              {squad.squads ? (
                <Link href={"/squads/" + squad.squads.slug}>
                  {squad.squads.name}
                </Link>
              ) : (
                "Squad"
              )}
            </h3>
            <p>
              <Badge>{squad.role}</Badge> · {squad.slot}
            </p>
          </div>
          <div className="actions">
            <Button
              action="leave-squad"
              label="Leave squad"
              from="/player"
              fields={{}}
            />
          </div>
        </article>
      )}

      <h2>Match history</h2>
      {!matches?.data.length ? (
        <p>No matches yet.</p>
      ) : (
        <ul className="audit-list">
          {matches.data.map((m) => (
            <li key={m.id}>{matchLine(m, squad?.squad_id)}</li>
          ))}
        </ul>
      )}

      <Support tickets={tickets.data ?? []} failed={!!tickets.error} />

      <div className="account-tile">
        <h2>Achievements and rankings</h2>
        <p>
          <Link href="/achievements">Achievements →</Link> ·{" "}
          <Link href="/rankings">Rankings →</Link>
        </p>
      </div>
    </>
  );
}
