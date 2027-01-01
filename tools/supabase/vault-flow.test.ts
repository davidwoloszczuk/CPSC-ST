import fs from "node:fs";
import path from "node:path";
import { PGlite, type Transaction } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const migration = (file: string) =>
  fs.readFileSync(path.join(process.cwd(), "supabase", "migrations", file), "utf8");

const SUPABASE_AUTH_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
`;

const OWNER_A = "00000000-0000-4000-8000-0000000000a1";
const VIEWER_A = "00000000-0000-4000-8000-0000000000a2";
const OWNER_B = "00000000-0000-4000-8000-0000000000b1";
const NEWCOMER = "00000000-0000-4000-8000-0000000000c1";
const SHA = "b".repeat(64);
const APPROVALS = JSON.stringify([
  {
    path: "productName",
    value: "YS-204B",
    provenance: { kind: "EXTRACTED", documentId: "d", page: 1, quote: "YS-204B", origin: "RULE" },
  },
  { path: "poc.type", value: "Importer", provenance: { kind: "IMPORTER_ENTERED" } },
]);

let db: PGlite;
let tenantA = "";
let tenantB = "";

async function asUser<T>(userId: string, work: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.exec("set local role authenticated");
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
    return work(tx);
  });
}

async function asAnon<T>(work: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.exec("set local role anon");
    return work(tx);
  });
}

async function errorOf(work: () => Promise<unknown>): Promise<string> {
  try {
    await work();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return "no error";
}

async function createTenant(userId: string, name: string): Promise<string> {
  return asUser(userId, async (tx) => {
    const { rows } = await tx.query<{ id: string }>("select public.create_my_tenant($1) as id", [
      name,
    ]);
    return rows[0]?.id ?? "";
  });
}

async function insertDraft(tx: Transaction, tenantId: string): Promise<string> {
  const { rows } = await tx.query<{ id: string }>(
    `insert into public.drafts (tenant_id, document_name, document_sha256, page_count, certificate_type, review)
     values ($1, 'report.pdf', $2, 2, 'CPC', '{"skuReviews":[]}'::jsonb) returning id`,
    [tenantId, SHA],
  );
  return rows[0]?.id ?? "";
}

const signOffSql = `select public.record_sign_off($1, 'Ride-on toys', 'YS-204B', 'CPC', 'YS-204B-V1',
  'qa@importer.example', 'qa@importer.example', '{"productName":"YS-204B"}'::jsonb, $2::jsonb, $3) as id`;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_AUTH_STUB);
  await db.exec(migration("0001_vault.sql"));
  await db.exec(migration("0002_drafts_onboarding_signoff.sql"));
  tenantA = await createTenant(OWNER_A, "Importer A");
  tenantB = await createTenant(OWNER_B, "Importer B");
  await db.query(
    "insert into public.tenant_members (tenant_id, user_id, member_role) values ($1, $2, 'viewer')",
    [tenantA, VIEWER_A],
  );
});

afterAll(async () => {
  await db.close();
});

describe("Onboarding — create_my_tenant", () => {
  it("makes the caller owner of a new workspace", async () => {
    const id = await createTenant(NEWCOMER, "Newcomer Imports");
    const role = await asUser(NEWCOMER, async (tx) => {
      const { rows } = await tx.query<{ member_role: string }>(
        "select member_role from public.tenant_members where tenant_id = $1",
        [id],
      );
      return rows.map((r) => r.member_role);
    });
    expect(role).toEqual(["owner"]);
  });

  it("refuses a second workspace for the same user", async () => {
    expect(await errorOf(() => createTenant(OWNER_A, "Another"))).toContain("ALREADY_IN_TENANT");
  });

  it("refuses an unauthenticated caller and an anon role", async () => {
    expect(
      await errorOf(() => asUser("", (tx) => tx.query("select public.create_my_tenant('x')"))),
    ).toContain("NOT_AUTHENTICATED");
    expect(
      await errorOf(() => asAnon((tx) => tx.query("select public.create_my_tenant('x')"))),
    ).toMatch(/permission denied/i);
  });

  it("refuses a blank workspace name", async () => {
    const lone = "00000000-0000-4000-8000-0000000000d1";
    expect(await errorOf(() => createTenant(lone, "   "))).toContain("TENANT_NAME_REQUIRED");
  });
});

describe("Drafts — tenant isolation under RLS", () => {
  it("lets an owner create and read drafts only in their own workspace", async () => {
    const id = await asUser(OWNER_A, (tx) => insertDraft(tx, tenantA));
    const seenByA = await asUser(
      OWNER_A,
      async (tx) =>
        (await tx.query("select id from public.drafts where id = $1", [id])).rows.length,
    );
    const seenByB = await asUser(
      OWNER_B,
      async (tx) =>
        (await tx.query("select id from public.drafts where id = $1", [id])).rows.length,
    );
    expect(seenByA).toBe(1);
    expect(seenByB).toBe(0);
    const idB = await asUser(OWNER_B, (tx) => insertDraft(tx, tenantB));
    const aSeesB = await asUser(
      OWNER_A,
      async (tx) =>
        (await tx.query("select id from public.drafts where id = $1", [idB])).rows.length,
    );
    expect(aSeesB).toBe(0);
  });

  it("blocks writing a draft into another importer's workspace", async () => {
    expect(await errorOf(() => asUser(OWNER_B, (tx) => insertDraft(tx, tenantA)))).toMatch(
      /row-level security/i,
    );
  });

  it("blocks viewers from creating drafts", async () => {
    expect(await errorOf(() => asUser(VIEWER_A, (tx) => insertDraft(tx, tenantA)))).toMatch(
      /row-level security/i,
    );
  });

  it("blocks updates and deletes from another workspace silently (zero rows)", async () => {
    const id = await asUser(OWNER_A, (tx) => insertDraft(tx, tenantA));
    const changed = await asUser(OWNER_B, async (tx) => {
      const u = await tx.query("update public.drafts set document_name = 'x' where id = $1", [id]);
      const d = await tx.query("delete from public.drafts where id = $1", [id]);
      return (u.affectedRows ?? 0) + (d.affectedRows ?? 0);
    });
    expect(changed).toBe(0);
  });

  it("denies the anon role entirely", async () => {
    expect(await errorOf(() => asAnon((tx) => tx.query("select * from public.drafts")))).toMatch(
      /permission denied/i,
    );
  });
});

describe("record_sign_off and record_export — one transaction, RLS enforced", () => {
  it("records version, approvals, sign-off, export and audit rows for the owner", async () => {
    const result = await asUser(OWNER_A, async (tx) => {
      const draftId = await insertDraft(tx, tenantA);
      const signOffId =
        (await tx.query<{ id: string }>(signOffSql, [draftId, APPROVALS, SHA])).rows[0]?.id ?? "";
      const exportId =
        (
          await tx.query<{ id: string }>("select public.record_export($1, 'CSV_V3', $2) as id", [
            signOffId,
            SHA,
          ])
        ).rows[0]?.id ?? "";
      const version = (
        await tx.query<{ registry_status: string; certified_at: string | null; draft_id: string }>(
          "select v.registry_status, v.certified_at, v.draft_id from public.certificate_versions v join public.sign_offs s on s.certificate_version_id = v.id where s.id = $1",
          [signOffId],
        )
      ).rows[0];
      const approvals = (
        await tx.query<{ n: number }>(
          "select count(*)::int as n from public.field_approvals a join public.sign_offs s on s.certificate_version_id = a.certificate_version_id where s.id = $1",
          [signOffId],
        )
      ).rows[0]?.n;
      const audit = (
        await tx.query<{ action: string }>(
          "select action from public.audit_log where tenant_id = $1 order by id",
          [tenantA],
        )
      ).rows.map((r) => r.action);
      return { draftId, signOffId, exportId, version, approvals, audit };
    });
    expect(result.signOffId).toMatch(/^[0-9a-f-]{36}$/);
    expect(result.exportId).toMatch(/^[0-9a-f-]{36}$/);
    expect(result.version).toEqual({
      registry_status: "Incomplete",
      certified_at: null,
      draft_id: result.draftId,
    });
    expect(result.approvals).toBe(2);
    expect(result.audit).toEqual(["SIGN_OFF", "EXPORT"]);
  });

  it("refuses to sign off another importer's draft", async () => {
    const draftId = await asUser(OWNER_A, (tx) => insertDraft(tx, tenantA));
    expect(
      await errorOf(() => asUser(OWNER_B, (tx) => tx.query(signOffSql, [draftId, APPROVALS, SHA]))),
    ).toContain("DRAFT_NOT_FOUND");
  });

  it("refuses a sign-off with zero approved fields", async () => {
    expect(
      await errorOf(() =>
        asUser(OWNER_A, async (tx) => {
          const draftId = await insertDraft(tx, tenantA);
          return tx.query(signOffSql, [draftId, "[]", SHA]);
        }),
      ),
    ).toMatch(/approved_field_count/);
  });

  it("refuses viewers even inside their own workspace", async () => {
    const draftId = await asUser(OWNER_A, (tx) => insertDraft(tx, tenantA));
    expect(
      await errorOf(() =>
        asUser(VIEWER_A, (tx) => tx.query(signOffSql, [draftId, APPROVALS, SHA])),
      ),
    ).toMatch(/row-level security/i);
  });

  it("refuses an export without a sign-off visible to the caller", async () => {
    const signOffId = await asUser(OWNER_A, async (tx) => {
      const draftId = await insertDraft(tx, tenantA);
      return (await tx.query<{ id: string }>(signOffSql, [draftId, APPROVALS, SHA])).rows[0]?.id;
    });
    expect(
      await errorOf(() =>
        asUser(OWNER_B, (tx) =>
          tx.query("select public.record_export($1, 'CSV_V3', $2)", [signOffId, SHA]),
        ),
      ),
    ).toContain("SIGN_OFF_NOT_FOUND");
  });

  it("keeps the prepared version immutable after sign-off", async () => {
    expect(
      await errorOf(() =>
        asUser(OWNER_A, (tx) =>
          tx.query(
            "update public.certificate_versions set registry_status = 'Complete' where tenant_id = $1",
            [tenantA],
          ),
        ),
      ),
    ).toMatch(/IMMUTABLE_RECORD|permission denied/);
  });
});
