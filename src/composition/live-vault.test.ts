import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolveAppMode, safeNextPath } from "./app-mode";
import { loadSyntheticLabSnapshot } from "./fixtures";
import { DEMO_TENANT_ID, createMemoryVaultStore } from "./memory-store";
import { processPdfUpload } from "./upload-flow";
import {
  type VaultSession,
  decideVaultAccess,
  exportUploadedDraft,
  isLiveVaultPath,
  loadUploadedDraft,
  openVaultSession,
} from "./vault-runtime";

const FIXTURE_A = new Uint8Array(
  fs.readFileSync(
    path.join(process.cwd(), "tests", "fixtures", "fixture-a-multi-sku-eurofins-addendum.pdf"),
  ),
);
const FIXTURE_C = new Uint8Array(
  fs.readFileSync(
    path.join(process.cwd(), "tests", "fixtures", "fixture-c-mixed-us-canada-trading-company.pdf"),
  ),
);
const LIVE_ENV = {
  NEXT_PUBLIC_SUPABASE_URL: "https://abcdefghijklmnop.supabase.co",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon",
};
const noCookies = { getAll: () => [], setAll: () => {} };

function upload(
  bytes: Uint8Array,
  overrides: Partial<Parameters<typeof processPdfUpload>[0]> = {},
) {
  const store =
    overrides.store ?? createMemoryVaultStore(DEMO_TENANT_ID, () => "2026-12-31T00:00:00Z");
  return {
    store,
    result: processPdfUpload({
      fileName: "fixture-a.pdf",
      size: bytes.length,
      bytes,
      certificateType: "CPC",
      today: "2026-12-31",
      tenantId: DEMO_TENANT_ID,
      store,
      llm: null,
      labSnapshot: loadSyntheticLabSnapshot(),
      ...overrides,
    }),
  };
}

describe("App mode — missing env falls back to demo mode", () => {
  it("is demo with no env, with only one Supabase variable, or when forced", () => {
    expect(resolveAppMode({}).mode).toBe("demo");
    expect(
      resolveAppMode({ NEXT_PUBLIC_SUPABASE_URL: LIVE_ENV.NEXT_PUBLIC_SUPABASE_URL }).mode,
    ).toBe("demo");
    expect(resolveAppMode({ ...LIVE_ENV, CPSC_DEMO_MODE: "force" }).mode).toBe("demo");
  });

  it("is live only with both Supabase variables", () => {
    expect(resolveAppMode(LIVE_ENV)).toMatchObject({ mode: "live", llmEnabled: false });
  });

  it("enables the LLM adapter only when ANTHROPIC_API_KEY is non-empty", () => {
    expect(resolveAppMode({ ANTHROPIC_API_KEY: "" }).llmEnabled).toBe(false);
    expect(resolveAppMode({ ANTHROPIC_API_KEY: "  " }).llmEnabled).toBe(false);
    expect(resolveAppMode({ ANTHROPIC_API_KEY: "sk-test" }).llmEnabled).toBe(true);
  });

  it("opens a demo session with the in-memory store and no network", async () => {
    const session = await openVaultSession(noCookies, resolveAppMode({}));
    expect(session.store?.kind).toBe("memory");
    expect(session.identity.status).toBe("ready");
  });

  it("opens a live session without cookies as anonymous with no store", async () => {
    const session = await openVaultSession(noCookies, resolveAppMode(LIVE_ENV));
    expect(session.identity).toEqual({ status: "anonymous" });
    expect(session.store).toBeNull();
  });
});

describe("Live vault routes — unauthenticated redirect", () => {
  const anonymous = { status: "anonymous" } as const;
  const noTenant = { status: "no-tenant", userId: "u", email: null } as const;
  const ready = {
    status: "ready",
    userId: "u",
    email: null,
    tenantId: DEMO_TENANT_ID,
    role: "editor",
  } as const;

  it("redirects anonymous users on /upload and /upload/<id> to /login with a safe next", () => {
    expect(decideVaultAccess("live", anonymous, "/upload")).toEqual({
      kind: "redirect",
      to: "/login?next=%2Fupload",
      reason: "SIGN_IN_REQUIRED",
    });
    expect(decideVaultAccess("live", anonymous, "/upload/abc")).toMatchObject({
      to: "/login?next=%2Fupload%2Fabc",
    });
  });

  it("sends signed-in users without a workspace to onboarding, and ready users away from it", () => {
    expect(decideVaultAccess("live", noTenant, "/upload")).toMatchObject({ to: "/onboarding" });
    expect(decideVaultAccess("live", noTenant, "/onboarding")).toEqual({ kind: "allow" });
    expect(decideVaultAccess("live", ready, "/onboarding")).toMatchObject({ to: "/upload" });
    expect(decideVaultAccess("live", ready, "/upload/abc")).toEqual({ kind: "allow" });
  });

  it("never blocks demo mode or public routes", () => {
    expect(decideVaultAccess("demo", anonymous, "/upload")).toEqual({ kind: "allow" });
    for (const p of ["/", "/login", "/review/fixture-a", "/handoff", "/uploader"])
      expect(decideVaultAccess("live", anonymous, p)).toEqual({ kind: "allow" });
    expect(isLiveVaultPath("/uploads")).toBe(false);
  });

  it("rejects open-redirect next values", () => {
    for (const bad of ["//evil.example", "https://evil.example", "\\\\evil", "/\\evil", "", null])
      expect(safeNextPath(bad)).toBe("/upload");
    expect(safeNextPath("/upload/123?sku=1")).toBe("/upload/123?sku=1");
  });
});

