import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import type { SupabaseConfig } from "./config";

export type CookieRecord = { name: string; value: string };
export type CookieToSet = CookieRecord & { options?: Record<string, unknown> };

export type CookieAdapter = {
  getAll(): CookieRecord[];
  setAll(cookies: CookieToSet[]): void;
};

export type VaultClient = SupabaseClient;

export function createVaultServerClient(
  config: SupabaseConfig,
  cookies: CookieAdapter,
  fetchImpl?: typeof fetch,
): VaultClient {
  return createServerClient(config.url, config.anonKey, {
    cookies: {
      getAll: () => cookies.getAll(),
      setAll: (list) => cookies.setAll(list),
    },
    ...(fetchImpl ? { global: { fetch: fetchImpl } } : {}),
  });
}

export async function refreshSupabaseSession(
  request: NextRequest,
  config: SupabaseConfig,
): Promise<NextResponse> {
  let response = NextResponse.next({ request });
  const client = createServerClient(config.url, config.anonKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) response.cookies.set(name, value, options);
      },
    },
  });
  await client.auth.getUser();
  return response;
}
