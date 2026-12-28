import { NextRequest, NextResponse } from "next/server";
import { currentAccess, primaryDashboard } from "../../../lib/access";
import { supabase } from "../../../lib/supabase";

const allowedNextPaths = new Set(["/org-admin", "/player"]);

function safeNext(raw: unknown): string | null {
  return typeof raw === "string" && allowedNextPaths.has(raw) ? raw : null;
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const token_hash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  const passwordFlow = type === "recovery" || type === "invite";
  const client = await supabase();
  const result =
    token_hash &&
    (type === "email" ||
      type === "signup" ||
      type === "invite" ||
      type === "recovery")
      ? await client?.auth.verifyOtp({ token_hash, type })
      : code
        ? await client?.auth.exchangeCodeForSession(code)
        : undefined;
  if (!client || !result || result.error)
    return NextResponse.redirect(new URL("/login?message=link", request.url));
  const { user, access } = await currentAccess(client);
  if (!access) {
    await client.auth.signOut({ scope: "local" });
    return NextResponse.redirect(new URL("/login?message=denied", request.url));
  }
  const defaultDash = primaryDashboard(access);
  const preferredNext =
    safeNext(searchParams.get("next")) ??
    safeNext(user?.user_metadata?.onboarding_path) ??
    safeNext(request.cookies.get("legacy_next")?.value);
  const destination = passwordFlow
    ? "/reset-password"
    : defaultDash !== "player"
      ? "/" + defaultDash
      : preferredNext === "/org-admin"
        ? "/org-admin"
        : "/player";
  const response = NextResponse.redirect(new URL(destination, request.url));
  if (request.cookies.has("legacy_next"))
    response.cookies.delete("legacy_next");
  return response;
}