describe("PDF upload flow", () => {
  it("stores a draft whose every extracted field keeps page and verbatim quote", async () => {
    const { store, result } = upload(FIXTURE_A);
    const outcome = await result;
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    const page = await loadUploadedDraft(store, outcome.draftId, 0);
    expect(page).not.toBeNull();
    const extracted =
      page?.reviewDraft.fields.filter((f) => f.provenance.kind === "EXTRACTED") ?? [];
    expect(extracted.length).toBeGreaterThan(3);
    for (const f of extracted) {
      if (f.provenance.kind !== "EXTRACTED") continue;
      expect(f.provenance.page).toBeGreaterThanOrEqual(1);
      expect(f.provenance.quote.length).toBeGreaterThan(0);
    }
    const manufacturerCity = page?.reviewDraft.fields.find(
      (f) => f.path === "manufacturer.details.city",
    );
    expect(manufacturerCity?.value).toBe("");
  });

  it("rejects non-PDF, encrypted, oversized and corrupt uploads cleanly without saving", async () => {
    const encrypted = new TextEncoder().encode("%PDF-1.7\ntrailer << /Encrypt 4 0 R >>");
    const corrupt = new TextEncoder().encode("%PDF-1.7\nthis is not really a pdf");
    const cases: [Uint8Array, string, number?][] = [
      [new TextEncoder().encode("hello"), "NOT_A_PDF"],
      [encrypted, "ENCRYPTED_PDF"],
      [FIXTURE_A, "TOO_LARGE", 11 * 1024 * 1024],
      [corrupt, "UNREADABLE_PDF"],
    ];
    for (const [bytes, code, size] of cases) {
      const { store, result } = upload(bytes, size ? { size } : {});
      expect(await result).toMatchObject({ ok: false, code });
      expect(await store.listDrafts()).toHaveLength(0);
    }
  });

  it("reports a vault write failure instead of throwing", async () => {
    const store = createMemoryVaultStore("00000000-0000-4000-8000-000000000999");
    const { result } = upload(FIXTURE_A, { store });
    expect(await result).toMatchObject({ ok: false, code: "VAULT_WRITE_FAILED" });
  });

  it("uses LLM suggestions only for empty fields and only with a verbatim quote", async () => {
    const seen: string[][] = [];
    const llm = {
      async suggest(request: {
        fields: readonly string[];
        pages: readonly { page: number; text: string }[];
      }) {
        seen.push([...request.fields]);
        const first = request.pages[0];
        const snippet = first?.text.slice(0, 12) ?? "";
        return [
          ...(request.fields[0]
            ? [{ field: request.fields[0], value: snippet, page: 1, quote: snippet }]
            : []),
          {
            field: request.fields[1] ?? "x",
            value: "invented",
            page: 1,
            quote: "not in the report at all",
          },
        ];
      },
    };
    const { store, result } = upload(FIXTURE_C, { llm });
    const outcome = await result;
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    const draft = await store.getDraft(outcome.draftId);
    const fields = (
      draft?.review as {
        skuReviews: {
          fields: { path: string; value: string; provenance: { origin?: string } | null }[];
        }[];
      }
    ).skuReviews.flatMap((s) => s.fields);
    expect(seen).toHaveLength(1);
    expect(seen[0]?.length).toBeGreaterThan(0);
    for (const f of fields.filter((x) => x.provenance?.origin === "LLM"))
      expect(seen[0]).toContain(f.path);
    expect(fields.some((f) => f.value === "invented")).toBe(false);
    expect(fields.filter((f) => f.provenance?.origin === "LLM").length).toBeGreaterThan(0);
  });

  it("falls back to the deterministic parser when the LLM port throws", async () => {
    const llm = {
      async suggest(): Promise<never> {
        throw new Error("network down");
      },
    };
    const { store, result } = upload(FIXTURE_C, { llm });
    const outcome = await result;
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    const draft = await store.getDraft(outcome.draftId);
    const review = draft?.review as { hazards: { code: string }[]; skuReviews: unknown[] };
    expect(review.hazards.map((h) => h.code)).toContain("LLM_UNAVAILABLE");
    const deterministic = await upload(FIXTURE_C, { store }).result;
    expect(deterministic.ok).toBe(true);
    if (!deterministic.ok) return;
    const plain = (await store.getDraft(deterministic.draftId))?.review as {
      skuReviews: unknown[];
    };
    expect(review.skuReviews.length).toBe(plain.skuReviews.length);
  });
});

