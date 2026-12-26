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
  TournamentForm,
  type Person,
} from "./parts";
import { UploadForm } from "./upload";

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
type OrgMedia = { id: string; logo_path: string; banner_path: string };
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

function MediaSection({
  org,
  media,
}: {
  org: OrgRow;
  media: OrgMedia | undefined;
}) {
  const logo = mediaUrl(media?.logo_path);
  const banner = mediaUrl(media?.banner_path);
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
        <CreateOrganization />
        <p>You don&apos;t administer an organization yet.</p>
      </>
    );

  const [
    orgs,
    tournaments,
    entitlements,
    requests,
    people,
    media,
    announcements,
    analytics,
  ] = await Promise.all([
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
      Promise.all(
        orgIds.map((id) =>
          client.rpc("scope_people", { p_kind: "organization", p_id: id }),
        ),
      ),
      client
        .from("organizations")
        .select("id,logo_path,banner_path")
        .in("id", orgIds)
        .returns<OrgMedia[]>(),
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
  if (
    orgs.error ||
    tournaments.error ||
    entitlements.error ||
    requests.error ||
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
            <details>
              <summary>Edit profile</summary>
              <AccountForm action="update-organization" label="Save profile">
                <Hidden name="from" value={from} />
                <Hidden name="org" value={o.id} />
                <Line name="name" label="Organization name" value={o.name} />
                <Bio value={o.bio} />
              </AccountForm>
            </details>

            {media.error ? (
              <DataError />
            ) : (
              <MediaSection
                org={o}
                media={media.data.find((m) => m.id === o.id)}
              />
            )}

            <AnnouncementsSection
              org={o.id}
              items={posts}
              failed={!!announcements.error}
            />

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
