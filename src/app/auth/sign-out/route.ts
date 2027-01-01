import { signOutOfVault } from "@/composition";
import { type NextRequest, NextResponse } from "next/server";
import { requestCookies } from "../../_lib/request-cookies";

export async function POST(request: NextRequest) {
  await signOutOfVault(requestCookies());
  return NextResponse.redirect(new URL("/", request.url), { status: 303 });
}