function storeOf(session: VaultSession) {
  if (!session.store) throw new Error("test session has no store");
  return session.store;
}

describe("Export of an uploaded draft — sign-off required", () => {
  async function prepared() {
    const store = createMemoryVaultStore();
    const outcome = await upload(FIXTURE_A, { store }).result;
    if (!outcome.ok) throw new Error(outcome.message);
    const session: VaultSession = {
      mode: resolveAppMode({}),
      identity: {
        status: "ready",
        userId: "u1",
        email: "qa@importer.example",
        tenantId: DEMO_TENANT_ID,
        role: "owner",
      },
      store,
      tenantId: DEMO_TENANT_ID,
      userId: "u1",
      certifierName: "qa@importer.example",
      canEdit: true,
    };
    return { store, session, draftId: outcome.draftId };
  }

  it("refuses to export until every field is approved", async () => {
    const { store, session, draftId } = await prepared();
    const result = await exportUploadedDraft({
      session,
      draftId,
      skuIndex: 0,
      approvedPaths: [],
      importerValues: {},
      now: "2026-12-31T12:00:00.000Z",
    });
    expect(result.ok).toBe(false);
    expect(store.signOffs).toHaveLength(0);
    expect(store.exports).toHaveLength(0);
  });

  it("refuses importer overrides of extracted (quoted) fields", async () => {
    const { session, draftId } = await prepared();
    const page = await loadUploadedDraft(storeOf(session), draftId, 0);
    const extracted = page?.reviewDraft.fields.find((f) => f.provenance.kind === "EXTRACTED");
    const result = await exportUploadedDraft({
      session,
      draftId,
      skuIndex: 0,
      approvedPaths: page?.reviewDraft.fields.map((f) => f.path) ?? [],
      importerValues: { [extracted?.path ?? "productName"]: "tampered" },
      now: "2026-12-31T12:00:00.000Z",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.problems.join(" ")).toContain("cannot be edited");
  });

  it("signs off, exports CSV V3 and records sign-off + export once every field is approved", async () => {
    const { store, session, draftId } = await prepared();
    const page = await loadUploadedDraft(storeOf(session), draftId, 0);
    const importerValues: Record<string, string> = {};
    for (const f of page?.reviewDraft.fields ?? [])
      if (f.provenance.kind === "IMPORTER_ENTERED" && f.value === "")
        importerValues[f.path] = f.path.endsWith("email")
          ? "factory@example.com"
          : f.path.endsWith("phone")
            ? "+86 769 1234 5678"
            : f.path.endsWith("country")
              ? "China"
              : "Confirmed by importer";
    const filled = await loadUploadedDraft(storeOf(session), draftId, 0, importerValues);
    const result = await exportUploadedDraft({
      session,
      draftId,
      skuIndex: 0,
      approvedPaths: filled?.reviewDraft.fields.map((f) => f.path) ?? [],
      importerValues,
      now: "2026-12-31T12:00:00.000Z",
    });
    if (!result.ok) throw new Error(result.problems.join("\n"));
    expect(result.csv.length).toBeGreaterThan(0);
    expect(store.signOffs).toHaveLength(1);
    expect(store.signOffs[0]?.approvals.length).toBe(filled?.reviewDraft.fields.length);
    expect(store.exports).toEqual([
      expect.objectContaining({ signOffId: result.signOffId, kind: "CSV_V3" }),
    ]);
  });

  it("refuses viewers", async () => {
    const { session, draftId } = await prepared();
    const result = await exportUploadedDraft({
      session: { ...session, canEdit: false },
      draftId,
      skuIndex: 0,
      approvedPaths: [],
      importerValues: {},
      now: "2026-12-31T12:00:00.000Z",
    });
    expect(result).toEqual({
      ok: false,
      problems: ["Viewers cannot sign off certificates in this workspace."],
    });
  });
});
