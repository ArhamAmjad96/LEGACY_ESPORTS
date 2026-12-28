import Link from "next/link";
import {
  can,
  tournamentAdminIds,
  type Access,
  type SupabaseClient,
} from "../../lib/access";
import { mediaUrl } from "../../lib/media";
import {
  BracketView,
  Standings,
  matchLine,
  pkt,
  type Standing,
  type StageMatch,
} from "../live/tournaments";
import { AccountForm } from "./form";
import {
  Badge,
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
import { UploadForm } from "./upload";

type Props = {
  client: SupabaseClient;
  access: Access;
  saved: boolean;
  selected?: string;
};
type TournamentRow = {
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
  organization_id: string | null;
  banner_path: string;
  organizations: { name: string } | null;
};
type Registration = {
  id: string;
  status: string;
  created_at: string;
  squad_id: string;
  squads: { name: string; slug: string; tag: string } | null;
};
type Match = StageMatch & {
  tournament_id: string;
  squad_a_checked_in: boolean;
  squad_b_checked_in: boolean;
};
type EvidenceRow = {
  id: string;
  match_id: string;
  path: string;
  note: string;
  created_at: string;
};
type AnnouncementRow = {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  published: boolean;
  published_at: string | null;
  created_at: string;
};
type TournamentStats = {
  registrations: {
    pending: number;
    approved: number;
    rejected: number;
    withdrawn: number;
    capacity: number;
  };
  matches: { scheduled: number; completed: number; bye: number; total: number };
  check_in_rate: number | null;
  results: {
    submitted: number;
    verified: number;
    rejected: number;
    published: number;
  };
  reports: { dispute: number; incident: number };
  evidence_files: number;
};
type Result = {
  match_id: string;
  status: string;
  score_a: number;
  score_b: number;
  evidence_url: string;
};
type Report = {
  id: string;
  match_id: string;
  kind: string;
  details: string;
  evidence_url: string;
  created_at: string;
};
type PrivateIds = { game_id: string; server_id: string };
type RosterRow = {
  squad_id: string;
  role: string;
  slot: string;
  player_profiles: {
    id: string;
    display_name: string;
    handle: string;
    ign: string;
    role: string;
    player_private_ids: PrivateIds | PrivateIds[] | null;
  } | null;
};
type SquadName = { id: string; name: string; tag: string };

const matchColumns =
  "id,tournament_id,round,stage,group_label,bracket_round,bracket_position,best_of,winner,scheduled_at,status,squad_a,squad_b,squad_a_checked_in,squad_b_checked_in,score_a,score_b,result_published";

const bestOfChoices = [1, 3, 5, 7];

/** A stored time as a datetime-local value in Pakistan time (UTC+5, no DST). */
const localPkt = (iso: string | null) =>
  iso
    ? new Date(new Date(iso).getTime() + 5 * 3600 * 1000)
        .toISOString()
        .slice(0, 16)
    : "";

/** True once both squads of a match are known. */
const ready = (m: { squad_a: string | null; squad_b: string | null }) =>
  !!m.squad_a && !!m.squad_b;

const finished = (m: Match) =>
  m.status === "completed" || m.status === "bye" || m.result_published;

function BestOf({ value }: { value: number }) {
  return (
    <label>
      Series length
      <select name="best_of" defaultValue={String(value)}>
        {bestOfChoices.map((n) => (
          <option key={n} value={n}>
            Best of {n}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Ticked sends "true"; unticked falls back to the hidden "false" before it. */
function Flag({
  name,
  label,
  checked,
}: {
  name: string;
  label: string;
  checked?: boolean;
}) {
  return (
    <label>
      <Hidden name={name} value="false" />
      <input type="checkbox" name={name} value="true" defaultChecked={checked} />{" "}
      {label}
    </label>
  );
}

function AnnouncementForm({
  from,
  t,
  a,
}: {
  from: string;
  t: string;
  a?: AnnouncementRow;
}) {
  return (
    <AccountForm
      action="announcement"
      label={a ? "Save announcement" : "Create announcement"}
    >
      <Hidden name="from" value={from} />
      <Hidden name="t" value={t} />
      {a && <Hidden name="id" value={a.id} />}
      <Hidden name="scope" value="tournament" />
      <Hidden name="target" value={t} />
      <Line name="title" label="Title" max={120} value={a?.title} />
      <label>
        Announcement
        <textarea
          name="body"
          minLength={1}
          maxLength={4000}
          defaultValue={a?.body}
          required
        />
      </label>
      <Flag name="pinned" label="Pin to the top" checked={a?.pinned} />
      <Flag
        name="published"
        label="Published (visible on the public tournament page)"
        checked={a?.published}
      />
    </AccountForm>
  );
}

/** Signed 10-minute links for private evidence files, keyed by path. */
async function signEvidence(client: SupabaseClient, rows: EvidenceRow[]) {
  const links = new Map<string, string>();
  if (!rows.length) return links;
  const { data } = await client.storage
    .from("evidence")
    .createSignedUrls(
      rows.map((r) => r.path),
      600,
    );
  for (const item of data ?? [])
    if (item.path && item.signedUrl) links.set(item.path, item.signedUrl);
  return links;
}

function EvidenceList({
  rows,
  links,
}: {
  rows: EvidenceRow[];
  links: Map<string, string>;
}) {
  if (!rows.length) return <p>No evidence files uploaded yet.</p>;
  return (
    <ul className="audit-list">
      {rows.map((e) => {
        const href = links.get(e.path);
        const name = e.path.split("/").pop();
        return (
          <li key={e.id}>
            {href ? (
              <a href={href} target="_blank" rel="noreferrer noopener">
                {name}
              </a>
            ) : (
              name
            )}
            {e.note ? " · " + e.note : ""} · {pkt(e.created_at)}
          </li>
        );
      })}
    </ul>
  );
}

function Evidence({ url }: { url: string }) {
  return url ? (
    <>
      {" · "}
      <a href={url} target="_blank" rel="noreferrer noopener">
        Evidence
      </a>
    </>
  ) : null;
}

export async function TournamentAdminWorkspace({
  client,
  access,
  saved,
  selected,
}: Props) {
  const from = "/tournament-admin";
  const platform = can(access, "tournaments");
  const orgIds = access.organizations.map((o) => o.id);
  const taIds = tournamentAdminIds(access);
  if (!platform && !orgIds.length && !taIds.length)
    return <p>No tournaments assigned to you yet.</p>;

  const base = client
    .from("tournaments")
    .select(
      "id,slug,name,game,status,prize_pool,max_squads,starts_on,description,published,organization_id,banner_path,organizations(name)",
    );
  const scopes: string[] = [];
  if (orgIds.length) scopes.push(`organization_id.in.(${orgIds.join(",")})`);
  if (taIds.length) scopes.push(`id.in.(${taIds.join(",")})`);
  const tournaments = await (platform ? base : base.or(scopes.join(",")))
    .order("created_at", { ascending: false })
    .returns<TournamentRow[]>();
  if (tournaments.error) return <DataError />;
  if (!tournaments.data.length)
    return <p>No tournaments assigned to you yet.</p>;

  const current =
    tournaments.data.find((t) => t.id === selected) ?? tournaments.data[0];
  const t = current.id;
  const canAssignAdmins =
    platform ||
    (!!current.organization_id && orgIds.includes(current.organization_id));

  const [
    allOrgs,
    people,
    registrations,
    matches,
    results,
    reports,
    standings,
    stats,
    announcements,
    evidenceBundle,
  ] = await Promise.all([
    platform
      ? client
          .from("organizations")
          .select("id,name")
          .order("name")
          .returns<{ id: string; name: string }[]>()
      : Promise.resolve({
          data: [] as { id: string; name: string }[],
          error: null,
        }),
    client.rpc("scope_people", { p_kind: "tournament", p_id: t }),
    client
      .from("tournament_registrations")
      .select("id,status,created_at,squad_id,squads(name,slug,tag)")
      .eq("tournament_id", t)
      .order("created_at")
      .returns<Registration[]>(),
    client
      .from("matches")
      .select(matchColumns)
      .eq("tournament_id", t)
      .order("scheduled_at", { ascending: true, nullsFirst: false })
      .returns<Match[]>(),
    client
      .from("match_results")
      .select("match_id,status,score_a,score_b,evidence_url,matches!inner(tournament_id)")
      .eq("matches.tournament_id", t)
      .returns<Result[]>(),
    client
      .from("match_reports")
      .select("id,match_id,kind,details,evidence_url,created_at,matches!inner(tournament_id)")
      .eq("matches.tournament_id", t)
      .order("created_at", { ascending: false })
      .returns<Report[]>(),
    client.rpc("group_standings", { p_tournament: t }),
    client.rpc("tournament_analytics", { p_tournament: t }),
    client
      .from("announcements")
      .select("id,title,body,pinned,published,published_at,created_at")
      .eq("scope", "tournament")
      .eq("tournament_id", t)
      .order("pinned", { ascending: false })
      .order("created_at", { ascending: false })
      .returns<AnnouncementRow[]>(),
    client
      .from("match_evidence")
      .select("id,match_id,path,note,created_at,matches!inner(tournament_id)")
      .eq("matches.tournament_id", t)
      .order("created_at", { ascending: false })
      .returns<EvidenceRow[]>()
      .then(async (res) => {
        const rows = res.error ? [] : res.data;
        return { rows, links: await signEvidence(client, rows) };
      }),
  ]);
  if (
    allOrgs.error ||
    people.error ||
    registrations.error ||
    matches.error ||
    results.error ||
    reports.error
  )
    return <DataError />;
  const { rows: evidenceRows, links } = evidenceBundle;
  const summary = stats.error ? null : (stats.data as TournamentStats | null);
  const standingRows = (standings.error ? [] : (standings.data ?? [])) as Standing[];

  const squadName = (id: string | null) => {
    if (!id) return "TBD";
    const s = registrations.data.find((r) => r.squad_id === id)?.squads;
    return s ? `${s.name} [${s.tag}]` : "Unknown squad";
  };
  const hasGroups = matches.data.some((m) => m.stage === "group");
  const hasBracket = matches.data.some((m) => m.stage === "bracket");
  const banner = mediaUrl(current.banner_path);
  const approved = registrations.data.filter((r) => r.status === "approved");
  const orgChoices = platform
    ? allOrgs.data
    : current.organization_id
      ? [
          {
            id: current.organization_id,
            name: current.organizations?.name ?? "Organization",
          },
        ]
      : [];

  return (
    <>
      <Saved show={saved} text="Tournament updated." />
      <h2>Your tournaments ({tournaments.data.length})</h2>
      <div className="roster">
        {tournaments.data.map((x) => (
          <p key={x.id}>
            <Link href={"/tournament-admin?t=" + x.id}>{x.name}</Link> ·{" "}
            {x.status}
            {x.organizations?.name ? ` · ${x.organizations.name}` : ""} ·{" "}
            <Badge muted={!x.published}>
              {x.published ? "Published" : "Private draft"}
            </Badge>{" "}
            {x.id === t && <Badge>Selected</Badge>}
          </p>
        ))}
      </div>

      <article className="account-tile">
        <h2>{current.name}</h2>
        <p>
          {current.game} · {current.status} · {approved.length}/
          {current.max_squads} squads approved
          {current.published && (
            <>
              {" · "}
              <Link href={"/tournaments/" + current.slug}>Public page</Link>
            </>
          )}
        </p>
        {banner && (
          <img className="b" src={banner} alt={current.name + " banner"} />
        )}
        <details>
          <summary>Tournament settings</summary>
          <TournamentForm
            from={from}
            orgs={orgChoices}
            allowUnassigned={platform || !current.organization_id}
            tournament={current}
            selected={t}
          />
        </details>
        <details>
          <summary>Banner image</summary>
          <p>
            Shown on the public tournament page. Use a wide PNG, JPEG or WebP
            image of up to 2 MB.
          </p>
          <UploadForm
            kind="tournament-banner"
            target={t}
            from={from}
            selected={t}
            label={banner ? "Replace banner" : "Upload banner"}
          />
          {banner && (
            <Button
              action="set-media"
              label="Remove banner"
              from={from}
              fields={{ kind: "tournament-banner", target: t, path: "", t }}
            />
          )}
        </details>
      </article>

      {summary && (
        <div className="grid3 staff-stats">
          <Stat
            label="Approved squads"
            value={`${summary.registrations.approved}/${summary.registrations.capacity}`}
          />
          <Stat
            label="Pending registrations"
            value={summary.registrations.pending}
          />
          <Stat
            label="Matches completed"
            value={`${summary.matches.completed}/${summary.matches.total}`}
          />
          <Stat
            label="Check-in rate"
            value={
              summary.check_in_rate === null ? "—" : summary.check_in_rate + "%"
            }
          />
          <Stat
            label="Results awaiting review"
            value={summary.results.submitted + summary.results.verified}
          />
          <Stat
            label="Disputes and incidents"
            value={summary.reports.dispute + summary.reports.incident}
          />
        </div>
      )}

      <h2>Tournament staff</h2>
      <PeopleList
        people={(people.data ?? []) as Person[]}
        empty="No Tournament Admins or Referees assigned yet."
        remove={(p) =>
          p.email && (p.role === "referee" || canAssignAdmins) ? (
            <Button
              action="tournament-staff"
              label="Remove"
              from={from}
              fields={{
                tournament: t,
                email: p.email,
                role: p.role,
                operation: "remove",
                match: p.match_id ?? "",
                t,
              }}
            />
          ) : null
        }
      />
      <div className="grid2 account-tools">
        <details>
          <summary>Add a Referee</summary>
          <AccountForm action="tournament-staff" label="Add referee">
            <Hidden name="from" value={from} />
            <Hidden name="t" value={t} />
            <Hidden name="tournament" value={t} />
            <Hidden name="role" value="referee" />
            <Hidden name="operation" value="add" />
            <EmailLine />
            <label>
              Assignment
              <select name="match" defaultValue="">
                <option value="">Whole tournament</option>
                {matches.data
                  .filter((m) => m.status !== "bye")
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.round}: {squadName(m.squad_a)} vs{" "}
                      {squadName(m.squad_b)}
                    </option>
                  ))}
              </select>
            </label>
          </AccountForm>
        </details>
        {canAssignAdmins && (
          <details>
            <summary>Add a Tournament Admin</summary>
            <AccountForm action="tournament-staff" label="Add tournament admin">
              <Hidden name="from" value={from} />
              <Hidden name="t" value={t} />
              <Hidden name="tournament" value={t} />
              <Hidden name="role" value="tournament_admin" />
              <Hidden name="operation" value="add" />
              <EmailLine />
            </AccountForm>
          </details>
        )}
      </div>

      <h2>Registrations ({registrations.data.length})</h2>
      {!registrations.data.length ? (
        <p>No squads have registered yet.</p>
      ) : (
        <div className="staff-list">
          {registrations.data.map((r) => (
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
              </div>
              {(r.status === "pending" || r.status === "approved") && (
                <div className="actions">
                  {r.status === "pending" && (
                    <Button
                      action="review-registration"
                      label="Approve"
                      from={from}
                      fields={{ registration: r.id, decision: "approve", t }}
                    />
                  )}
                  <Button
                    action="review-registration"
                    label="Reject"
                    from={from}
                    fields={{ registration: r.id, decision: "reject", t }}
                  />
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      <h2>Groups and bracket</h2>
      <p>
        Stages are built from approved squads. A stage can only be removed
        before any of its matches has a submitted result.
      </p>
      <div className="grid2 account-tools">
        {hasGroups ? (
          <div>
            <h3>Group stage</h3>
            <p>Groups score 3 points for a win, 1 for a draw and 0 for a loss.</p>
            <Button
              action="reset-stage"
              label="Remove group stage"
              from={from}
              fields={{ tournament: t, stage: "group", t }}
            />
          </div>
        ) : (
          <details>
            <summary>Generate groups</summary>
            {approved.length < 2 ? (
              <p>Approve at least two squads first.</p>
            ) : (
              <AccountForm action="generate-groups" label="Generate groups">
                <Hidden name="from" value={from} />
                <Hidden name="t" value={t} />
                <Hidden name="tournament" value={t} />
                <p>
                  Squads are spread across groups in registration order, and
                  every squad plays the others in its group once. Each group
                  needs at least two squads.
                </p>
                <div className="grid2">
                  <Line
                    name="groups"
                    label="Number of groups (1 to 16)"
                    type="number"
                    value="2"
                    max={2}
                  />
                  <BestOf value={1} />
                </div>
              </AccountForm>
            )}
          </details>
        )}
        {hasBracket ? (
          <div>
            <h3>Bracket</h3>
            <p>
              Single elimination. Winners move on automatically once their
              result is published.
            </p>
            <Button
              action="reset-stage"
              label="Remove bracket"
              from={from}
              fields={{ tournament: t, stage: "bracket", t }}
            />
          </div>
        ) : (
          <details>
            <summary>Generate bracket</summary>
            {approved.length < 2 ? (
              <p>Approve at least two squads first.</p>
            ) : (
              <AccountForm action="generate-bracket" label="Generate bracket">
                <Hidden name="from" value={from} />
                <Hidden name="t" value={t} />
                <Hidden name="tournament" value={t} />
                <p>
                  Builds a single elimination bracket. Top seeds get byes when
                  the number of squads is not a power of two.
                </p>
                <div className="grid2">
                  <label>
                    Seeding
                    <select name="source" defaultValue="registration">
                      <option value="registration">
                        Approved squads in registration order
                      </option>
                      {hasGroups && (
                        <option value="groups">Top squads of each group</option>
                      )}
                    </select>
                  </label>
                  <BestOf value={3} />
                </div>
                {hasGroups && (
                  <Line
                    name="advance"
                    label="Squads advancing from each group (1 to 8, used with group seeding)"
                    type="number"
                    value="2"
                    max={1}
                  />
                )}
              </AccountForm>
            )}
          </details>
        )}
      </div>
      {hasGroups &&
        (standings.error ? (
          <DataError />
        ) : (
          <>
            <h3>Group standings</h3>
            <Standings rows={standingRows} />
          </>
        ))}
      {hasBracket && (
        <>
          <h3>Bracket</h3>
          <BracketView matches={matches.data} name={squadName} />
        </>
      )}

      <h2>Matches ({matches.data.length})</h2>
      <p>
        Referees submit results. Someone other than the person who submitted a
        result verifies it before it is published.
      </p>
      <details>
        <summary>Schedule match</summary>
        {approved.length < 2 ? (
          <p>Approve at least two squads first.</p>
        ) : (
          <AccountForm action="save-match" label="Schedule match">
            <Hidden name="from" value={from} />
            <Hidden name="t" value={t} />
            <Hidden name="tournament" value={t} />
            <div className="grid3">
              <Line name="round" label="Round" max={40} placeholder="Quarterfinal 1" />
              <label>
                Squad A
                <select name="squad_a" defaultValue={approved[0].squad_id}>
                  {approved.map((r) => (
                    <option key={r.squad_id} value={r.squad_id}>
                      {squadName(r.squad_id)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Squad B
                <select name="squad_b" defaultValue={approved[1].squad_id}>
                  {approved.map((r) => (
                    <option key={r.squad_id} value={r.squad_id}>
                      {squadName(r.squad_id)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <Line
              name="scheduled_at"
              label="Start time in Pakistan time (optional)"
              type="datetime-local"
              required={false}
              max={20}
            />
          </AccountForm>
        )}
      </details>
      {!matches.data.length && <p>No matches yet.</p>}
      {matches.data.map((m) => {
        const result = results.data.find((r) => r.match_id === m.id);
        const matchReports = reports.data.filter((r) => r.match_id === m.id);
        const files = evidenceRows.filter((e) => e.match_id === m.id);
        if (m.status === "bye")
          return (
            <article key={m.id} className="account-tile">
              <h3>{m.round}</h3>
              <p>
                {matchLine(m, squadName)} · <Badge muted>Bye</Badge>
              </p>
            </article>
          );
        return (
          <article key={m.id} className="account-tile">
            <h3>
              {m.round}: {squadName(m.squad_a)} vs {squadName(m.squad_b)}
            </h3>
            <p>
              {pkt(m.scheduled_at)} · Best of {m.best_of}
              {m.stage === "custom" ? "" : " · " + (m.stage === "group" ? "Group stage" : "Bracket")}
              {m.status === "cancelled" ? " · Cancelled" : ""}
              {ready(m) ? (
                <>
                  {" · "}
                  <Badge muted={!m.squad_a_checked_in}>
                    A {m.squad_a_checked_in ? "checked in" : "not checked in"}
                  </Badge>{" "}
                  <Badge muted={!m.squad_b_checked_in}>
                    B {m.squad_b_checked_in ? "checked in" : "not checked in"}
                  </Badge>
                </>
              ) : (
                " · Waiting for both squads"
              )}
              {m.result_published ? " · " + matchLine(m, squadName) : ""}
            </p>
            {!finished(m) && m.status !== "cancelled" && (
              <details>
                <summary>Set time and series length</summary>
                <AccountForm action="schedule-match" label="Save schedule">
                  <Hidden name="from" value={from} />
                  <Hidden name="t" value={t} />
                  <Hidden name="match" value={m.id} />
                  <div className="grid2">
                    <Line
                      name="scheduled_at"
                      label="Start time in Pakistan time (optional)"
                      type="datetime-local"
                      required={false}
                      value={localPkt(m.scheduled_at)}
                      max={20}
                    />
                    <BestOf value={m.best_of} />
                  </div>
                </AccountForm>
              </details>
            )}
            {!ready(m) ? null : result ? (
              <div className="staff-row">
                <p>
                  Submitted {result.score_a}-{result.score_b} ·{" "}
                  <Badge muted={result.status === "rejected"}>
                    {result.status}
                  </Badge>
                  <Evidence url={result.evidence_url} />
                </p>
                <div className="actions">
                  {result.status === "submitted" && (
                    <Button
                      action="review-result"
                      label="Verify"
                      from={from}
                      fields={{ match: m.id, decision: "verify", t }}
                    />
                  )}
                  {result.status === "verified" && (
                    <Button
                      action="review-result"
                      label="Publish"
                      from={from}
                      fields={{ match: m.id, decision: "publish", t }}
                    />
                  )}
                  {(result.status === "submitted" ||
                    result.status === "verified") && (
                    <Button
                      action="review-result"
                      label="Reject"
                      from={from}
                      fields={{ match: m.id, decision: "reject", t }}
                    />
                  )}
                </div>
              </div>
            ) : (
              <p>No result submitted yet.</p>
            )}
            {!!matchReports.length && (
              <ul className="audit-list">
                {matchReports.map((r) => (
                  <li key={r.id}>
                    <Badge muted>{r.kind}</Badge> {r.details} ·{" "}
                    {pkt(r.created_at)}
                    <Evidence url={r.evidence_url} />
                  </li>
                ))}
              </ul>
            )}
            <details>
              <summary>Evidence files ({files.length})</summary>
              <EvidenceList rows={files} links={links} />
              <UploadForm
                kind="evidence"
                target={m.id}
                from={from}
                selected={t}
                label="Upload evidence"
              />
            </details>
          </article>
        );
      })}

      <h2>Announcements ({announcements.error ? 0 : announcements.data.length})</h2>
      <p>
        Published announcements appear on the public tournament page once the
        tournament is published. Drafts stay private to tournament staff.
      </p>
      <details>
        <summary>New announcement</summary>
        <AnnouncementForm from={from} t={t} />
      </details>
      {announcements.error ? (
        <DataError />
      ) : !announcements.data.length ? (
        <p>No announcements yet.</p>
      ) : (
        <div className="staff-list">
          {announcements.data.map((a) => (
            <article key={a.id} className="account-tile">
              <h3>{a.title}</h3>
              <p>
                <Badge muted={!a.published}>
                  {a.published ? "Published" : "Draft"}
                </Badge>{" "}
                {a.pinned && <Badge>Pinned</Badge>}{" "}
                {pkt(a.published_at ?? a.created_at)}
              </p>
              <details>
                <summary>Edit</summary>
                <AnnouncementForm from={from} t={t} a={a} />
              </details>
              {!a.published_at && (
                <Button
                  action="delete-announcement"
                  label="Delete draft"
                  from={from}
                  fields={{ id: a.id, t }}
                />
              )}
            </article>
          ))}
        </div>
      )}
    </>
  );
}

export async function RefereeWorkspace({ client, access, saved }: Props) {
  const from = "/referee";
  const assignments = access.tournaments.filter((a) => a.role === "referee");
  const tournamentIds = [...new Set(assignments.map((a) => a.id))];
  if (!tournamentIds.length) return <p>No matches assigned to you yet.</p>;

  const matchesPromise = client
    .from("matches")
    .select(matchColumns)
    .in("tournament_id", tournamentIds)
    .order("scheduled_at", { ascending: true, nullsFirst: false })
    .returns<Match[]>();
  const resultsPromise = client
    .from("match_results")
    .select("match_id,status,score_a,score_b,evidence_url,matches!inner(tournament_id)")
    .in("matches.tournament_id", tournamentIds)
    .returns<Result[]>();
  const evidencePromise = client
    .from("match_evidence")
    .select("id,match_id,path,note,created_at,matches!inner(tournament_id)")
    .in("matches.tournament_id", tournamentIds)
    .order("created_at", { ascending: false })
    .returns<EvidenceRow[]>();

  const allMatches = await matchesPromise;
  if (allMatches.error) {
    await Promise.all([resultsPromise, evidencePromise]);
    return <DataError />;
  }
  const matches = allMatches.data.filter(
    (m) =>
      m.status !== "bye" &&
      assignments.some(
        (a) =>
          a.id === m.tournament_id &&
          (a.match_id === null || a.match_id === m.id),
      ),
  );
  if (!matches.length) {
    const [results] = await Promise.all([resultsPromise, evidencePromise]);
    if (results.error) return <DataError />;
    return (
      <>
        <Saved show={saved} text="Match updated." />
        <p>No matches assigned to you yet.</p>
      </>
    );
  }

  const matchIdSet = new Set(matches.map((m) => m.id));
  const squadIds = [
    ...new Set(
      matches
        .flatMap((m) => [m.squad_a, m.squad_b])
        .filter((x): x is string => !!x),
    ),
  ];
  const [results, squads, rosters, evidenceBundle] = await Promise.all([
    resultsPromise,
    squadIds.length
      ? client
          .from("squads")
          .select("id,name,tag")
          .in("id", squadIds)
          .returns<SquadName[]>()
      : Promise.resolve({ data: [] as SquadName[], error: null }),
    squadIds.length
      ? client
          .from("squad_memberships")
          .select(
            "squad_id,role,slot,player_profiles(id,display_name,handle,ign,role,player_private_ids(game_id,server_id))",
          )
          .in("squad_id", squadIds)
          .is("left_at", null)
          .returns<RosterRow[]>()
      : Promise.resolve({ data: [] as RosterRow[], error: null }),
    evidencePromise.then(async (ev) => {
      const rows = ev.error
        ? []
        : ev.data.filter((e) => matchIdSet.has(e.match_id));
      return { rows, links: await signEvidence(client, rows) };
    }),
  ]);
  if (results.error || squads.error || rosters.error) return <DataError />;
  const { rows: evidenceRows, links } = evidenceBundle;
  const squadName = (id: string | null) => {
    if (!id) return "TBD";
    const s = squads.data.find((x) => x.id === id);
    return s ? `${s.name} [${s.tag}]` : "Unknown squad";
  };
  const tournamentName = (id: string) =>
    assignments.find((a) => a.id === id)?.name ?? "Tournament";

  return (
    <>
      <Saved show={saved} text="Match updated." />
      <p>
        Check each player&apos;s game ID against the roster before check-in.
        Results you submit are verified by a Tournament Admin before they are
        published.
      </p>
      {matches.map((m) => {
        const result = results.data.find((r) => r.match_id === m.id);
        const files = evidenceRows.filter((e) => e.match_id === m.id);
        const known = ready(m);
        const sides: [string, string | null, boolean][] = [
          ["a", m.squad_a, m.squad_a_checked_in],
          ["b", m.squad_b, m.squad_b_checked_in],
        ];
        return (
          <article key={m.id} className="account-tile">
            <h2>
              {tournamentName(m.tournament_id)}: {m.round}
            </h2>
            <p>
              {squadName(m.squad_a)} vs {squadName(m.squad_b)} ·{" "}
              {pkt(m.scheduled_at)} · Best of {m.best_of}
              {m.stage === "custom"
                ? ""
                : " · " + (m.stage === "group" ? "Group stage" : "Bracket")}{" "}
              · <Badge>{m.status}</Badge>
              {m.result_published ? " · " + matchLine(m, squadName) : ""}
            </p>
            {!known && (
              <p>
                This match is waiting for both squads. Check-in and results
                open once the earlier matches are decided.
              </p>
            )}
            <div className="grid2">
              {sides.map(([side, squad, checked]) => {
                if (!squad)
                  return (
                    <div key={side}>
                      <h3>TBD</h3>
                    </div>
                  );
                const roster = rosters.data.filter((r) => r.squad_id === squad);
                return (
                  <div key={side}>
                    <h3>{squadName(squad)}</h3>
                    {checked ? (
                      <Badge>Checked in</Badge>
                    ) : (
                      known &&
                      !m.result_published && (
                        <Button
                          action="referee"
                          label="Check in"
                          from={from}
                          fields={{ match: m.id, operation: "checkin_" + side }}
                        />
                      )
                    )}
                    <div className="roster">
                      {!roster.length ? (
                        <p>No active players.</p>
                      ) : (
                        roster.map((r) => {
                          const p = r.player_profiles;
                          if (!p) return null;
                          const ids = Array.isArray(p.player_private_ids)
                            ? p.player_private_ids[0]
                            : p.player_private_ids;
                          return (
                            <p key={p.id}>
                              {p.display_name} · {p.ign} · {p.role} · {r.slot}{" "}
                              · Game ID {ids?.game_id ?? "not shared"}
                              {ids?.server_id ? ` (${ids.server_id})` : ""}
                            </p>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <p>
              {result ? (
                <>
                  Result {result.score_a}-{result.score_b} ·{" "}
                  <Badge muted={result.status === "rejected"}>
                    {result.status}
                  </Badge>
                  <Evidence url={result.evidence_url} />
                </>
              ) : (
                "No result submitted yet."
              )}
            </p>
            <div className="grid2 account-tools">
              {known && !m.result_published && (
                <details>
                  <summary>Submit result</summary>
                  <AccountForm action="referee" label="Submit result">
                    <Hidden name="from" value={from} />
                    <Hidden name="match" value={m.id} />
                    <Hidden name="operation" value="submit" />
                    <div className="grid2">
                      <label>
                        {squadName(m.squad_a)} score
                        <input name="score_a" type="number" min={0} max={99} required />
                      </label>
                      <label>
                        {squadName(m.squad_b)} score
                        <input name="score_b" type="number" min={0} max={99} required />
                      </label>
                    </div>
                    <Line
                      name="evidence"
                      label="Evidence link (optional, https)"
                      type="url"
                      pattern="https://.*"
                      max={300}
                      required={false}
                    />
                  </AccountForm>
                </details>
              )}
              <details>
                <summary>Report dispute or incident</summary>
                <AccountForm action="referee" label="Send report">
                  <Hidden name="from" value={from} />
                  <Hidden name="match" value={m.id} />
                  <label>
                    Type
                    <select name="operation" defaultValue="dispute">
                      <option value="dispute">Dispute</option>
                      <option value="incident">Incident</option>
                    </select>
                  </label>
                  <label>
                    Details
                    <textarea
                      name="details"
                      minLength={5}
                      maxLength={1000}
                      required
                    />
                  </label>
                  <Line
                    name="evidence"
                    label="Evidence link (optional, https)"
                    type="url"
                    pattern="https://.*"
                    max={300}
                    required={false}
                  />
                </AccountForm>
              </details>
              <details>
                <summary>Evidence files ({files.length})</summary>
                <EvidenceList rows={files} links={links} />
                <UploadForm
                  kind="evidence"
                  target={m.id}
                  from={from}
                  label="Upload evidence"
                />
              </details>
            </div>
          </article>
        );
      })}
    </>
  );
}
