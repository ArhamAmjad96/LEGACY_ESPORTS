import Link from "next/link";
import type { Access, SupabaseClient } from "../../lib/access";
import { mediaUrl } from "../../lib/media";
import {
  BracketView,
  stageMatchColumns,
  type StageMatch,
} from "../live/tournaments";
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
  TournamentForm,
  type Person,
} from "./parts";
import { NameAndSlug } from "./slug-input";
import { UploadForm } from "./upload";

const from = "/org-admin";

type OrgRow = {
  id: string;
  slug: string;
  name: string;
  bio: string;
  unlimited_hosting: boolean;
  logo_path: string;
  banner_path: string;
};
type OrgTournament = {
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
  organization_id: string;
};
type OrgRegistration = {
  id: string;
  tournament_id: string;
  status: string;
  created_at: string;
  squad_id: string;
  squads: { id: string; name: string; slug: string; tag: string } | null;
};
type OrgMatch = StageMatch & {
  tournament_id: string;
};
type RosterMember = {
  squad_id: string;
  role: string;
  slot: string;
  player_profiles: {
    display_name: string;
    ign: string;
    role: string;
  } | null;
};
type HostingRequest = {
  id: string;
  organization_id: string;
  event_name: string;
  status: string;
  created_at: string;
};
type Entitlement = { id: string; organization_id: string };
type Announcement = {
  id: string;
  organization_id: string;
  title: string;
  body: string;
  pinned: boolean;
  published: boolean;
  published_at: string | null;
  created_at: string;
  updated_at: string;
};
type Counts = Record<string, number>;
type OrgAnalytics = {
  tournaments?: { by_status?: Counts };
  registrations?: Counts;
  matches?: Counts;
  squads_participated?: number;
  hosting?: Counts;
  announcements?: Counts;
};
const statuses = ["Registration Open", "Upcoming", "Ongoing", "Completed"];
const bestOfChoices = [1, 3, 5, 7];

const pkt = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    timeZone: "Asia/Karachi",
    dateStyle: "medium",
    timeStyle: "short",
  }) + " PKT";

const day = (date: string | null) =>
  date
    ? new Date(date + "T00:00:00Z").toLocaleDateString("en-GB", {
        timeZone: "UTC",
        dateStyle: "medium",
      })
    : "Date TBA";

function formatPlayer(member: RosterMember): string | null {
  const p = member.player_profiles;
  if (!p) return null;
  const details = [
    p.ign ? `IGN: ${p.ign}` : "",
    p.role || member.role,
    member.slot === "substitute" ? "Sub" : "",
  ].filter(Boolean);
  return details.length
    ? `${p.display_name} (${details.join(" · ")})`
    : p.display_name;
}

