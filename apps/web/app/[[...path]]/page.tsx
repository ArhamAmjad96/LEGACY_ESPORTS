import { Suspense } from "react";
import Site from "../site";
import { WorkspaceSkeleton } from "../account/parts";
import { AccountView, PublicDirectory, accountSections } from "../account/views";
import { dashboardLink, getRequestAccess } from "../../lib/access";
import { supabaseConfig } from "../../lib/supabase-config";
import { LiveNews, LiveRankings } from "../live/platform";
import { LiveTournaments } from "../live/tournaments";

export const dynamic = "force-dynamic";

const directories = new Set(["players", "squads", "organizations"]);
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ path?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { path = [] } = await params;
  const query = await searchParams;
  const [kind, slug, tab] = path;
  const configured = !!supabaseConfig();
  const demo =
    process.env.LEGACY_DEMO === "1" ||
    (!configured && process.env.LEGACY_DEMO !== "0");
  const { access, onboardingPath } = await getRequestAccess();
  const account = accountSections.has(kind);
  const realDirectory = directories.has(kind) && (configured || !demo);
  return (
    <Site
      today={new Date().toISOString()}
      account={access ? dashboardLink(access, onboardingPath) : null}
      demo={demo}
    >
      {account ? (
        <AccountView
          path={path}
          message={
            typeof query.message === "string" ? query.message : undefined
          }
          saved={query.saved === "1"}
          selected={typeof query.t === "string" ? query.t : undefined}
          roleParam={typeof query.as === "string" ? query.as : undefined}
          nextParam={typeof query.next === "string" ? query.next : undefined}
        />
      ) : realDirectory ? (
        <Suspense
          fallback={
            <section className="section">
              <WorkspaceSkeleton />
            </section>
          }
        >
          <PublicDirectory
            kind={kind}
            slug={slug}
            query={typeof query.q === "string" ? query.q : ""}
          />
        </Suspense>
      ) : !demo && kind === "news" && !slug ? (
        <Suspense
          fallback={
            <section className="section">
              <WorkspaceSkeleton />
            </section>
          }
        >
          <LiveNews />
        </Suspense>
      ) : !demo && kind === "rankings" && !slug ? (
        <Suspense
          fallback={
            <section className="section">
              <WorkspaceSkeleton />
            </section>
          }
        >
          <LiveRankings />
        </Suspense>
      ) : !demo && kind === "tournaments" && path.length <= 3 ? (
        <Suspense
          fallback={
            <section className="section">
              <WorkspaceSkeleton />
            </section>
          }
        >
          <LiveTournaments slug={slug} tab={tab} />
        </Suspense>
      ) : !demo && kind ? (
        <section className="section">
          <h2>{kind.replaceAll("-", " ")}</h2>
          <p>Published competition data will appear here when available.</p>
        </section>
      ) : null}
    </Site>
  );
}
