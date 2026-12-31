import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import {
  type CookieRecord,
  VaultError,
  createMyTenant,
  createSupabaseVaultStore,
  createVaultServerClient,
  resolveImporter,
  resolveSupabaseConfig,
  sendMagicLink,
} from "./index";

const URL_ = "https://abcdefghijklmnop.supabase.co";
const KEY = "anon-test-key";
const TENANT = "00000000-0000-4000-8000-00000000000a";
const USER = "00000000-0000-4000-8000-0000000000a1";
const DRAFT = "00000000-0000-4000-8000-0000000000d1";
const SHA = "c".repeat(64);

type Call = { method: string; url: URL; body: unknown; headers: Headers };

function fakeFetch(route: (call: Call) => { status?: number; body: unknown }) {
  const calls: Call[] = [];
  const impl: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    const text = request.method === "GET" ? "" : await request.text();
    const call: Call = {
      method: request.method,
      url: new URL(request.url),
      body: text ? JSON.parse(text) : null,
      headers: request.headers,
    };
    calls.push(call);
    const { status = 200, body } = route(call);
    return new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  };
  return { impl, calls };
}

const draftRow = {
  id: DRAFT,
  tenant_id: TENANT,
  document_name: "report.pdf",
  document_sha256: SHA,
  page_count: 2,
  certificate_type: "CPC",
  review: { skuReviews: [] },
  created_at: "2026-12-31T10:00:00.000Z",
};

const restClient = (impl: typeof fetch) =>
  createClient(URL_, KEY, { global: { fetch: impl }, auth: { persistSession: false } });

describe("resolveSupabaseConfig — demo fallback when env is missing", () => {
  it("falls back to demo mode when either variable is missing or blank", () => {
    expect(resolveSupabaseConfig({}).enabled).toBe(false);
    expect(resolveSupabaseConfig({ NEXT_PUBLIC_SUPABASE_URL: URL_ }).enabled).toBe(false);
    expect(
      resolveSupabaseConfig({ NEXT_PUBLIC_SUPABASE_URL: "  ", NEXT_PUBLIC_SUPABASE_ANON_KEY: KEY })
        .enabled,
    ).toBe(false);
  });

  it("rejects non-https or malformed URLs (http allowed only for localhost)", () => {
    const env = (u: string) => ({
      NEXT_PUBLIC_SUPABASE_URL: u,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: KEY,
    });
    expect(resolveSupabaseConfig(env("http://abc.supabase.co")).enabled).toBe(false);
    expect(resolveSupabaseConfig(env("not a url")).enabled).toBe(false);
    expect(resolveSupabaseConfig(env("http://127.0.0.1:54321")).enabled).toBe(true);
  });

  it("CPSC_DEMO_MODE=force wins over valid credentials", () => {
    expect(
      resolveSupabaseConfig({
        NEXT_PUBLIC_SUPABASE_URL: URL_,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: KEY,
        CPSC_DEMO_MODE: "FORCE",
      }),
    ).toEqual({ enabled: false, reason: "CPSC_DEMO_MODE=force" });
  });

  it("enables live mode with both variables and normalizes the origin", () => {
    expect(
      resolveSupabaseConfig({
        NEXT_PUBLIC_SUPABASE_URL: `${URL_}/`,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: ` ${KEY} `,
      }),
    ).toEqual({ enabled: true, config: { url: URL_, anonKey: KEY } });
  });
});

