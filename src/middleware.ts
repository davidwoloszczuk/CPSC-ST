import { refreshSupabaseSession, resolveSupabaseConfig } from "@/integrations/supabase";
import { type NextRequest, NextResponse } from "next/server";

export async function middleware(request: NextRequest): Promise<NextResponse> {
  const supabase = resolveSupabaseConfig({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    CPSC_DEMO_MODE: process.env.CPSC_DEMO_MODE,
  });
  if (!supabase.enabled) return NextResponse.next();
  try {
    return await refreshSupabaseSession(request, supabase.config);
  } catch {
    return NextResponse.next();
  }
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
