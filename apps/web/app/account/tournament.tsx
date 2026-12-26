import Link from "next/link";
import {
  can,
  tournamentAdminIds,
  type Access,
  type SupabaseClient,
} from "../../lib/access";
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
  TournamentForm,
  type Person,
} from "./parts";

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
  organizations: { name: string } | null;
};
type Registration = {
  id: string;
  status: string;
  created_at: string;
  squad_id: string;
  squads: { name: string; slug: string; tag: string } | null;
};
type Match = {
  id: string;
  tournament_id: string;
  round: string;
  scheduled_at: string | null;
  status: string;
  squad_a: string;
  squad_b: string;
  squad_a_checked_in: boolean;
  squad_b_checked_in: boolean;
  score_a: number | null;
  score_b: number | null;
  result_published: boolean;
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
  "id,tournament_id,round,scheduled_at,status,squad_a,squad_b,squad_a_checked_in,squad_b_checked_in,score_a,score_b,result_published";

const pkt = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("en-GB", {
        timeZone: "Asia/Karachi",
        dateStyle: "medium",
        timeStyle: "short",
      }) + " PKT"
    : "Time to be announced";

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
      "id,slug,name,game,status,prize_pool,max_squads,starts_on,description,published,organization_id,organizations(name)",
    );
  const scopes: string[] = [];
  if (orgIds.length) scopes.push(`organization_id.in.(${orgIds.join(",")})`);
  if (taIds.length) scopes.push(`id.in.(${taIds.join(",")})`);
  const [tournaments, allOrgs] = await Promise.all([
    (platform ? base : base.or(scopes.join(",")))
      .order("created_at", { ascending: false })
      .returns<TournamentRow[]>(),
    platform
      ? client
          .from("organizations")
          .select("id,name")
          .order("name")
          .returns<{ id: string; name: string }[]>()
      : Promise.resolve({ data: [] as { id: string; name: string }[], error: null }),
  ]);
  if (tournaments.error || allOrgs.error) return <DataError />;
  if (!tournaments.data.length)
    return <p>No tournaments assigned to you yet.</p>;

  const current =
    tournaments.data.find((t) => t.id === selected) ?? tournaments.data[0];
  const t = current.id;
  const canAssignAdmins =
    platform ||
    (!!current.organization_id && orgIds.includes(current.organization_id));

  const [people, registrations, matches, results, reports] = await Promise.all([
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
  ]);
  if (
    people.error ||
    registrations.error ||
    matches.error ||
    results.error ||
    reports.error
  )
    return <DataError />;

  const squadName = (id: string) => {
    const s = registrations.data.find((r) => r.squad_id === id)?.squads;
    return s ? `${s.name} [${s.tag}]` : "Unknown squad";
  };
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
        </p>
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
      </article>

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
                {matches.data.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.round}: {squadName(m.squad_a)} vs {squadName(m.squad_b)}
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
      {matches.data.map((m) => {
        const result = results.data.find((r) => r.match_id === m.id);
        const matchReports = reports.data.filter((r) => r.match_id === m.id);
        return (
          <article key={m.id} className="account-tile">
            <h3>
              {m.round}: {squadName(m.squad_a)} vs {squadName(m.squad_b)}
            </h3>
            <p>
              {pkt(m.scheduled_at)} ·{" "}
              <Badge muted={!m.squad_a_checked_in}>
                A {m.squad_a_checked_in ? "checked in" : "not checked in"}
              </Badge>{" "}
              <Badge muted={!m.squad_b_checked_in}>
                B {m.squad_b_checked_in ? "checked in" : "not checked in"}
              </Badge>
              {m.result_published ? ` · Final ${m.score_a}-${m.score_b}` : ""}
            </p>
            {result ? (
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
          </article>
        );
      })}
    </>
  );
}

export async function RefereeWorkspace({ client, access, saved }: Props) {
  const from = "/referee";
  const assignments = access.tournaments.filter((a) => a.role === "referee");
  const tournamentIds = [...new Set(assignments.map((a) => a.id))];
  if (!tournamentIds.length) return <p>No matches assigned to you yet.</p>;

  const [allMatches, results] = await Promise.all([
    client
      .from("matches")
      .select(matchColumns)
      .in("tournament_id", tournamentIds)
      .order("scheduled_at", { ascending: true, nullsFirst: false })
      .returns<Match[]>(),
    client
      .from("match_results")
      .select("match_id,status,score_a,score_b,evidence_url,matches!inner(tournament_id)")
      .in("matches.tournament_id", tournamentIds)
      .returns<Result[]>(),
  ]);
  if (allMatches.error || results.error) return <DataError />;
  const matches = allMatches.data.filter((m) =>
    assignments.some(
      (a) =>
        a.id === m.tournament_id && (a.match_id === null || a.match_id === m.id),
    ),
  );
  if (!matches.length)
    return (
      <>
        <Saved show={saved} text="Match updated." />
        <p>No matches assigned to you yet.</p>
      </>
    );

  const squadIds = [...new Set(matches.flatMap((m) => [m.squad_a, m.squad_b]))];
  const [squads, rosters] = await Promise.all([
    client
      .from("squads")
      .select("id,name,tag")
      .in("id", squadIds)
      .returns<SquadName[]>(),
    client
      .from("squad_memberships")
      .select(
        "squad_id,role,slot,player_profiles(id,display_name,handle,ign,role,player_private_ids(game_id,server_id))",
      )
      .in("squad_id", squadIds)
      .is("left_at", null)
      .returns<RosterRow[]>(),
  ]);
  if (squads.error || rosters.error) return <DataError />;
  const squadName = (id: string) => {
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
        const sides: [string, string, boolean][] = [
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
              {pkt(m.scheduled_at)} · <Badge>{m.status}</Badge>
              {m.result_published ? ` · Final ${m.score_a}-${m.score_b}` : ""}
            </p>
            <div className="grid2">
              {sides.map(([side, squad, checked]) => {
                const roster = rosters.data.filter((r) => r.squad_id === squad);
                return (
                  <div key={side}>
                    <h3>{squadName(squad)}</h3>
                    {checked ? (
                      <Badge>Checked in</Badge>
                    ) : (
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
              {!m.result_published && (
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
            </div>
          </article>
        );
      })}
    </>
  );
}