describe("Supabase vault store — PostgREST contract", () => {
  it("inserts drafts into the caller's tenant and parses the returned row", async () => {
    const { impl, calls } = fakeFetch(() => ({ status: 201, body: draftRow }));
    const store = createSupabaseVaultStore(restClient(impl));
    const saved = await store.saveDraft(TENANT, {
      documentName: "report.pdf",
      documentSha256: SHA,
      pageCount: 2,
      certificateType: "CPC",
      review: { skuReviews: [] },
    });
    expect(saved).toMatchObject({ id: DRAFT, tenantId: TENANT, pageCount: 2 });
    expect(calls[0]?.method).toBe("POST");
    expect(calls[0]?.url.pathname).toBe("/rest/v1/drafts");
    expect(calls[0]?.body).toEqual({
      tenant_id: TENANT,
      document_name: "report.pdf",
      document_sha256: SHA,
      page_count: 2,
      certificate_type: "CPC",
      review: { skuReviews: [] },
    });
    expect(calls[0]?.headers.get("apikey")).toBe(KEY);
  });

  it("returns null for a non-UUID draft id without calling the API", async () => {
    const { impl, calls } = fakeFetch(() => ({ body: [] }));
    expect(await createSupabaseVaultStore(restClient(impl)).getDraft("../etc")).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it("filters getDraft by id and returns null when RLS hides the row", async () => {
    const { impl, calls } = fakeFetch(() => ({ body: [] }));
    const result = await createSupabaseVaultStore(restClient(impl)).getDraft(DRAFT);
    expect(calls[0]?.url.searchParams.get("id")).toBe(`eq.${DRAFT}`);
    expect(result).toBeNull();
  });

  it("calls record_sign_off and record_export RPCs with every parameter", async () => {
    const SIGN = "00000000-0000-4000-8000-0000000002a0";
    const EXP = "00000000-0000-4000-8000-0000000003a0";
    const { impl, calls } = fakeFetch((c) => ({
      body: c.url.pathname.endsWith("record_sign_off") ? SIGN : EXP,
    }));
    const store = createSupabaseVaultStore(restClient(impl));
    const signOffId = await store.recordSignOff({
      draftId: DRAFT,
      family: "Ride-on toys",
      sku: "YS-204B",
      certificateType: "CPC",
      versionId: "YS-204B-V1",
      certifierName: "qa@importer.example",
      testRecordsPoc: "qa@importer.example",
      record: { productName: "YS-204B" },
      approvals: [
        { path: "productName", value: "YS-204B", provenance: { kind: "IMPORTER_ENTERED" } },
      ],
      recordSha256: SHA,
    });
    const exportId = await store.recordExport(signOffId, "CSV_V3", SHA);
    expect([signOffId, exportId]).toEqual([SIGN, EXP]);
    expect(calls.map((c) => c.url.pathname)).toEqual([
      "/rest/v1/rpc/record_sign_off",
      "/rest/v1/rpc/record_export",
    ]);
    expect(Object.keys(calls[0]?.body as object).sort()).toEqual([
      "p_approvals",
      "p_certificate_type",
      "p_certifier_name",
      "p_draft_id",
      "p_family",
      "p_record",
      "p_record_sha256",
      "p_sku",
      "p_test_records_poc",
      "p_version_id",
    ]);
    expect(calls[1]?.body).toEqual({
      p_sign_off_id: SIGN,
      p_kind: "CSV_V3",
      p_payload_sha256: SHA,
    });
  });

  it("surfaces the SQL error code from the database as a VaultError", async () => {
    const { impl } = fakeFetch(() => ({
      status: 403,
      body: { code: "42501", message: "DRAFT_NOT_FOUND: no draft x in your workspace." },
    }));
    const error = await createSupabaseVaultStore(restClient(impl))
      .recordExport(DRAFT, "CSV_V3", SHA)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(VaultError);
    expect((error as VaultError).code).toBe("DRAFT_NOT_FOUND");
  });
});

describe("Supabase auth helpers", () => {
  const noCookies = { getAll: (): CookieRecord[] => [], setAll: () => {} };

  it("treats a request with no session cookie as anonymous without calling the network", async () => {
    const { impl, calls } = fakeFetch(() => ({ status: 401, body: {} }));
    const client = createVaultServerClient({ url: URL_, anonKey: KEY }, noCookies, impl);
    expect(await resolveImporter(client)).toEqual({ status: "anonymous" });
    expect(calls.filter((c) => c.url.pathname.startsWith("/rest/"))).toHaveLength(0);
  });

  it("resolves a signed-in user to their tenant membership", async () => {
    const session = {
      access_token: "header.payload.signature",
      refresh_token: "refresh",
      token_type: "bearer",
      expires_in: 3600,
      expires_at: 4_102_444_800,
      user: {
        id: USER,
        email: "qa@importer.example",
        aud: "authenticated",
        app_metadata: {},
        user_metadata: {},
        created_at: "2026-01-01T00:00:00Z",
      },
    };
    const cookieValue = `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
    const cookies = {
      getAll: (): CookieRecord[] => [
        { name: "sb-abcdefghijklmnop-auth-token", value: cookieValue },
      ],
      setAll: () => {},
    };
    const { impl, calls } = fakeFetch((c) =>
      c.url.pathname === "/auth/v1/user"
        ? { body: session.user }
        : { body: [{ tenant_id: TENANT, member_role: "editor" }] },
    );
    const client = createVaultServerClient({ url: URL_, anonKey: KEY }, cookies, impl);
    expect(await resolveImporter(client)).toEqual({
      status: "ready",
      userId: USER,
      email: "qa@importer.example",
      tenantId: TENANT,
      role: "editor",
    });
    const membership = calls.find((c) => c.url.pathname === "/rest/v1/tenant_members");
    expect(membership?.url.searchParams.get("user_id")).toBe(`eq.${USER}`);
    expect(membership?.headers.get("authorization")).toBe("Bearer header.payload.signature");
  });

  it("validates the email before asking Supabase to send a magic link", async () => {
    const { impl, calls } = fakeFetch(() => ({ body: {} }));
    const client = createVaultServerClient({ url: URL_, anonKey: KEY }, noCookies, impl);
    expect(await sendMagicLink(client, "not-an-email", "https://app/x")).toEqual({
      ok: false,
      message: "Enter a valid email address.",
    });
    expect(calls).toHaveLength(0);
    expect(
      await sendMagicLink(client, " QA@Importer.Example ", "https://app/auth/callback"),
    ).toEqual({
      ok: true,
    });
    const otp = calls.find((c) => c.url.pathname === "/auth/v1/otp");
    expect(otp?.body).toMatchObject({ email: "qa@importer.example", create_user: true });
    expect(otp?.url.searchParams.get("redirect_to")).toBe("https://app/auth/callback");
  });

  it("maps ALREADY_IN_TENANT and rejects blank workspace names locally", async () => {
    const { impl, calls } = fakeFetch(() => ({
      status: 403,
      body: {
        code: "42501",
        message: "ALREADY_IN_TENANT: this user already belongs to a workspace.",
      },
    }));
    const client = restClient(impl);
    expect(await createMyTenant(client, "   ")).toMatchObject({ ok: false });
    expect(calls).toHaveLength(0);
    expect(await createMyTenant(client, "Importer A")).toEqual({
      ok: false,
      message: "You already belong to a workspace.",
    });
  });
});
