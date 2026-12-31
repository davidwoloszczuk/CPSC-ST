import { completeMagicLink, safeNextPath } from "@/composition";
import { type NextRequest, NextResponse } from "next/server";
import { requestCookies } from "../../_lib/request-cookies";

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const next = safeNextPath(url.searchParams.get("next"));
  const outcome = await completeMagicLink(requestCookies(), url.searchParams.get("code"));
  const target = outcome.ok ? next : `/login?error=link&next=${encodeURIComponent(next)}`;
  return NextResponse.redirect(new URL(target, url.origin));
}
