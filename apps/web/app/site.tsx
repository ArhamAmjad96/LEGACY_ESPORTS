"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useState, useEffect, useRef, createContext, useContext } from "react";
import {
  ArrowUpRight,
  ArrowRight,
  ChevronDown,
  Menu,
  X,
  Trophy,
  Radio,
  Users,
  Medal,
  Shield,
  Star,
  Crown,
  Award,
  Swords,
  Gamepad2,
} from "lucide-react";
import { statuses, slug } from "@legacy/shared";
import {
  squads,
  players,
  events,
  orgs,
  roles,
  articles,
  lists,
  titles,
  tabs,
  pathFor,
  date,
} from "./demo";
import { Hero } from "./hero";
import { SiteSearch } from "./search";
import type { AccountLink } from "../lib/roles";
const Today = createContext("");
function Brand({ full = false }: { full?: boolean }) {
  if (full)
    return (
      <Link href="/" className="brand brand-lockup">
        <img
          src="/logo.webp"
          alt="The Legacy Esports"
          width={1024}
          height={967}
          className="brand-full"
        />
      </Link>
    );
  return (
    <Link href="/" className="brand">
      <img
        src="/logo-mark.webp"
        alt=""
        width={452}
        height={512}
        className="brand-mark"
        aria-hidden
      />
      LEGACY ESPORTS
    </Link>
  );
}
function Nav({ account }: { account: AccountLink | null }) {
  const path = usePathname();
  const [menu, set] = useState("");
  const drawer = !!menu && menu !== "search";
  const ref = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const scroll = () => ref.current?.classList.toggle("small", scrollY > 70);
    const close = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) set("");
    };
    scroll();
    window.addEventListener("scroll", scroll, { passive: true });
    document.addEventListener("pointerdown", close);
    document.addEventListener("focusin", close);
    return () => {
      window.removeEventListener("scroll", scroll);
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("focusin", close);
    };
  }, []);
  const groups = {
    Community: ["achievements", "hall-of-fame", "news", "live", "community"],
    More: [
      "games",
      "sponsors",
      "merchandise",
      "about",
      "contact",
      "support",
      "faq",
    ],
  };
  return (
    <header
      ref={ref}
      onKeyDown={(e) => {
        if (drawer && e.key === "Tab" && innerWidth <= 1100) {
          const last =
            ref.current?.querySelector<HTMLAnchorElement>(".sign") ??
            ref.current?.querySelector<HTMLAnchorElement>(".host");
          if (e.shiftKey && document.activeElement === trigger.current) {
            e.preventDefault();
            last?.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            trigger.current?.focus();
          }
        }
        if (e.key === "Escape") {
          set("");
          trigger.current?.focus();
        }
      }}
    >
      <Brand />
      <SiteSearch
        open={menu === "search"}
        onOpen={() => set("search")}
        onClose={() => set("")}
      />
      <button
        ref={trigger}
        className="burger"
        aria-label="Toggle navigation"
        aria-expanded={drawer}
        onClick={() => set(drawer ? "" : "drawer")}
      >
        {drawer ? <X /> : <Menu />}
      </button>
      <nav
        className={drawer ? "open" : ""}
        onFocus={() => {
          if (menu === "search") set("");
        }}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("a")) set("");
        }}
      >
        {["", "tournaments"].map((k) => (
          <Link
            key={k}
            className={path.split("/")[1] === k ? "active" : ""}
            href={"/" + k}
          >
            {titles[k] || "Home"}
          </Link>
        ))}
        {Object.entries(groups).map(([k, items]) => (
          <div className="group" key={k}>
            <button
              aria-expanded={menu === k}
              onClick={() =>
                set(menu === k ? (innerWidth <= 1100 ? "drawer" : "") : k)
              }
            >
              {k}
              <ChevronDown size={14} />
            </button>
            <aside>
              {items.map((x) => (
                <Link
                  key={x}
                  className={path.split("/")[1] === x ? "active" : ""}
                  href={"/" + x}
                >
                  {titles[x]}
                  <ArrowUpRight size={15} />
                </Link>
              ))}
            </aside>
          </div>
        ))}
        <Link className="btn host" href="/host">
          Host Tournament <ArrowUpRight size={17} />
        </Link>
        {account && (
          <Link className="sign" href={account.href}>
            {account.label}
          </Link>
        )}
      </nav>
    </header>
  );
}
function Picture({ type = "s", i }: { type?: string; i: number }) {
  return (
    <img
      className={type}
      loading="lazy"
      alt={
        (type === "s" ? squads : type === "p" ? players : lists.tournaments)[
          i
        ] || ""
      }
      src={type === "s" ? "/crests/" + i + ".webp" : "/" + type + i + ".webp"}
    />
  );
}
const marqueeItems = [
  "Legacy Esports",
  "Compete. Organize. Build Your Legacy.",
  "Verified Competitive Squads",
  "Official Tournament Brackets",
  "Live Match Schedules & Standings",
  "Player & Squad Rankings",
  "Host Your Own Tournament",
  "Hall of Fame & Achievements",
];
function Marquee() {
  return (
    <div className="marquee" aria-label="Legacy Esports highlights">
      <div className="marquee-view">
        <div className="marquee-track">
          {[0, 1].map((copy) => (
            <div
              className="marquee-group"
              key={copy}
              aria-hidden={copy === 1 || undefined}
            >
              {marqueeItems.map((item) => (
                <span className="marquee-item" key={item}>
                  <span className="marquee-label">
                    {item === "Legacy Esports" && (
                      <img
                        src="/logo-mark.webp"
                        alt=""
                        width={452}
                        height={512}
                        className="marquee-mark"
                        aria-hidden
                      />
                    )}
                    <span>{item}</span>
                  </span>
                  <span className="marquee-sep" aria-hidden />
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
function Section({
  title,
  link,
  children,
}: {
  title: string;
  link?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="section">
      <div className="heading">
        <h2>{title}</h2>
        {link && (
          <Link href={"/" + link}>
            View all <ArrowRight size={18} />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}
function Filters({
  items,
  value,
  on,
}: {
  items: string[];
  value: string;
  on: (s: string) => void;
}) {
  return (
    <div className="filters">
      {items.map((s) => (
        <button aria-pressed={value === s} key={s} onClick={() => on(s)}>
          {s}
        </button>
      ))}
    </div>
  );
}
function Events({
  home = false,
  filter = "",
}: {
  home?: boolean;
  filter?: string;
}) {
  const [status, set] = useState("All"),
    [q, search] = useState("");
  const today = useContext(Today);
  const ids = events
    .map((_, i) => i)
    .filter((i) => {
      const e = events[i];
      return (
        (!filter || [e.game, e.org].includes(filter)) &&
        (status === "All" || status === e.status) &&
        e.name.toLowerCase().includes(q.toLowerCase())
      );
    });
  return (
    <>
      {!home && <Search on={search} />}
      <Filters value={status} items={["All", ...statuses]} on={set} />
      <div className="grid3">
        {ids.slice(0, home ? 3 : 10).map((i) => {
          const e = events[i];
          return (
            <Link key={i} className="event" href={pathFor(i)}>
              <div className="banner">
                <Picture type="b" i={i} />
                <span>{e.status}</span>
              </div>
              <div className="pad">
                <small>
                  {e.game} · {e.org}
                </small>
                <h3>{e.name}</h3>
                <p>
                  {e.status === statuses[0]
                    ? "Closes " + date(today, e.offset - 2)
                    : date(today, e.offset)}
                </p>
                <div className="meta">
                  <Trophy size={17} /> PKR {e.pool},000 <Users size={17} />
                  {e.slots}/16 <ArrowUpRight size={18} />
                </div>
              </div>
            </Link>
          );
        })}
      </div>
      {!ids.length && <p>No tournaments match these filters.</p>}
    </>
  );
}
function Search({ on, value }: { on: (s: string) => void; value?: string }) {
  return (
    <input
      type="search"
      aria-label="Search"
      placeholder="Search by name…"
      defaultValue={value}
      onChange={(e) => on(e.target.value)}
    />
  );
}
function Directory({
  kind,
  ids,
  q = "",
}: {
  kind: string;
  ids?: number[];
  q?: string;
}) {
  const [query, set] = useState(q);
  const names = lists[kind],
    filtered = (ids || names.map((_, i) => i)).filter((i) =>
      names[i].toLowerCase().includes(query.toLowerCase()),
    );
  return (
    <>
      {(q || names.length > 10) && !ids && <Search on={set} value={q} />}
      <div
        className={
          kind === "news" ? "grid3" : kind === "games" ? "grid2" : "directory"
        }
      >
        {filtered.map((i) => (
          <Link
            className={"tile " + kind}
            key={i}
            href={"/" + kind + "/" + slug(names[i])}
          >
            {kind === "players" ? (
              i < 25 ? (
                <Picture type="p" i={i} />
              ) : (
                <Picture i={i % 16} />
              )
            ) : kind === "organizations" ? (
              names[i] === "Legacy Esports" ? (
                <img
                  className="s org-logo"
                  loading="lazy"
                  alt={names[i]}
                  src="/logo-mark.webp"
                  width={452}
                  height={512}
                />
              ) : (
                <Shield />
              )
            ) : (
              <Picture
                type={kind === "squads" ? "s" : "b"}
                i={kind === "news" ? [9, 2, 4][i] : i}
              />
            )}
            <h3>{names[i]}</h3>
            {kind === "players" && <small>{squads[i % 16]}</small>}
          </Link>
        ))}
      </div>
      {!filtered.length && <p>No matches found.</p>}
    </>
  );
}
function Rankings({ home = false }: { home?: boolean }) {
  const [kind, set] = useState("Squads"),
    [q, search] = useState(""),
    [asc, sort] = useState(false);
  const names = kind === "Players" ? players : squads;
  const rows = names
    .map((_, rank) => ({ rank: rank + 1, i: rank % names.length }))
    .filter((r) => names[r.i].toLowerCase().includes(q.toLowerCase()));
  if (asc) rows.reverse();
  return (
    <>
      <Filters items={["Squads", "Players"]} value={kind} on={set} />
      {!home && <Search on={search} />}
      {!home && !q && (
        <div className="podium">
          {[1, 0, 2].map((i) => (
            <Link
              key={i}
              href={"/" + kind.toLowerCase() + "/" + slug(names[i])}
            >
              #{i + 1}
              <Picture type={names === players ? "p" : "s"} i={i} />
              <h3>{names[i]}</h3>
              {2500 - (i + 1) * 24} pts
            </Link>
          ))}
        </div>
      )}
      <div className="board">
        <button onClick={() => sort(!asc)}>
          Rank {asc ? "↑" : "↓"} · {kind} · Points
        </button>
        {rows.slice(0, home ? 5 : 80).map(({ i, rank }) => (
          <Link key={i} href={"/" + kind.toLowerCase() + "/" + slug(names[i])}>
            <b>#{rank}</b>
            <Picture
              type={names === players && i < 25 ? "p" : "s"}
              i={names === players && i < 25 ? i : i % 16}
            />
            {names[i]}
            <small>{rank % 2 ? "↑ 1" : "↓ 1"}</small>
            <b>{2500 - rank * 24} pts</b>
          </Link>
        ))}
        {!rows.length && <p>No matches found.</p>}
      </div>
    </>
  );
}

function Hall() {
  return (
    <div className="grid2 feature">
      <Picture type="b" i={4} />
      <div>
        <small>Legacy Invitational · Champions</small>
        <h2>Abyss</h2>
        <p>Grand final · 2–1 against Red Legion</p>
        <Link className="inline" href="/players/zain">
          <Picture type="p" i={0} />
          Tournament MVP · Zain <ArrowUpRight />
        </Link>
      </div>
    </div>
  );
}
function Sponsors() {
  return (
    <div className="partners">
      {["VOLTRA", "orbit", "ZENIQ", "Pulse", "AXIOM", "FUSE"].map((s, i) => {
        const Icon = [Star, Gamepad2, Shield, Radio, Swords, Crown][i];
        return (
          <h3 key={s}>
            <Icon />
            {s}
          </h3>
        );
      })}
    </div>
  );
}
function Live() {
  return (
    <div className="grid3">
      {[0, 1, 4].map((i, j) => (
        <Link className="tile news" key={i} href={pathFor(i) + "/schedule"}>
          <Picture type="b" i={[10, 12, 13][j]} />
          <small>
            {["Live preview", "Upcoming", "Replay preview"][j]} · Match schedule
          </small>
          <h3>{events[i].name}</h3>
        </Link>
      ))}
    </div>
  );
}
function Host() {
  return (
    <div className="grid2 feature">
      <div>
        <h3>From first sign-up to grand final</h3>
        <p>
          Create an organization, request hosting access and configure your MLBB
          tournament. Open registrations and manage every series in one place.
        </p>
        <Link className="btn" href="/host">
          Host a Tournament <ArrowUpRight />
        </Link>
      </div>
      <Picture type="b" i={12} />
    </div>
  );
}
function Community() {
  return (
    <>
      <p>
        Find squad updates on WhatsApp, highlights on Instagram and broadcasts
        on YouTube. Official links will appear here once confirmed.
      </p>
      <Link className="btn" href="/news">
        Community news <ArrowRight />
      </Link>
    </>
  );
}
function LiveHome() {
  const today = useContext(Today);
  return (
    <>
      <Hero today={today} />
      <Marquee />
      <Section title="Host a tournament">
        <Host />
      </Section>
      <Section title="Community">
        <Community />
      </Section>
    </>
  );
}
function Home() {
  const today = useContext(Today);
  return (
    <>
      <Hero today={today} />
      <Marquee />
      <Section title="Featured tournaments" link="tournaments">
        <Events home />
      </Section>
      <Section title="Top rankings" link="rankings">
        <Rankings home />
      </Section>
      <Section title="Host your own tournament">
        <Host />
      </Section>
      <Section title="Hall of Fame" link="hall-of-fame">
        <Hall />
      </Section>
      <Section title="Livestreams" link="live">
        <Live />
      </Section>
      <Section title="Latest news" link="news">
        <Directory kind="news" />
      </Section>
      <Section title="Our partners">
        <Sponsors />
      </Section>
      <Section title="Join the community">
        <Community />
      </Section>
    </>
  );
}
function Signup({ slots }: { slots: number }) {
  const [team, set] = useState(slots),
    [step, next] = useState(0);
  return (
    <div>
      {step === 0 ? (
        <button className="btn" onClick={() => next(1)}>
          Register squad <ArrowRight />
        </button>
      ) : step === 1 ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            next(2);
          }}
        >
          <h3>Roster preview</h3>
          <select
            aria-label="Eligible squad"
            value={team}
            onChange={(e) => set(+e.target.value)}
          >
            {squads.slice(slots).map((s, i) => (
              <option key={s} value={slots + i}>
                {s}
              </option>
            ))}
          </select>
          {roles.map((r, j) => (
            <label key={r}>
              <input required type="checkbox" key={team} /> {r} ·{" "}
              {players[team + 16 * j]}
            </label>
          ))}
          <label>
            <input required type="checkbox" /> I accept the tournament rules
          </label>
          <button className="btn">Review lineup</button>
        </form>
      ) : (
        <>
          <h3>{squads[team]} · Preview only</h3>
          <p>{roles.map((_, j) => players[team + 16 * j]).join(" · ")}</p>
          <p>No registration has been submitted.</p>
          <button className="btn" onClick={() => next(1)}>
            Edit lineup
          </button>
        </>
      )}
    </div>
  );
}
function Competition({ i, tab }: { i: number; tab: string }) {
  const e = events[i],
    done = e.status === statuses[3],
    active = done || e.status === statuses[2],
    today = useContext(Today);
  const [match, pick] = useState(0);
  const fixtures = [
    "Abyss vs Red Legion",
    "Frost Wolves vs Lionheart",
    "Grand final",
  ];
  const schedule = done
    ? [
        "Abyss vs Frost Wolves · 2–0",
        "Red Legion vs Lionheart · 2–1",
        "Abyss vs Red Legion · 2–1",
      ]
    : fixtures.map(
        (v, k) => v + " · " + (active && k === 0 ? "1–0" : 8 + k + " PM PKT"),
      );
  return (
    <>
      <div className="grid2 feature">
        <Picture type="b" i={i} />
        <div>
          <small>
            {e.status} · {e.org}
          </small>
          <h3>PKR {e.pool},000 prize pool</h3>
          <p>
            {date(today, e.offset)} · {e.slots}/16 squads · BO3
          </p>
          {e.status === statuses[0] && <Signup slots={e.slots} />}
        </div>
      </div>
      <div className="filters">
        {tabs.map((t) => (
          <Link
            key={t}
            aria-current={tab === slug(t) ? "page" : undefined}
            href={pathFor(i) + (t === "Overview" ? "" : "/" + slug(t))}
          >
            {t}
          </Link>
        ))}
      </div>
      {tab === "overview" ? (
        <p>
          Mobile Legends: Bang Bang · Pakistan · Single elimination. Five
          starters per squad.{" "}
          {e.status === statuses[0]
            ? "Registration closes " + date(today, e.offset - 2)
            : e.status}
        </p>
      ) : tab === "participants" ? (
        <Directory
          kind="squads"
          ids={squads.slice(0, e.slots).map((_, i) => i)}
        />
      ) : tab === "rules" ? (
        <p>
          Check in 30 minutes before your series. Five confirmed players must
          join the lobby. The first squad to win two games advances. Report
          disputes to the assigned referee before leaving.
        </p>
      ) : tab === "sponsors" ? (
        <Sponsors />
      ) : tab === "schedule" || tab === "brackets" ? (
        <>
          <h3>Final four · {date(today, e.offset)}</h3>
          <div className={tab === "brackets" ? "bracket tree" : "bracket"}>
            {schedule.map((s, j) => (
              <button
                className="btn"
                key={s}
                aria-pressed={match === j}
                onClick={() => pick(j)}
              >
                {active ? s : "TBD · " + (8 + j) + " PM PKT"}
              </button>
            ))}
          </div>
          <p>
            {fixtures[match] === "Grand final"
              ? "Final"
              : "Semifinal " + (match + 1)}{" "}
            · Best of three · {active ? schedule[match] : "Pairings pending"}
          </p>
        </>
      ) : !done ? (
        <p>Official {tab} will appear after result verification.</p>
      ) : tab === "statistics" ? (
        <p>MVP · Zain · 12 kills / 3 deaths / 9 assists · 7.0 KDA</p>
      ) : tab === "standings" ? (
        <p>1. Abyss · 2. Red Legion · 3. Frost Wolves and Lionheart</p>
      ) : (
        schedule.map((s) => <p key={s}>{s}</p>)
      )}
    </>
  );
}
function Form({ kind }: { kind: string }) {
  const [checked, set] = useState(false);
  const password = ["login", "register"].includes(kind);
  return (
    <div className="grid2 feature">
      <Picture type="b" i={9} />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          set(true);
        }}
        onChange={() => set(false)}
      >
        <small>Demo only · Use fictional details</small>
        <label>
          Email
          <input required type="email" placeholder="player@example.com" />
        </label>
        {password ? (
          <label>
            Password
            <input
              type="password"
              required
              minLength={8}
              placeholder="At least 8 characters"
            />
          </label>
        ) : (
          kind !== "recovery" && (
            <label>
              {kind === "host" ? "Organization and event" : "Message"}
              <textarea required minLength={5} />
            </label>
          )
        )}
        <button className="btn">Preview {titles[kind].toLowerCase()}</button>
        {checked && (
          <p role="status">
            Fields validated locally. Nothing was saved or sent.
          </p>
        )}
        {password && (
          <Link href={kind === "login" ? "/register" : "/login"}>
            {kind === "login" ? "Create account" : "Sign in"}
          </Link>
        )}
        {kind === "login" && <Link href="/recovery">Forgot password?</Link>}
      </form>
    </div>
  );
}

function Content({
  kind,
  id,
  tab,
}: {
  kind: string;
  id?: string;
  tab?: string;
}) {
  const q = useSearchParams().get("q") ?? "";
  const i = lists[kind]?.findIndex((s) => slug(s) === id) ?? -1;
  if (id && i < 0) return <Link href="/">Page unavailable · Return home</Link>;
  if (kind === "tournaments")
    return id ? <Competition i={i} tab={tab || "overview"} /> : <Events />;
  if (kind === "games")
    return (
      <>
        <Picture type="b" i={15} />
        <p>5v5 · {roles.join(" · ")}</p>
        <Events />
      </>
    );
  if (lists[kind] && !id) return <Directory key={q} kind={kind} q={q} />;
  if (kind === "organizations")
    return (
      <>
        {orgs[i] === "Legacy Esports" && (
          <div className="profile org-profile">
            <img
              src="/logo.webp"
              alt="The Legacy Esports"
              width={1024}
              height={967}
              className="brand-showcase"
            />
            <div>
              <h3>Official MLBB organizer · Pakistan</h3>
              <p>
                Verified Mobile Legends: Bang Bang tournaments hosted by Legacy
                Esports.
              </p>
            </div>
          </div>
        )}
        <Events filter={orgs[i]} />
      </>
    );
  if (kind === "squads")
    return (
      <>
        <div className="profile">
          <Picture i={i} />
          <h3>Pakistan · Rank #{i + 1}</h3>
        </div>
        <h3>Active roster</h3>
        <Directory kind="players" ids={roles.map((_, j) => i + 16 * j)} />
        <Link href={pathFor(0)}>Doom Ascension S1 · View tournament →</Link>
      </>
    );
  if (kind === "players")
    return (
      <div className="profile">
        <Picture type={i < 25 ? "p" : "s"} i={i < 25 ? i : i % 16} />
        <div>
          <h3>{roles[Math.floor(i / 16)]} · Pakistan</h3>
          <p>
            Rank #{i + 1} · {2500 - 24 * (i + 1)} points
          </p>
          <Link className="btn" href={"/squads/" + slug(squads[i % 16])}>
            {squads[i % 16]} <ArrowRight />
          </Link>
        </div>
      </div>
    );
  if (kind === "news")
    return (
      <article>
        <Picture type="b" i={[9, 2, 4][i]} />
        <p>{articles[i]}</p>
        <Link href={pathFor([0, 2, 4][i])}>View tournament →</Link>
      </article>
    );
  if (kind === "rankings") return <Rankings />;
  if (kind === "hall-of-fame") return <Hall />;
  if (kind === "achievements")
    return (
      <div className="directory">
        {[
          "Champion",
          "Runner-up",
          "Third place",
          "MVP",
          "Most kills",
          "Finalist",
          "Special recognition",
        ].map((s, i) => {
          const Icon = [Crown, Trophy, Medal, Star, Swords, Shield, Award][i];
          return (
            <div className="tile badge" key={s}>
              <Icon size={60} />
              <h3>{s}</h3>
            </div>
          );
        })}
      </div>
    );
  if (kind === "sponsors") return <Sponsors />;
  if (kind === "live")
    return (
      <>
        <p>Broadcast previews only. Select a tournament for match times.</p>
        <Live />
      </>
    );
  if (kind === "community") return <Community />;
  if (kind === "merchandise")
    return (
      <div className="grid2 feature">
        <Picture type="b" i={11} />
        <h2>Coming soon</h2>
      </div>
    );
  if (kind === "about")
    return (
      <div className="grid2 feature about-brand">
        <div className="brand-panel">
          <img
            src="/logo.webp"
            alt="The Legacy Esports"
            width={1024}
            height={967}
            className="brand-showcase"
          />
        </div>
        <div>
          <h3>Compete. Organize. Build your legacy.</h3>
          <p>
            Legacy Esports brings Pakistan’s Mobile Legends: Bang Bang players,
            squads and tournament organizers together.
          </p>
        </div>
      </div>
    );
  if (kind === "faq")
    return (
      <>
        <details>
          <summary>How do I enter?</summary>Select an open tournament and
          preview your five-player roster.
        </details>
        <details>
          <summary>How do I host?</summary>Apply as an organization. Each
          approved request grants one tournament.
        </details>
      </>
    );
  if (["terms", "privacy"].includes(kind))
    return (
      <p>
        Draft pending review. This local preview uses fictional participants. Do
        not enter personal information.
      </p>
    );
  return (
    <>
      {kind === "host" && (
        <p>
          One approved hosting request grants your organization one MLBB
          tournament.
        </p>
      )}
      <Form kind={kind} />
    </>
  );
}
export default function Site({
  today,
  account = null,
  demo = true,
  children,
}: {
  today: string;
  account?: AccountLink | null;
  demo?: boolean;
  children?: React.ReactNode;
}) {
  const path = usePathname(),
    [, kind, id, tab] = path.split("/");
  useEffect(() => {
    if (
      !matchMedia("(pointer:fine) and (prefers-reduced-motion:no-preference)")
        .matches
    )
      return;
    let cancelled = false,
      stop: undefined | (() => void);
    import("lenis").then(({ default: Lenis }) => {
      if (cancelled) return;
      const l = new Lenis({
        autoRaf: true,
        anchors: true,
        lerp: 0.09,
        allowNestedScroll: true,
        stopInertiaOnNavigate: true,
      });
      stop = () => l.destroy();
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, []);
  const title = lists[kind]?.find((s) => slug(s) === id) || titles[kind];
  return (
    <Today.Provider value={today}>
      <Nav account={account} />
      <main>
        {children ??
          (!kind ? (
            demo ? (
              <Home />
            ) : (
              <LiveHome />
            )
          ) : title ? (
            <Section title={title}>
              <Content kind={kind} id={id} tab={tab} />
            </Section>
          ) : (
            <Section title="Page unavailable">
              <Link className="btn" href="/">
                Return home
              </Link>
            </Section>
          ))}
      </main>
      <footer>
        <Brand full />
        {[
          "about",
          "host",
          "community",
          "contact",
          "support",
          "terms",
          "privacy",
        ].map((k) => (
          <Link key={k} href={"/" + k}>
            {titles[k]}
          </Link>
        ))}
        <Link href={account ? account.href : "/login"}>
          {account ? account.label : "Sign in"}
        </Link>
        <small>© Legacy Esports</small>
      </footer>
      {demo && !children && <span className="demo">Demo</span>}
    </Today.Provider>
  );
}
