import type { NextRequest } from "next/server";
import { slug } from "@legacy/shared";
import { supabase } from "../../lib/supabase";
import { events, orgs, players, roles, squads } from "../demo";

export type Result = { name: string; id: string; note: string; image?: string };
export type Group = { kind: string; items: Result[]; more: boolean };

const limit = 5;
const crest = (i: number) => "/crests/" + (i % squads.length) + ".webp";
const fixtures: Record<string, Result[]> = {
  squads: squads.map((name, i) => ({
    name,
    id: slug(name),
    note: "Rank #" + (i + 1),
    image: crest(i),
  })),
  organizations: orgs.map((name) => {
    const hosted = events.filter((e) => e.org === name).length;
    return {
      name,
      id: slug(name),
      note: hosted + (hosted === 1 ? " tournament" : " tournaments"),
      ...(name === "Legacy Esports" ? { image: "/logo-mark.webp" } : {}),
    };
  }),
  players: players.map((name, i) => ({
    name,
    id: slug(name),
    note: roles[Math.floor(i / 16)] + " · " + squads[i % squads.length],
    image: i < 25 ? "/p" + i + ".webp" : crest(i),
  })),
};
// PostgREST aliases give every table the same shape.
const tables: Record<string, { from: string; name: string; columns: string }> =
  {
    squads: { from: "squads", name: "name", columns: "name,id:slug,note:tag" },
    organizations: {
      from: "organizations",
      name: "name",
      columns: "name,id:slug",
    },
    players: {
      from: "player_profiles",
      name: "display_name",
      columns: "name:display_name,id:handle,note:role",
    },
  };

const cacheHeaders = {
  "Cache-Control": "public, s-maxage=10, stale-while-revalidate=30",
};

export async function GET(request: NextRequest) {
  const term = (request.nextUrl.searchParams.get("q") ?? "")
    .replace(/[%_*\\]/g, "")
    .trim()
    .slice(0, 50)
    .toLowerCase();
  if (!term) return Response.json([], { headers: cacheHeaders });

  // Same rule as the directory pages: real records once Supabase is set up.
  const client = await supabase();
  if (!client && process.env.LEGACY_DEMO === "0")
    return Response.json([], { headers: cacheHeaders });
  try {
    const groups = await Promise.all(
      Object.entries(tables).map(async ([kind, table]): Promise<Group> => {
        let found: Result[];
        if (client) {
          const { data, error } = await client
            .from(table.from)
            .select(table.columns)
            .ilike(table.name, "%" + term + "%")
            .order(table.name)
            .limit(limit + 1)
            .returns<Result[]>();
          if (error) throw error;
          found = data;
        } else {
          const starts = (r: Result) => r.name.toLowerCase().startsWith(term);
          found = fixtures[kind]
            .filter((r) => r.name.toLowerCase().includes(term))
            .sort((a, b) => +starts(b) - +starts(a));
        }
        return {
          kind,
          items: found.slice(0, limit),
          more: found.length > limit,
        };
      }),
    );
    return Response.json(
      groups.filter((group) => group.items.length),
      { headers: cacheHeaders },
    );
  } catch {
    return Response.json({ error: "Search unavailable" }, { status: 503 });
  }
}
