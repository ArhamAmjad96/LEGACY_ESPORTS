import Link from "next/link";
import type { Access, SupabaseClient } from "../../lib/access";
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

const from = "/org-admin";

type OrgRow = {
  id: string;
  slug: string;
  name: string;
  bio: string;
  unlimited_hosting: boolean;
};
type OrgTournament = {
  id: string;
  slug: string;
  name: string;
  status: string;
  published: boolean;
  organization_id: string;
};
type HostingRequest = {
  id: string;
  organization_id: string;
  event_name: string;
  status: string;
  created_at: string;
};
type Entitlement = { id: string; organization_id: string };
type ScopedRow = { tournament_id: string; tournaments: { organization_id: string } };
type ScopedMatch = { id: string; tournaments: { organization_id: string } };

const pkt = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    timeZone: "Asia/Karachi",
    dateStyle: "medium",
    timeStyle: "short",
  }) + " PKT";

function CreateOrganization() {
  return (
    <div className="account-tile">
      <h2>Create organization</h2>
      <p>
        Creating an organization makes you its Organization Admin. You can add
        more admins once it exists.
      </p>
      <AccountForm action="create-organization" label="Create organization">
        <Hidden name="from" value={from} />
        <div className="grid2">
          <Line name="name" label="Organization name" />
          <Line
            name="slug"
            label="Public URL handle"
            pattern="[a-z0-9][a-z0-9\-]{2,29}"
            max={30}
            placeholder="legacy-arena"
          />
        </div>
        <Bio />
      </AccountForm>
    </div>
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
        <CreateOrganization />
        <p>You don&apos;t administer an organization yet.</p>
      </>
    );

  const [orgs, tournaments, entitlements, requests, approved, matches, people] =
    await Promise.all([
      client
        .from("organizations")
        .select("id,slug,name,bio,unlimited_hosting")
        .in("id", orgIds)
        .order("name")
        .returns<OrgRow[]>(),
      client
        .from("tournaments")
        .select("id,slug,name,status,published,organization_id")
        .in("organization_id", orgIds)
        .order("created_at", { ascending: false })
        .returns<OrgTournament[]>(),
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
      client
        .from("tournament_registrations")
        .select("tournament_id,tournaments!inner(organization_id)")
        .eq("status", "approved")
        .in("tournaments.organization_id", orgIds)
        .returns<ScopedRow[]>(),
      client
        .from("matches")
        .select("id,tournaments!inner(organization_id)")
        .in("tournaments.organization_id", orgIds)
        .returns<ScopedMatch[]>(),
      Promise.all(
        orgIds.map((id) =>
          client.rpc("scope_people", { p_kind: "organization", p_id: id }),
        ),
      ),
    ]);
  if (
    orgs.error ||
    tournaments.error ||
    entitlements.error ||
    requests.error ||
    approved.error ||
    matches.error ||
    people.some((p) => p.error)
  )
    return <DataError />;

  return (
    <>
      <Saved show={saved} text="Organization saved." />
      <CreateOrganization />
      <h2>Your organizations ({orgs.data.length})</h2>
      {orgs.data.map((o) => {
        const own = tournaments.data.filter((t) => t.organization_id === o.id);
        const admins = (people[orgIds.indexOf(o.id)]?.data ?? []) as Person[];
        const available = entitlements.data.filter(
          (e) => e.organization_id === o.id,
        ).length;
        const orgRequests = requests.data
          .filter((r) => r.organization_id === o.id)
          .slice(0, 10);
        return (
          <article key={o.id} className="account-tile">
            <h2>
              <Link href={"/organizations/" + o.slug}>{o.name}</Link>
            </h2>
            {o.bio && <p>{o.bio}</p>}
            <div className="grid3 staff-stats">
              <Stat label="Tournaments" value={own.length} />
              <Stat
                label="Approved registrations"
                value={
                  approved.data.filter(
                    (r) => r.tournaments.organization_id === o.id,
                  ).length
                }
              />
              <Stat
                label="Matches"
                value={
                  matches.data.filter(
                    (m) => m.tournaments.organization_id === o.id,
                  ).length
                }
              />
            </div>
            <details>
              <summary>Edit profile</summary>
              <AccountForm action="update-organization" label="Save profile">
                <Hidden name="from" value={from} />
                <Hidden name="org" value={o.id} />
                <Line name="name" label="Organization name" value={o.name} />
                <Bio value={o.bio} />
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
                    <Badge muted={r.status !== "approved"}>{r.status}</Badge>{" "}
                    · {pkt(r.created_at)}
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

            <h3>Tournaments ({own.length})</h3>
            {!own.length ? (
              <p>No tournaments yet.</p>
            ) : (
              <div className="roster">
                {own.map((t) => (
                  <p key={t.id}>
                    <Link href={"/tournament-admin?t=" + t.id}>{t.name}</Link>{" "}
                    · {t.status} ·{" "}
                    <Badge muted={!t.published}>
                      {t.published ? "Published" : "Private draft"}
                    </Badge>
                  </p>
                ))}
              </div>
            )}
            <div className="grid2 account-tools">
              <details>
                <summary>Create tournament</summary>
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
                {!own.length ? (
                  <p>Create a tournament first.</p>
                ) : (
                  <AccountForm action="tournament-staff" label="Save assignment">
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
                )}
              </details>
            </div>
          </article>
        );
      })}
    </>
  );
}
