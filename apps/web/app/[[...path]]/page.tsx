import Site from "../site";
import { AccountView, PublicDirectory } from "../account/views";
import { supabase } from "../../lib/supabase";
import { supabaseConfig } from "../../lib/supabase-config";

export const dynamic = "force-dynamic";

const accountRoutes = new Set([
  "login",
  "register",
  "recovery",
  "reset-password",
  "dashboard",
  "organizer",
  "referee",
  "admin",
  "competition",
]);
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
  const [kind, slug] = path;
  const configured = !!supabaseConfig();
  const demo =
    process.env.LEGACY_DEMO === "1" ||
    (!configured && process.env.LEGACY_DEMO !== "0");
  const client = await supabase();
  const session = client ? await client.auth.getClaims() : null;
  const signedIn = !!session?.data?.claims.sub;
  const account = accountRoutes.has(kind);
  const realDirectory = directories.has(kind) && (configured || !demo);
  return (
    <Site today={new Date().toISOString()} signedIn={signedIn} demo={demo}>
      {account ? (
        <AccountView
          path={path}
          message={
            typeof query.message === "string" ? query.message : undefined
          }
          saved={query.saved === "1"}
        />
      ) : realDirectory ? (
        <PublicDirectory
          kind={kind}
          slug={slug}
          query={typeof query.q === "string" ? query.q : ""}
        />
      ) : !demo && kind ? (
        <section className="section">
          <h2>{kind.replaceAll("-", " ")}</h2>
          <p>Published competition data will appear here when available.</p>
        </section>
      ) : null}
    </Site>
  );
}
