import { z } from "zod";
import type { VaultClient } from "./clients";

export type ImporterIdentity =
  | { readonly status: "anonymous" }
  | { readonly status: "no-tenant"; readonly userId: string; readonly email: string | null }
  | {
      readonly status: "ready";
      readonly userId: string;
      readonly email: string | null;
      readonly tenantId: string;
      readonly role: "owner" | "editor" | "viewer";
    };

const MembershipSchema = z.object({
  tenant_id: z.string().uuid(),
  member_role: z.enum(["owner", "editor", "viewer"]),
});

export const EmailSchema = z.string().trim().toLowerCase().email().max(254);

export async function resolveImporter(client: VaultClient): Promise<ImporterIdentity> {
  const { data, error } = await client.auth.getUser();
  const user = data?.user;
  if (error || !user) return { status: "anonymous" };
  const email = user.email ?? null;
  const { data: rows, error: membershipError } = await client
    .from("tenant_members")
    .select("tenant_id, member_role")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true })
    .limit(1);
  if (membershipError) return { status: "no-tenant", userId: user.id, email };
  const membership = MembershipSchema.safeParse(rows?.[0]);
  if (!membership.success) return { status: "no-tenant", userId: user.id, email };
  return {
    status: "ready",
    userId: user.id,
    email,
    tenantId: membership.data.tenant_id,
    role: membership.data.member_role,
  };
}

export type AuthOutcome = { ok: true } | { ok: false; message: string };

export async function sendMagicLink(
  client: VaultClient,
  email: string,
  redirectTo: string,
): Promise<AuthOutcome> {
  const parsed = EmailSchema.safeParse(email);
  if (!parsed.success) return { ok: false, message: "Enter a valid email address." };
  const { error } = await client.auth.signInWithOtp({
    email: parsed.data,
    options: { emailRedirectTo: redirectTo, shouldCreateUser: true },
  });
  if (error) return { ok: false, message: "Could not send the sign-in link. Try again shortly." };
  return { ok: true };
}

export async function exchangeAuthCode(client: VaultClient, code: string): Promise<AuthOutcome> {
  const { error } = await client.auth.exchangeCodeForSession(code);
  if (error) return { ok: false, message: "This sign-in link is invalid or has expired." };
  return { ok: true };
}

export async function signOutImporter(client: VaultClient): Promise<void> {
  await client.auth.signOut();
}

export async function createMyTenant(
  client: VaultClient,
  name: string,
): Promise<{ ok: true; tenantId: string } | { ok: false; message: string }> {
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > 120)
    return { ok: false, message: "Workspace name must be 1-120 characters." };
  const { data, error } = await client.rpc("create_my_tenant", { tenant_name: trimmed });
  if (error) {
    if (error.message.includes("ALREADY_IN_TENANT"))
      return { ok: false, message: "You already belong to a workspace." };
    return { ok: false, message: "Could not create the workspace." };
  }
  const id = z.string().uuid().safeParse(data);
  return id.success ? { ok: true, tenantId: id.data } : { ok: false, message: "Unexpected reply." };
}
