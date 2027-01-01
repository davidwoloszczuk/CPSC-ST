export type SupabaseConfig = { readonly url: string; readonly anonKey: string };

export type SupabaseConfigResult =
  | { readonly enabled: true; readonly config: SupabaseConfig }
  | { readonly enabled: false; readonly reason: string };

export type EnvLike = Readonly<Record<string, string | undefined>>;

const present = (value: string | undefined): string | null => {
  const trimmed = value?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
};

export function resolveSupabaseConfig(env: EnvLike): SupabaseConfigResult {
  if (present(env.CPSC_DEMO_MODE)?.toLowerCase() === "force")
    return { enabled: false, reason: "CPSC_DEMO_MODE=force" };
  const url = present(env.NEXT_PUBLIC_SUPABASE_URL);
  const anonKey = present(env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  if (!url || !anonKey)
    return {
      enabled: false,
      reason: "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not both set",
    };
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { enabled: false, reason: "NEXT_PUBLIC_SUPABASE_URL is not a valid URL" };
  }
  const local = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  if (parsed.protocol !== "https:" && !(local && parsed.protocol === "http:"))
    return { enabled: false, reason: "NEXT_PUBLIC_SUPABASE_URL must use https" };
  return { enabled: true, config: { url: parsed.origin, anonKey } };
}
