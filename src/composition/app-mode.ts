import {
  type FieldSuggestionSource,
  createAnthropicSuggestionSource,
} from "@/integrations/anthropic";
import { type EnvLike, type SupabaseConfig, resolveSupabaseConfig } from "@/integrations/supabase";

export type AppMode =
  | {
      readonly mode: "demo";
      readonly reason: string;
      readonly llmEnabled: boolean;
    }
  | {
      readonly mode: "live";
      readonly supabase: SupabaseConfig;
      readonly llmEnabled: boolean;
      readonly siteUrl: string | null;
    };

const present = (value: string | undefined) => {
  const trimmed = value?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
};

export function resolveAppMode(env: EnvLike): AppMode {
  const llmEnabled = present(env.ANTHROPIC_API_KEY) !== null;
  const supabase = resolveSupabaseConfig(env);
  if (!supabase.enabled) return { mode: "demo", reason: supabase.reason, llmEnabled };
  const site = present(env.NEXT_PUBLIC_SITE_URL);
  let siteUrl: string | null = null;
  if (site) {
    try {
      siteUrl = new URL(site).origin;
    } catch {
      siteUrl = null;
    }
  }
  return { mode: "live", supabase: supabase.config, llmEnabled, siteUrl };
}

export function currentAppMode(): AppMode {
  return resolveAppMode(process.env);
}

export function llmSourceFromEnv(env: EnvLike): FieldSuggestionSource | null {
  const apiKey = present(env.ANTHROPIC_API_KEY);
  return apiKey ? createAnthropicSuggestionSource({ apiKey }) : null;
}

export function safeNextPath(next: string | null | undefined, fallback = "/upload"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\"))
    return fallback;
  if ([...next].some((ch) => ch.charCodeAt(0) < 0x20)) return fallback;
  return next;
}
