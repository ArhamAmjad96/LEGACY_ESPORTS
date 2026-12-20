import { NextRequest, NextResponse } from "next/server";
import { currentStaff, homeForRole } from "../../../lib/staff";
import { supabase } from "../../../lib/supabase";

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const token_hash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  const passwordFlow = type === "recovery" || type === "invite";
  const client = await supabase();
  const result =
    token_hash &&
    (type === "email" || type === "invite" || type === "recovery")
      ? await client?.auth.verifyOtp({ token_hash, type })
      : code
        ? await client?.auth.exchangeCodeForSession(code)
        : undefined;
  if (!client || !result || result.error)
    return NextResponse.redirect(new URL("/login?message=link", request.url));
  const { staff } = await currentStaff(client);
  if (!staff) {
    await client.auth.signOut({ scope: "local" });
    return NextResponse.redirect(new URL("/login?message=denied", request.url));
  }
  return NextResponse.redirect(
    new URL(
      passwordFlow ? "/reset-password" : homeForRole(staff.role),
      request.url,
    ),
  );
}
