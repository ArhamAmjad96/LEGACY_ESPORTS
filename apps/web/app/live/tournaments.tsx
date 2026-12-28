// Public tournament pages for the live site. Visitors read only published
// tournaments; every query below also filters to published data explicitly so
// signed-in managers never see their drafts here.
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Shield } from "lucide-react";
import { mediaUrl } from "../../lib/media";
import { supabase } from "../../lib/supabase";
import { WorkspaceSkeleton } from "../account/parts";

export type Standing = {
  group_label: string;
  squad_id: string;
  squad_name: string;
  squad_tag: string;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  score_for: number;
  score_against: number;
  points: number;
  position: number;
};
export type StageMatch = {
  id: string;
  round: string;
  stage: string;
  group_label: string | null;
  bracket_round: number | null;
  bracket_position: number | null;
  best_of: number;
  scheduled_at: string | null;
  status: string;
  squad_a: string | null;
  squad_b: string | null;
  score_a: number | null;
  score_b: number | null;
  result_published: boolean;
  winner: string | null;
};
type PublicTournament = {
  id: string;
  slug: string;
  name: string;
  game: string;
  status: string;
  prize_pool: string;
  max_squads: number;
  starts_on: string | null;
  description: string;
  banner_path: string;
  organizations: { name: string; slug: string } | null;
};
type SquadInfo = {
  id: string;
  name: string;
  slug: string;
  tag: string;
  logo_path: string;
};
type Announcement = {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  published_at: string | null;
  created_at: string;
};

export const stageMatchColumns =
  "id,round,stage,group_label,bracket_round,bracket_position,best_of,scheduled_at,status,squad_a,squad_b,score_a,score_b,result_published,winner";

/** A time in Pakistan time, or a plain note when no time is set. */
export const pkt = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("en-GB", {
        timeZone: "Asia/Karachi",
        dateStyle: "medium",
        timeStyle: "short",
      }) + " PKT"
    : "Time to be announced";

const day = (date: string | null) =>
  date
    ? new Date(date + "T00:00:00Z").toLocaleDateString("en-GB", {
        timeZone: "UTC",
        dateStyle: "medium",
      })
    : "To be announced";