function TournamentCard({
  orgId,
  tournament: t,
  registrations,
  registrationsError,
  matches,
  matchesError,
  rostersBySquad,
  squadName,
}: {
  orgId: string;
  tournament: OrgTournament;
  registrations: OrgRegistration[];
  registrationsError: boolean;
  matches: OrgMatch[];
  matchesError: boolean;
  rostersBySquad: Map<string, RosterMember[]>;
  squadName: (id: string | null) => string;
}) {
  const approvedCount = registrations.filter(
    (r) => r.status === "approved",
  ).length;
  const bracketMatches = matches.filter((m) => m.stage === "bracket");

  return (
    <article className="account-tile">
      <div className="staff-row">
        <div>
          <h3>{t.name}</h3>
          <p>
            <Badge muted={!t.published}>
              {t.published ? "Published" : "Private draft"}
            </Badge>{" "}
            · {t.status} · {day(t.starts_on)}
            {t.prize_pool ? ` · ${t.prize_pool}` : ""} · {approvedCount}/
            {t.max_squads} squads approved
          </p>
        </div>
        <div className="actions flex-wrap">
          {!t.published ? (
            <Button
              action="save-tournament"
              label="Publish to Tournaments"
              from={from}
              fields={{
                id: t.id,
                slug: t.slug,
                name: t.name,
                org: orgId,
                game: t.game,
                status: t.status,
                prize: t.prize_pool ?? "",
                max_squads: String(t.max_squads),
                starts_on: t.starts_on ?? "",
                description: t.description ?? "",
                published: "true",
              }}
            />
          ) : (
            <>
              <Link className="btn outline" href={`/tournaments/${t.slug}`}>
                View in Tournaments →
              </Link>
              <Link
                className="btn outline"
                href={`/tournaments/${t.slug}/bracket`}
              >
                View public Bracket →
              </Link>
            </>
          )}
          <Link className="btn outline" href={`/tournament-admin?t=${t.id}`}>
            Full Match &amp; Referee Console →
          </Link>
        </div>
      </div>

      <h3>Registered Squads &amp; Players ({registrations.length})</h3>
      {registrationsError ? (
        <DataError />
      ) : !registrations.length ? (
        <p>
          No squads have registered yet. Once published with status Registration
          Open, squads that register will appear here with their player rosters.
        </p>
      ) : (
        <div className="staff-list">
          {registrations.map((r) => {
            const members = [...(rostersBySquad.get(r.squad_id) ?? [])].sort(
              (a, b) =>
                (a.slot === "substitute" ? 1 : 0) -
                (b.slot === "substitute" ? 1 : 0),
            );
            const players = members
              .map(formatPlayer)
              .filter((label): label is string => !!label);
            return (
              <article key={r.id} className="account-tile staff-row">
                <div>
                  <h3>
                    {r.squads ? (
                      <Link href={"/squads/" + r.squads.slug}>
                        {r.squads.name} [{r.squads.tag}]
                      </Link>
                    ) : (
                      "Unknown squad"
                    )}
                  </h3>
                  <p>
                    <Badge muted={r.status !== "approved"}>{r.status}</Badge> ·{" "}
                    {pkt(r.created_at)}
                  </p>
                  <p>
                    {players.length
                      ? `Players: ${players.join(", ")}`
                      : "Players: No active roster players listed yet."}
                  </p>
                </div>
                {(r.status === "pending" || r.status === "approved") && (
                  <div className="actions">
                    {r.status === "pending" && (
                      <Button
                        action="review-registration"
                        label="Approve"
                        from={from}
                        fields={{ registration: r.id, decision: "approve" }}
                      />
                    )}
                    <Button
                      action="review-registration"
                      label="Reject"
                      from={from}
                      fields={{ registration: r.id, decision: "reject" }}
                    />
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      <h3>Bracket</h3>
      {matchesError ? (
        <DataError />
      ) : bracketMatches.length === 0 ? (
        <>
          {approvedCount < 2 && (
            <p className="account-notice">
              Approve at least 2 registered squads above, then generate your
              single-elimination bracket here.
            </p>
          )}
          <AccountForm action="generate-bracket" label="Generate bracket">
            <Hidden name="from" value={from} />
            <Hidden name="tournament" value={t.id} />
            <Hidden name="source" value="registration" />
            <label>
              Series length
              <select name="best_of" defaultValue="3">
                {bestOfChoices.map((n) => (
                  <option key={n} value={n}>
                    Best of {n}
                  </option>
                ))}
              </select>
            </label>
          </AccountForm>
        </>
      ) : (
        <>
          {!t.published && (
            <p className="account-notice">
              This tournament is still a private draft. Click{" "}
              <strong>Publish to Tournaments</strong> above so everyone can view
              the bracket in the Tournaments section.
            </p>
          )}
          <BracketView matches={matches} name={squadName} />
          <div className="staff-row">
            <p>
              Single elimination. Winners advance automatically once results are
              published. You can remove the bracket before any match result is
              submitted.
            </p>
            <div className="actions">
              <Button
                action="reset-stage"
                label="Remove bracket"
                from={from}
                fields={{ tournament: t.id, stage: "bracket" }}
              />
            </div>
          </div>
        </>
      )}
    </article>
  );
}

function OrganizationOnboarding() {
  return (
    <div className="account-tile org-onboarding">
      <p className="org-step">
        <Badge>Step 1 of 2 · Organization setup</Badge>
      </p>
      <h2>Set up your organization</h2>
      <p>
        Enter your organization name and details to get started. You can edit
        these anytime and create your first tournament right after.
      </p>
      <AccountForm
        action="create-organization"
        label="Save organization & continue"
      >
        <Hidden name="from" value={from} />
        <NameAndSlug
          nameLabel="Organization name"
          nameMax={50}
          namePlaceholder="Legacy Arena"
          slugLabel="Public URL handle"
          slugPattern="[a-z0-9][a-z0-9\-]{2,29}"
          slugMax={30}
          slugPlaceholder="legacy-arena"
        />
        <Bio
          label="Organization details"
          placeholder="Tell players about your organization, community, and MLBB events."
        />
      </AccountForm>
    </div>
  );
}

function CreateAnotherOrganization() {
  return (
    <details>
      <summary>Create another organization</summary>
      <p>
        Creating an organization makes you its Organization Admin. You can add
        more admins once it exists.
      </p>
      <AccountForm action="create-organization" label="Create organization">
        <Hidden name="from" value={from} />
        <NameAndSlug
          nameLabel="Organization name"
          nameMax={50}
          namePlaceholder="Legacy Arena"
          slugLabel="Public URL handle"
          slugPattern="[a-z0-9][a-z0-9\-]{2,29}"
          slugMax={30}
          slugPlaceholder="legacy-arena"
        />
        <Bio
          label="Organization details"
          placeholder="Tell players about your organization, community, and MLBB events."
        />
      </AccountForm>
    </details>
  );
}

function AnnouncementForm({
  org,
  announcement,
}: {
  org: string;
  announcement?: Announcement;
}) {
  return (
    <AccountForm
      action="announcement"
      label={announcement ? "Save changes" : "Save announcement"}
    >
      <Hidden name="from" value={from} />
      <Hidden name="scope" value="organization" />
      <Hidden name="target" value={org} />
      {announcement && <Hidden name="id" value={announcement.id} />}
      <Line
        name="title"
        label="Title"
        max={120}
        value={announcement?.title}
      />
      <label>
        Announcement
        <textarea
          name="body"
          maxLength={4000}
          required
          defaultValue={announcement?.body}
        />
      </label>
      <div className="grid2">
        <label>
          Visibility
          <select
            name="published"
            defaultValue={announcement?.published ? "true" : "false"}
          >
            <option value="false">Draft (only admins see it)</option>
            <option value="true">Published on your public page</option>
          </select>
        </label>
        <label>
          Pin to the top
          <select
            name="pinned"
            defaultValue={announcement?.pinned ? "true" : "false"}
          >
            <option value="false">No</option>
            <option value="true">Yes</option>
          </select>
        </label>
      </div>
    </AccountForm>
  );
}

function OrgAnalyticsTiles({ data }: { data: OrgAnalytics }) {
  const n = (v: number | undefined) => v ?? 0;
  const byStatus = data.tournaments?.by_status ?? {};
  const reg = data.registrations ?? {};
  const matches = data.matches ?? {};
  const hosting = data.hosting ?? {};
  const posts = data.announcements ?? {};
  return (
    <div className="grid3 staff-stats">
      {statuses.map((status) => (
        <Stat key={status} label={status} value={n(byStatus[status])} />
      ))}
      <Stat label="Pending registrations" value={n(reg.pending)} />
      <Stat label="Approved registrations" value={n(reg.approved)} />
      <Stat
        label="Rejected / withdrawn"
        value={`${n(reg.rejected)} / ${n(reg.withdrawn)}`}
      />
      <Stat label="Matches scheduled" value={n(matches.scheduled)} />
      <Stat label="Matches completed" value={n(matches.completed)} />
      <Stat label="Squads participated" value={n(data.squads_participated)} />
      <Stat
        label="Hosting entitlements"
        value={`${n(hosting.available)} available · ${n(hosting.used)} used`}
      />
      <Stat label="Hosting requests pending" value={n(hosting.pending)} />
      <Stat
        label="Announcements"
        value={`${n(posts.published)} published · ${n(posts.drafts)} drafts`}
      />
    </div>
  );
}

function MediaSection({ org }: { org: OrgRow }) {
  const logo = mediaUrl(org.logo_path);
  const banner = mediaUrl(org.banner_path);
  return (
    <>
      <h3>Logo and banner</h3>
      {banner && (
        <img
          className="b"
          src={banner}
          alt={org.name + " banner"}
          loading="lazy"
        />
      )}
      {logo ? (
        <div className="profile">
          <img
            className="s"
            src={logo}
            alt={org.name + " logo"}
            width={125}
            height={125}
            loading="lazy"
          />
        </div>
      ) : (
        !banner && <p>No logo or banner yet.</p>
      )}
      <div className="grid2 account-tools">
        <details>
          <summary>{logo ? "Change logo" : "Upload logo"}</summary>
          <p>A square PNG, JPEG or WebP image works best.</p>
          <UploadForm
            kind="organization-logo"
            target={org.id}
            from={from}
            label="Upload logo"
          />
          {logo && (
            <Button
              action="set-media"
              label="Remove logo"
              from={from}
              fields={{ kind: "organization-logo", target: org.id, path: "" }}
            />
          )}
        </details>
        <details>
          <summary>{banner ? "Change banner" : "Upload banner"}</summary>
          <p>A wide image, about twice as wide as it is tall, works best.</p>
          <UploadForm
            kind="organization-banner"
            target={org.id}
            from={from}
            label="Upload banner"
          />
          {banner && (
            <Button
              action="set-media"
              label="Remove banner"
              from={from}
              fields={{
                kind: "organization-banner",
                target: org.id,
                path: "",
              }}
            />
          )}
        </details>
      </div>
    </>
  );
}

function AnnouncementsSection({
  org,
  items,
  failed,
}: {
  org: string;
  items: Announcement[];
  failed: boolean;
}) {
  return (
    <>
      <h3>Announcements ({items.length})</h3>
      {failed ? (
        <DataError />
      ) : !items.length ? (
        <p>No announcements yet.</p>
      ) : (
        <div className="staff-list">
          {items.map((a) => (
            <article key={a.id} className="account-tile staff-row">
              <div>
                <h3>{a.title}</h3>
                <p>
                  <Badge muted={!a.published}>
                    {a.published ? "Published" : "Draft"}
                  </Badge>{" "}
                  {a.pinned && <Badge>Pinned</Badge>}{" "}
                  · {pkt(a.published_at ?? a.updated_at ?? a.created_at)}
                </p>
                <details>
                  <summary>Edit</summary>
                  <AnnouncementForm org={org} announcement={a} />
                </details>
              </div>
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
      <details>
        <summary>Post an announcement</summary>
        <p>
          Published announcements appear on your organization&apos;s public
          page. Once published, an announcement can be hidden again by saving
          it as a draft, but not deleted.
        </p>
        <AnnouncementForm org={org} />
      </details>
    </>
  );
}

export async function OrgAdminWorkspace({
  client,
  access,
  saved,
}: {
  client: SupabaseClient;
  access: Access;
  saved: boolean;
  selected?: string;
}) {
  const orgIds = access.organizations.map((o) => o.id);
  if (!orgIds.length)
    return (
      <>
        <Saved show={saved} text="Organization saved." />
        <OrganizationOnboarding />
      </>
    );

  const [
    orgs,
    tournamentBundle,
    entitlements,
    requests,
    people,
    announcements,
    analytics,
  ] = await Promise.all([
    client
      .from("organizations")
      .select("id,slug,name,bio,unlimited_hosting,logo_path,banner_path")
      .in("id", orgIds)
      .order("name")
      .returns<OrgRow[]>(),
    client
      .from("tournaments")
      .select(
        "id,slug,name,game,status,prize_pool,max_squads,starts_on,description,published,organization_id",
      )
      .in("organization_id", orgIds)
      .order("created_at", { ascending: false })
      .returns<OrgTournament[]>()
      .then(async (tRes) => {
        if (tRes.error || !tRes.data.length) {
          return {
            tournaments: tRes,
            registrations: { data: [] as OrgRegistration[], error: null },
            matches: { data: [] as OrgMatch[], error: null },
            rosters: { data: [] as RosterMember[], error: null },
          };
        }
        const tournamentIds = tRes.data.map((t) => t.id);
        const [{ registrations, rosters }, matches] = await Promise.all([
          client
            .from("tournament_registrations")
            .select(
              "id,tournament_id,status,created_at,squad_id,squads(id,name,slug,tag)",
            )
            .in("tournament_id", tournamentIds)
            .order("created_at")
            .returns<OrgRegistration[]>()
            .then(async (rRes) => {
              if (rRes.error || !rRes.data.length) {
                return {
                  registrations: rRes,
                  rosters: { data: [] as RosterMember[], error: null },
                };
              }
              const registeredSquadIds = [
                ...new Set(rRes.data.map((r) => r.squad_id)),
              ];
              const rostersRes = await client
                .from("squad_memberships")
                .select(
                  "squad_id,role,slot,player_profiles(display_name,ign,role)",
                )
                .in("squad_id", registeredSquadIds)
                .is("left_at", null)
                .returns<RosterMember[]>();
              return { registrations: rRes, rosters: rostersRes };
            }),
          client
            .from("matches")
            .select(stageMatchColumns + ",tournament_id")
            .in("tournament_id", tournamentIds)
            .order("bracket_round", { ascending: true, nullsFirst: true })
            .order("bracket_position", { ascending: true, nullsFirst: true })
            .order("created_at", { ascending: true })
            .returns<OrgMatch[]>(),
        ]);
        return { tournaments: tRes, registrations, matches, rosters };
      }),
    client
      .from("hosting_entitlements")
      .select("id,organization_id")
      .in("organization_id", orgIds)
      .is("consumed_at", null)
      .returns<Entitlement[]>(),
    client
      .from("hosting_requests")
      .select("id,organization_id,event_name,status,created_at")
      .in("organization_id", orgIds)
      .order("created_at", { ascending: false })
      .limit(50)
      .returns<HostingRequest[]>(),
    Promise.all(
      orgIds.map((id) =>
        client.rpc("scope_people", { p_kind: "organization", p_id: id }),
      ),
    ),
    client
      .from("announcements")
      .select(
        "id,organization_id,title,body,pinned,published,published_at,created_at,updated_at",
      )
      .eq("scope", "organization")
      .in("organization_id", orgIds)
      .order("pinned", { ascending: false })
      .order("created_at", { ascending: false })
      .returns<Announcement[]>(),
    Promise.all(
      orgIds.map((id) => client.rpc("organization_analytics", { p_org: id })),
    ),
  ]);
  const { tournaments, registrations, matches, rosters } = tournamentBundle;
  if (
    orgs.error ||
    tournaments.error ||
    entitlements.error ||
    requests.error ||
    people.some((p) => p.error)
  )
    return <DataError />;

  const squadById = new Map<string, { name: string; tag: string }>();
  for (const r of registrations.data ?? []) {
    if (r.squads) squadById.set(r.squad_id, r.squads);
  }
  const squadName = (id: string | null) => {
    if (!id) return "TBD";
    const s = squadById.get(id);
    return s ? `${s.name} [${s.tag}]` : "Unknown squad";
  };
  const rostersBySquad = new Map<string, RosterMember[]>();
  for (const m of rosters.data ?? []) {
    const list = rostersBySquad.get(m.squad_id);
    if (list) list.push(m);
    else rostersBySquad.set(m.squad_id, [m]);
  }

  return (
    <>
      <Saved show={saved} text="Organization saved." />
      <h2>
        {orgs.data.length === 1
          ? "Your organization"
          : `Your organizations (${orgs.data.length})`}
      </h2>
      {orgs.data.map((o) => {
        const own = tournaments.data.filter((t) => t.organization_id === o.id);
        const admins = (people[orgIds.indexOf(o.id)]?.data ?? []) as Person[];
        const available = entitlements.data.filter(
          (e) => e.organization_id === o.id,
        ).length;
        const orgRequests = requests.data
          .filter((r) => r.organization_id === o.id)
          .slice(0, 10);
        const stats = analytics[orgIds.indexOf(o.id)];
        const posts = (announcements.data ?? []).filter(
          (a) => a.organization_id === o.id,
        );
        return (
          <article key={o.id} className="account-tile">
            <h2>
              <Link href={"/organizations/" + o.slug}>{o.name}</Link>
            </h2>
            {o.bio && <p>{o.bio}</p>}
            <details>
              <summary>Edit organization details</summary>
              <AccountForm
                action="update-organization"
                label="Save organization details"
              >
                <Hidden name="from" value={from} />
                <Hidden name="org" value={o.id} />
                <Line name="name" label="Organization name" value={o.name} />
                <Bio
                  label="Organization details"
                  value={o.bio}
                  placeholder="Tell players about your organization, community, and MLBB events."
                />
              </AccountForm>
            </details>

            <MediaSection org={o} />

            {!own.length ? (
              <div className="org-first-tournament">
                <p className="org-step">
                  <Badge>Step 2 of 2 · First tournament</Badge>
                </p>
                <h3>Create your first tournament</h3>
                <p>
                  {!o.unlimited_hosting && available === 0
                    ? "You currently have no hosting entitlements available. Request hosting access below, then submit your tournament details once approved."
                    : "Your organization comes with a starter tournament slot. Enter your tournament details below to launch your first MLBB event."}
                </p>
                <TournamentForm
                  from={from}
                  orgs={[{ id: o.id, name: o.name }]}
                  allowUnassigned={false}
                  submitLabel="Create your first tournament"
                />
              </div>
            ) : (
              <>
                <h3>Tournaments ({own.length})</h3>
                <div className="staff-list">
                  {own.map((t) => (
                    <TournamentCard
                      key={t.id}
                      orgId={o.id}
                      tournament={t}
                      registrations={(registrations.data ?? []).filter(
                        (r) => r.tournament_id === t.id,
                      )}
                      registrationsError={!!registrations.error}
                      matches={(matches.data ?? []).filter(
                        (m) => m.tournament_id === t.id,
                      )}
                      matchesError={!!matches.error}
                      rostersBySquad={rostersBySquad}
                      squadName={squadName}
                    />
                  ))}
                </div>
                <div className="grid2 account-tools">
                  <details>
                    <summary>Create another tournament</summary>
                    <p>
                      Each new tournament uses one approved hosting entitlement
                      unless unlimited hosting is on.
                    </p>
                    <TournamentForm
                      from={from}
                      orgs={[{ id: o.id, name: o.name }]}
                      allowUnassigned={false}
                    />
                  </details>
                  <details>
                    <summary>Assign a Tournament Admin or Referee</summary>
                    <AccountForm
                      action="tournament-staff"
                      label="Save assignment"
                    >
                      <Hidden name="from" value={from} />
                      <label>
                        Tournament
                        <select name="tournament" defaultValue={own[0].id}>
                          {own.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <EmailLine />
                      <div className="grid2">
                        <label>
                          Role
                          <select name="role" defaultValue="tournament_admin">
                            <option value="tournament_admin">
                              Tournament Admin
                            </option>
                            <option value="referee">Referee</option>
                          </select>
                        </label>
                        <label>
                          Change
                          <select name="operation" defaultValue="add">
                            <option value="add">Add</option>
                            <option value="remove">Remove</option>
                          </select>
                        </label>
                      </div>
                    </AccountForm>
                  </details>
                </div>
              </>
            )}

            <h3>Hosting</h3>
            <p>
              {o.unlimited_hosting ? (
                <Badge>Unlimited hosting</Badge>
              ) : (
                `${available} hosting ${available === 1 ? "entitlement" : "entitlements"} available. Each new tournament uses one.`
              )}
            </p>
            {!orgRequests.length ? (
              <p>No hosting requests yet.</p>
            ) : (
              <ul className="audit-list">
                {orgRequests.map((r) => (
                  <li key={r.id}>
                    <strong>{r.event_name}</strong> ·{" "}
                    <Badge muted={r.status !== "approved"}>{r.status}</Badge> ·{" "}
                    {pkt(r.created_at)}
                  </li>
                ))}
              </ul>
            )}
            <details>
              <summary>Request hosting access</summary>
              <AccountForm action="request-hosting" label="Send request">
                <Hidden name="from" value={from} />
                <Hidden name="org" value={o.id} />
                <Line name="event" label="Event name" max={80} />
                <label>
                  Note (optional)
                  <textarea name="note" maxLength={500} />
                </label>
              </AccountForm>
            </details>

            <h3>Organization Admins</h3>
            <PeopleList
              people={admins}
              empty="No Organization Admins."
              remove={(p) =>
                p.email ? (
                  <Button
                    action="org-admin"
                    label="Remove"
                    from={from}
                    fields={{ org: o.id, email: p.email, operation: "remove" }}
                  />
                ) : null
              }
            />
            <details>
              <summary>Add an Organization Admin</summary>
              <AccountForm action="org-admin" label="Add admin">
                <Hidden name="from" value={from} />
                <Hidden name="org" value={o.id} />
                <Hidden name="operation" value="add" />
                <p>
                  The person needs a Legacy Esports account first. An
                  organization always keeps at least one active admin.
                </p>
                <EmailLine />
              </AccountForm>
            </details>

            <AnnouncementsSection
              org={o.id}
              items={posts}
              failed={!!announcements.error}
            />

            <h3>Analytics</h3>
            {stats && !stats.error && stats.data ? (
              <OrgAnalyticsTiles data={stats.data as OrgAnalytics} />
            ) : (
              <>
                <div className="grid3 staff-stats">
                  <Stat label="Tournaments" value={own.length} />
                </div>
                <DataError />
              </>
            )}
          </article>
        );
      })}
      <CreateAnotherOrganization />
    </>
  );
}
