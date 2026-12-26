// Public news and rankings pages for the live site. Row level security only
// returns published platform announcements and published ranking seasons.
import Link from "next/link";
import { mediaUrl } from "../../lib/media";
import { supabase } from "../../lib/supabase";

const pkt = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", {
    timeZone: "Asia/Karachi",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
const day = (date: string) =>
  new Date(date + "T00:00:00Z").toLocaleDateString("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  });

function Page({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="section">
      <div className="heading">
        <h1>{title}</h1>
      </div>
      {children}
    </section>
  );
}

function Unavailable() {
  return (
    <p role="alert">
      This page could not load right now. Please try again shortly.
    </p>
  );
}

function Paragraphs({ text }: { text: string }) {
  return (
    <>
      {text
        .split(/\n{2,}/)
        .map((block) => block.trim())
        .filter(Boolean)
        .map((block, i) => (
          <p key={i}>
            {block.split("\n").map((line, j) => (
              <span key={j}>
                {j > 0 && <br />}
                {line}
              </span>
            ))}
          </p>
        ))}
    </>
  );
}

type NewsItem = {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  published_at: string | null;
  created_at: string;
};

export async function LiveNews() {
  const client = await supabase();
  if (!client)
    return (
      <Page title="News">
        <p>Connect Supabase to see Legacy Esports news.</p>
      </Page>
    );
  const { data, error } = await client
    .from("announcements")
    .select("id,title,body,pinned,published_at,created_at")
    .eq("scope", "platform")
    .eq("published", true)
    .order("pinned", { ascending: false })
    .order("published_at", { ascending: false, nullsFirst: false })
    .limit(50)
    .returns<NewsItem[]>();
  return (
    <Page title="News">
      {error ? (
        <Unavailable />
      ) : !data.length ? (
        <p>No news has been published yet.</p>
      ) : (
        data.map((item) => (
          <article key={item.id} className="account-tile">
            <h2>{item.title}</h2>
            <p>
              <small>{pkt(item.published_at ?? item.created_at)}</small>{" "}
              {item.pinned && <span className="role-badge">Pinned</span>}
            </p>
            <Paragraphs text={item.body} />
          </article>
        ))
      )}
    </Page>
  );
}

type Season = {
  id: string;
  name: string;
  starts_on: string;
  ends_on: string | null;
  points_win: number;
  points_draw: number;
  points_loss: number;
  rules_version: number;
  status: string;
  computed_at: string | null;
};
type Standing = {
  squad_id: string;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  points: number;
  rank: number;
  squads: {
    name: string;
    tag: string;
    slug: string;
    logo_path: string | null;
  } | null;
};

export async function LiveRankings() {
  const client = await supabase();
  if (!client)
    return (
      <Page title="Rankings">
        <p>Connect Supabase to see Legacy Esports rankings.</p>
      </Page>
    );
  const seasons = await client
    .from("ranking_seasons")
    .select(
      "id,name,starts_on,ends_on,points_win,points_draw,points_loss,rules_version,status,computed_at",
    )
    .eq("published", true)
    .order("starts_on", { ascending: false })
    .limit(10)
    .returns<Season[]>();
  if (seasons.error)
    return (
      <Page title="Rankings">
        <Unavailable />
      </Page>
    );
  const season =
    seasons.data.find((s) => s.status === "active") ?? seasons.data[0];
  if (!season)
    return (
      <Page title="Rankings">
        <p>No ranking season has been published yet.</p>
      </Page>
    );
  const entries = await client
    .from("ranking_entries")
    .select(
      "squad_id,played,wins,draws,losses,points,rank,squads(name,tag,slug,logo_path)",
    )
    .eq("season_id", season.id)
    .order("rank")
    .limit(500)
    .returns<Standing[]>();
  return (
    <Page title="Rankings">
      <p>
        <strong>{season.name}</strong> · {day(season.starts_on)} to{" "}
        {season.ends_on ? day(season.ends_on) : "present"} · {season.points_win}{" "}
        points for a win, {season.points_draw} for a draw and{" "}
        {season.points_loss} for a loss (rules v{season.rules_version}). Only
        published results from published tournaments count.
        {season.computed_at && ` Updated ${pkt(season.computed_at)}.`}
      </p>
      {entries.error ? (
        <Unavailable />
      ) : !entries.data.length ? (
        <p>No standings have been published for this season yet.</p>
      ) : (
        <div className="table-wrap" role="region" aria-label={season.name + " standings"} tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Squad</th>
                <th>P</th>
                <th>W</th>
                <th>D</th>
                <th>L</th>
                <th>Pts</th>
              </tr>
            </thead>
            <tbody>
              {entries.data.map((e) => {
                const logo = mediaUrl(e.squads?.logo_path);
                return (
                  <tr key={e.squad_id}>
                    <td>{e.rank}</td>
                    <td>
                      {e.squads ? (
                        <Link href={"/squads/" + e.squads.slug}>
                          {logo && (
                            <img
                              src={logo}
                              alt=""
                              width={24}
                              height={24}
                              loading="lazy"
                            />
                          )}{" "}
                          {e.squads.name} ({e.squads.tag})
                        </Link>
                      ) : (
                        "Squad"
                      )}
                    </td>
                    <td>{e.played}</td>
                    <td>{e.wins}</td>
                    <td>{e.draws}</td>
                    <td>{e.losses}</td>
                    <td>{e.points}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Page>
  );
}