/** Group standings, one board per group, in the order the database ranks them. */
export function Standings({ rows }: { rows: Standing[] }) {
  if (!rows.length) return <p>No group stage yet.</p>;
  const groups = [...new Set(rows.map((r) => r.group_label))].sort();
  return (
    <div className="grid2 account-tools">
      {groups.map((g) => (
        <div key={g}>
          <h3>Group {g}</h3>
          <div className="board">
            <p>Position · Squad · Played, won, drawn, lost · Difference · Points</p>
            {rows
              .filter((r) => r.group_label === g)
              .sort((a, b) => a.position - b.position)
              .map((r) => {
                const diff = r.score_for - r.score_against;
                return (
                  <p key={r.squad_id}>
                    <b>#{r.position}</b> {r.squad_name} [{r.squad_tag}] ·{" "}
                    {r.played} P · {r.wins} W · {r.draws} D · {r.losses} L ·{" "}
                    {diff > 0 ? "+" + diff : diff} · <b>{r.points} pts</b>
                  </p>
                );
              })}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Describes one match line: squads (or TBD), score or bye, and the winner. */
export function matchLine(
  m: StageMatch,
  name: (id: string | null) => string,
) {
  if (m.status === "bye") {
    const through = m.winner ?? m.squad_a ?? m.squad_b;
    return `${name(through)} advances (bye)`;
  }
  const a = name(m.squad_a);
  const b = name(m.squad_b);
  if (m.result_published && m.score_a !== null && m.score_b !== null) {
    const won = m.winner ? ` · ${name(m.winner)} wins` : " · Draw";
    return `${a} ${m.score_a}–${m.score_b} ${b}${won}`;
  }
  return `${a} vs ${b}`;
}

/** Single elimination bracket, one board per round. */
export function BracketView({
  matches,
  name,
}: {
  matches: StageMatch[];
  name: (id: string | null) => string;
}) {
  const bracket = matches.filter((m) => m.stage === "bracket");
  if (!bracket.length) return <p>No bracket yet.</p>;
  const rounds = [
    ...new Set(bracket.map((m) => m.bracket_round ?? 0)),
  ].sort((a, b) => a - b);
  return (
    <div className="grid3 account-tools">
      {rounds.map((r) => {
        const list = bracket
          .filter((m) => (m.bracket_round ?? 0) === r)
          .sort((a, b) => (a.bracket_position ?? 0) - (b.bracket_position ?? 0));
        return (
          <div key={r}>
            <h3>{list[0].round}</h3>
            <div className="board">
              {list.map((m) => (
                <p key={m.id}>
                  {matchLine(m, name)}
                  <br />
                  <small>
                    Best of {m.best_of}
                    {m.status === "bye" ? "" : " · " + pkt(m.scheduled_at)}
                  </small>
                </p>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const tabs = [
  ["overview", "Overview"],
  ["participants", "Participants"],
  ["groups", "Groups"],
  ["bracket", "Bracket"],
  ["schedule", "Schedule"],
  ["announcements", "Announcements"],
] as const;
type Tab = (typeof tabs)[number][0];

function Page({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="section">
      <div className="heading">
        <h1>{title}</h1>
      </div>
      {children}
    </section>
  );
}

function LoadError() {
  return (
    <p role="alert">
      Could not load tournament data right now. Please try again shortly.
    </p>
  );
}

export async function LiveTournaments({
  slug,
  tab,
}: {
  slug?: string;
  tab?: string;
}) {
  const client = await supabase();
  if (!client)
    return (
      <Page title="Tournaments">
        <p>Published tournaments will appear here when available.</p>
      </Page>
    );

  if (!slug) {
    const { data, error } = await client
      .from("tournaments")
      .select(
        "id,slug,name,game,status,prize_pool,max_squads,starts_on,description,banner_path,organizations(name,slug)",
      )
      .eq("published", true)
      .order("starts_on", { ascending: true, nullsFirst: false })
      .limit(60)
      .returns<PublicTournament[]>();
    return (
      <Page title="Tournaments">
        {error ? (
          <LoadError />
        ) : !data.length ? (
          <p>No tournaments are published yet.</p>
        ) : (
          <div className="grid3">
            {data.map((t) => {
              const banner = mediaUrl(t.banner_path);
              return (
                <Link key={t.id} className="event" href={"/tournaments/" + t.slug}>
                  {banner && (
                    <div className="banner">
                      <img className="b" src={banner} alt="" loading="lazy" />
                      <span>{t.status}</span>
                    </div>
                  )}
                  <div className="pad">
                    <small>
                      {t.game}
                      {t.organizations ? " · " + t.organizations.name : ""}
                      {banner ? "" : " · " + t.status}
                    </small>
                    <h3>{t.name}</h3>
                    <p>
                      {day(t.starts_on)} · Up to {t.max_squads} squads
                      {t.prize_pool ? " · " + t.prize_pool : ""}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </Page>
    );
  }

  const current = (tab ?? "overview") as Tab;
  if (!tabs.some(([key]) => key === current)) notFound();

  const { data: t, error } = await client
    .from("tournaments")
    .select(
      "id,slug,name,game,status,prize_pool,max_squads,starts_on,description,banner_path,organizations(name,slug)",
    )
    .eq("slug", slug)
    .eq("published", true)
    .maybeSingle<PublicTournament>();
  if (error)
    return (
      <Page title="Tournaments">
        <LoadError />
      </Page>
    );
  if (!t) notFound();
  const banner = mediaUrl(t.banner_path);

  return (
    <Page title={t.name}>
      {banner && <img className="b" src={banner} alt={t.name + " banner"} />}
      <p>
        {t.game} · {t.status}
        {t.organizations ? (
          <>
            {" · "}
            <Link href={"/organizations/" + t.organizations.slug}>
              {t.organizations.name}
            </Link>
          </>
        ) : (
          " · Legacy Esports"
        )}
      </p>
      <div className="filters">
        {tabs.map(([key, label]) => (
          <Link
            key={key}
            aria-current={current === key ? "page" : undefined}
            href={
              "/tournaments/" + t.slug + (key === "overview" ? "" : "/" + key)
            }
          >
            {label}
          </Link>
        ))}
      </div>
      <Suspense fallback={<WorkspaceSkeleton />}>
        <TabContent client={client} tournament={t} tab={current} />
      </Suspense>
    </Page>
  );
}

type Client = NonNullable<Awaited<ReturnType<typeof supabase>>>;

async function squadNames(client: Client, ids: (string | null)[]) {
  const wanted = [...new Set(ids.filter((x): x is string => !!x))];
  if (!wanted.length) return { error: null, name: () => "TBD" };
  const { data, error } = await client
    .from("squads")
    .select("id,name,slug,tag,logo_path")
    .in("id", wanted)
    .returns<SquadInfo[]>();
  const byId = new Map(data?.map((x) => [x.id, x]) ?? []);
  const name = (id: string | null) => {
    if (!id) return "TBD";
    const s = byId.get(id);
    return s ? `${s.name} [${s.tag}]` : "Squad";
  };
  return { error, name };
}

async function TabContent({
  client,
  tournament: t,
  tab,
}: {
  client: Client;
  tournament: PublicTournament;
  tab: Tab;
}) {
  if (tab === "overview") {
    const { count } = await client
      .from("tournament_registrations")
      .select("id", { count: "exact", head: true })
      .eq("tournament_id", t.id)
      .eq("status", "approved");
    return (
      <>
        <div className="grid3 staff-stats">
          <div className="account-tile">
            <small>Status</small>
            <h3>{t.status}</h3>
          </div>
          <div className="account-tile">
            <small>Starts</small>
            <h3>{day(t.starts_on)}</h3>
          </div>
          <div className="account-tile">
            <small>Squads</small>
            <h3>
              {count ?? 0}/{t.max_squads}
            </h3>
          </div>
        </div>
        {t.prize_pool && <p>Prize pool · {t.prize_pool}</p>}
        {t.description ? (
          <p>{t.description}</p>
        ) : (
          <p>The organizer has not added a description yet.</p>
        )}
      </>
    );
  }

  if (tab === "participants") {
    const { data, error } = await client
      .from("tournament_registrations")
      .select("id,squads(id,name,slug,tag,logo_path)")
      .eq("tournament_id", t.id)
      .eq("status", "approved")
      .order("created_at")
      .returns<{ id: string; squads: SquadInfo | null }[]>();
    if (error) return <LoadError />;
    const squads = data.flatMap((r) => (r.squads ? [r.squads] : []));
    if (!squads.length) return <p>No squads have been approved yet.</p>;
    return (
      <div className="directory">
        {squads.map((s) => {
          const logo = mediaUrl(s.logo_path);
          return (
            <Link key={s.id} className="tile squads" href={"/squads/" + s.slug}>
              {logo ? (
                <img className="s" src={logo} alt="" loading="lazy" />
              ) : (
                <Shield aria-hidden />
              )}
              <h3>{s.name}</h3>
              <small>{s.tag}</small>
            </Link>
          );
        })}
      </div>
    );
  }

  if (tab === "groups") {
    const { data, error } = await client.rpc("group_standings", {
      p_tournament: t.id,
    });
    if (error) return <LoadError />;
    return (
      <>
        <p>Groups score 3 points for a win, 1 for a draw and 0 for a loss.</p>
        <Standings rows={(data ?? []) as Standing[]} />
      </>
    );
  }

  if (tab === "announcements") {
    const { data, error } = await client
      .from("announcements")
      .select("id,title,body,pinned,published_at,created_at")
      .eq("tournament_id", t.id)
      .eq("scope", "tournament")
      .eq("published", true)
      .order("pinned", { ascending: false })
      .order("published_at", { ascending: false, nullsFirst: false })
      .returns<Announcement[]>();
    if (error) return <LoadError />;
    if (!data.length) return <p>No announcements yet.</p>;
    return (
      <div className="staff-list">
        {data.map((a) => (
          <article key={a.id} className="account-tile">
            <small>
              {a.pinned ? "Pinned · " : ""}
              {pkt(a.published_at ?? a.created_at)}
            </small>
            <h3>{a.title}</h3>
            {a.body.split(/\n{2,}/).map((part, i) => (
              <p key={i}>{part}</p>
            ))}
          </article>
        ))}
      </div>
    );
  }

  // Bracket and schedule both list matches.
  let query = client
    .from("matches")
    .select(stageMatchColumns)
    .eq("tournament_id", t.id);
  if (tab === "bracket") query = query.eq("stage", "bracket");
  const { data: matches, error } = await query
    .order("scheduled_at", { ascending: true, nullsFirst: false })
    .order("bracket_round", { ascending: true, nullsFirst: true })
    .order("bracket_position", { ascending: true, nullsFirst: true })
    .returns<StageMatch[]>();
  if (error) return <LoadError />;
  const names = await squadNames(
    client,
    matches.flatMap((m) => [m.squad_a, m.squad_b, m.winner]),
  );
  if (names.error) return <LoadError />;

  if (tab === "bracket") return <BracketView matches={matches} name={names.name} />;

  const scheduled = matches.filter((m) => m.status !== "bye");
  if (!scheduled.length) return <p>No matches scheduled yet.</p>;
  return (
    <div className="board">
      {scheduled.map((m) => (
        <p key={m.id}>
          <b>{m.round}</b> · {matchLine(m, names.name)}
          <br />
          <small>
            {pkt(m.scheduled_at)} · Best of {m.best_of}
            {m.status === "cancelled" ? " · Cancelled" : ""}
          </small>
        </p>
      ))}
    </div>
  );
}
