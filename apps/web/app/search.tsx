"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Medal, Search, Shield, User, Users } from "lucide-react";
import type { Group } from "./search/route";

const kinds: Record<string, { label: string; Icon: typeof User }> = {
  squads: { label: "Teams", Icon: Users },
  organizations: { label: "Clubs", Icon: Shield },
  players: { label: "Players", Icon: User },
};
// Pages the search leads to. Rankings has no records of its own to match.
const pages = [
  ...Object.entries(kinds).map(([kind, { label, Icon }]) => ({
    kind,
    label,
    Icon,
    text: "Browse all " + label.toLowerCase(),
  })),
  { kind: "rankings", label: "Rankings", Icon: Medal, text: "View rankings" },
];
function PageRow({ kind, Icon, text }: (typeof pages)[number]) {
  return (
    <Link className="search-row" href={"/" + kind}>
      <Icon size={18} />
      {text}
      <ArrowRight size={16} />
    </Link>
  );
}
const CACHE_LIMIT = 50;
const searchCache = new Map<string, Group[]>();

function getCached(term: string): Group[] | undefined {
  const key = term.toLowerCase();
  const hit = searchCache.get(key);
  if (hit !== undefined) {
    searchCache.delete(key);
    searchCache.set(key, hit);
  }
  return hit;
}

function setCached(term: string, groups: Group[]) {
  const key = term.toLowerCase();
  searchCache.delete(key);
  searchCache.set(key, groups);
  if (searchCache.size > CACHE_LIMIT) {
    const oldest = searchCache.keys().next().value;
    if (oldest !== undefined) searchCache.delete(oldest);
  }
}

async function lookup(term: string, signal?: AbortSignal): Promise<Group[]> {
  const cached = getCached(term);
  if (cached !== undefined) return cached;
  const response = await fetch("/search?q=" + encodeURIComponent(term), {
    signal,
  });
  if (!response.ok) throw new Error("Search unavailable");
  const data: Group[] = await response.json();
  setCached(term, data);
  return data;
}
function Match({ name, term }: { name: string; term: string }) {
  const at = name.toLowerCase().indexOf(term.toLowerCase());
  if (at < 0) return name;
  return (
    <>
      {name.slice(0, at)}
      <mark>{name.slice(at, at + term.length)}</mark>
      {name.slice(at + term.length)}
    </>
  );
}

export function SiteSearch({
  open,
  onOpen,
  onClose,
}: {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const [query, set] = useState("");
  const [found, show] = useState<{ term: string; groups: Group[] | null }>();
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const term = query.trim();
  const cached = term ? searchCache.get(term.toLowerCase()) : undefined;
  const groups = term
    ? (cached ??
      (found?.groups === null && found.term !== term
        ? undefined
        : found?.groups))
    : undefined;
  const shownTerm = cached !== undefined ? term : (found?.term ?? term);
  // Typing a page's name, such as "rankings", offers the page itself.
  const named =
    term.length < 2
      ? []
      : pages.filter(({ kind, label }) =>
          [kind, label.toLowerCase()].some((name) =>
            name.startsWith(term.toLowerCase()),
          ),
        );
  const count = groups?.reduce(
    (sum, group) => sum + group.items.length,
    named.length,
  );

  useEffect(() => {
    if (!term) return;
    const hit = getCached(term);
    if (hit !== undefined) return;
    const request = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const result = await lookup(term, request.signal);
        if (!request.signal.aborted) show({ term, groups: result });
      } catch {
        if (!request.signal.aborted) show({ term, groups: null });
      }
    }, 120);
    return () => {
      clearTimeout(timer);
      request.abort();
    };
  }, [term]);

  return (
    <div
      ref={box}
      role="search"
      className={open ? "site-search open" : "site-search"}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.stopPropagation();
          // Chrome would clear the field, which counts as typing and reopens this.
          e.preventDefault();
          // The narrow layout hides the field again, so focus its button there.
          (button.current?.offsetParent ? button : input).current?.focus();
          onClose();
        }
        if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
        const stops = [
          ...box.current!.querySelectorAll<HTMLElement>(
            ".search-field input, .search-results a",
          ),
        ];
        const at = stops.indexOf(document.activeElement as HTMLElement);
        e.preventDefault();
        onOpen();
        stops[at + (e.key === "ArrowDown" ? 1 : -1)]?.focus();
      }}
    >
      <button
        ref={button}
        className="search-open"
        aria-label="Search teams, clubs, players and rankings"
        aria-expanded={open}
        onClick={() => {
          if (open) return onClose();
          onOpen();
          requestAnimationFrame(() => input.current?.focus());
        }}
      >
        <Search />
      </button>
      <div className="search-panel">
        <form
          className="search-field"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!term) return;
            const ready =
              cached ??
              (found?.term === term
                ? found.groups
                : await lookup(term).catch(() => null));
            const first = ready?.[0];
            if (!first && !named.length) return;
            onClose();
            router.push(
              first
                ? "/" + first.kind + "/" + first.items[0].id
                : "/" + named[0].kind,
            );
          }}
        >
          <Search size={17} aria-hidden />
          <input
            ref={input}
            type="search"
            aria-label="Search teams, clubs, players and rankings"
            placeholder="Search"
            autoComplete="off"
            maxLength={50}
            value={query}
            onFocus={onOpen}
            onClick={onOpen}
            onChange={(e) => {
              set(e.target.value);
              onOpen();
            }}
          />
        </form>
        <div
          className="search-results"
          onClick={(e) => {
            if ((e.target as HTMLElement).closest("a")) onClose();
          }}
        >
          {!term ? (
            pages.map((page) => <PageRow key={page.kind} {...page} />)
          ) : groups === null ? (
            <p>Search is unavailable right now. Try again shortly.</p>
          ) : !groups ? (
            <p>Searching…</p>
          ) : !groups.length && !named.length ? (
            <p>No teams, clubs or players match “{shownTerm}”.</p>
          ) : (
            <>
              {named.map((page) => (
                <PageRow key={page.kind} {...page} />
              ))}
              {groups.map(({ kind, items, more }) => {
                const { label, Icon } = kinds[kind];
                return (
                  <section key={kind} aria-label={label}>
                    <div className="search-group">
                      <b>{label}</b>
                      {more && (
                        <Link
                          href={
                            "/" + kind + "?q=" + encodeURIComponent(shownTerm)
                          }
                        >
                          See all
                        </Link>
                      )}
                    </div>
                    {items.map((item) => (
                      <Link
                        key={item.id}
                        className="search-row"
                        href={"/" + kind + "/" + item.id}
                      >
                        {item.image ? (
                          <img
                            src={item.image}
                            alt=""
                            className={
                              item.image.includes("logo")
                                ? "search-logo"
                                : undefined
                            }
                          />
                        ) : (
                          <span className="search-icon">
                            <Icon size={18} />
                          </span>
                        )}
                        <span>
                          <Match name={item.name} term={shownTerm} />
                          {item.note && <small>{item.note}</small>}
                        </span>
                      </Link>
                    ))}
                  </section>
                );
              })}
            </>
          )}
        </div>
      </div>
      <p role="status" className="sr-only">
        {open && count !== undefined && count + " results"}
      </p>
    </div>
  );
}
