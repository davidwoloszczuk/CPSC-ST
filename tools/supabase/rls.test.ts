import fs from "node:fs";
import path from "node:path";
import { PGlite, type Transaction } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CertificateTypeSchema, FtzStatusSchema, REGISTRY_STATUSES } from "../../src/domain";

const MIGRATION = fs.readFileSync(
  path.join(process.cwd(), "supabase", "migrations", "0001_vault.sql"),
  "utf8",
);

const SUPABASE_AUTH_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
`;

const TENANT_A = "00000000-0000-4000-8000-00000000000a";
const TENANT_B = "00000000-0000-4000-8000-00000000000b";
const OWNER_A = "00000000-0000-4000-8000-0000000000a1";
const VIEWER_A = "00000000-0000-4000-8000-0000000000a2";
const OWNER_B = "00000000-0000-4000-8000-0000000000b1";
const FAMILY_A = "00000000-0000-4000-8000-0000000000fa";
const FAMILY_B = "00000000-0000-4000-8000-0000000000fb";
const SKU_A = "00000000-0000-4000-8000-0000000005a0";
const CERT_A = "00000000-0000-4000-8000-0000000000ca";
const VERSION_A = "00000000-0000-4000-8000-0000000001a0";
const SIGN_OFF_A = "00000000-0000-4000-8000-0000000002a0";
const SHA = "a".repeat(64);

let db: PGlite;

async function asUser<T>(userId: string, work: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.exec("set local role authenticated");
    await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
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

function checkListFor(column: string): string[] {
  const match = MIGRATION.match(
    new RegExp(`${column} text not null check \\(${column} in \\(([^)]*)\\)\\)`),
  );
  return [...(match?.[1] ?? "").matchAll(/'([^']*)'/g)].map((m) => m[1] ?? "");
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_AUTH_STUB);
  await db.exec(MIGRATION);
  await db.exec(`
    insert into public.tenants (id, name) values ('${TENANT_A}', 'Importer A'), ('${TENANT_B}', 'Importer B');
    insert into public.tenant_members (tenant_id, user_id, member_role) values
      ('${TENANT_A}', '${OWNER_A}', 'owner'),
      ('${TENANT_A}', '${VIEWER_A}', 'viewer'),
      ('${TENANT_B}', '${OWNER_B}', 'owner');
    insert into public.product_families (id, tenant_id, name) values
      ('${FAMILY_A}', '${TENANT_A}', 'Bath toys'), ('${FAMILY_B}', '${TENANT_B}', 'Ride-ons');
    insert into public.skus (id, tenant_id, family_id, sku) values ('${SKU_A}', '${TENANT_A}', '${FAMILY_A}', 'SKU-BS-101-RED');
    insert into public.certificates (id, tenant_id, sku_id, certificate_type) values ('${CERT_A}', '${TENANT_A}', '${SKU_A}', 'CPC');
    insert into public.certificate_versions
      (id, tenant_id, certificate_id, version_id, registry_status, certifier_name, certifier_id, test_records_poc, ftz_mode, ftz_admitted_on, record, created_at, retention_until)
      values ('${VERSION_A}', '${TENANT_A}', '${CERT_A}', 'v1', 'Complete', 'Importer A LLC', 'CERT-A', 'qa@example.com', 'ADMISSION', '2026-10-01', '{}'::jsonb, '2001-01-01', '2001-01-02');
    insert into public.sign_offs (id, tenant_id, certificate_version_id, signed_by, approved_field_count, record_sha256)
      values ('${SIGN_OFF_A}', '${TENANT_A}', '${VERSION_A}', '${OWNER_A}', 12, '${SHA}');
  `);
});

afterAll(async () => {
  await db.close();
});

describe("Supabase vault — schema mirrors the domain", () => {
  it("enables row-level security on every public table", async () => {
    const { rows } = await db.query<{ relname: string; relrowsecurity: boolean }>(
      "select relname, relrowsecurity from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'",
    );
    expect(rows.length).toBe(10);
    for (const row of rows) expect(row.relrowsecurity, row.relname).toBe(true);
  });

  it("uses the same enums as the domain schemas", () => {
    expect(checkListFor("registry_status")).toEqual([...REGISTRY_STATUSES]);
    expect(checkListFor("certificate_type")).toEqual([...CertificateTypeSchema.options]);
    expect(checkListFor("ftz_mode")).toEqual(
      FtzStatusSchema.options.map((o) => o.shape.mode.value),
    );
  });

  it("holds no customs-entry or classification columns", async () => {
    const { rows } = await db.query<{ column_name: string }>(
      "select column_name from information_schema.columns where table_schema = 'public'",
    );
    const banned = rows.filter((r) =>
      /hts|tariff|poa|entry_number|broker_fee/i.test(r.column_name),
    );
    expect(banned).toEqual([]);
  });

  it("never uses the vault schema that hosted Supabase reserves", () => {
    const dir = path.join(process.cwd(), "supabase", "migrations");
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql"));
    expect(files.length).toBeGreaterThanOrEqual(2);
    for (const file of files) {
      const sql = fs
        .readFileSync(path.join(dir, file), "utf8")
        .split("\n")
        .filter((line) => !line.trimStart().startsWith("--"))
        .join("\n");
      expect(sql, file).not.toMatch(/(?<![\w"])vault\s*\./i);
      expect(sql, file).not.toMatch(/\bschema\s+(if\s+not\s+exists\s+)?"?vault\b/i);
    }
  });

  it("keeps the RLS helper functions in the cpsc_vault schema", async () => {
    const { rows } = await db.query<{ proname: string }>(
      "select proname from pg_proc where pronamespace = 'cpsc_vault'::regnamespace order by proname",
    );
    expect(rows.map((r) => r.proname)).toEqual([
      "can_edit_tenant",
      "forbid_mutation",
      "is_tenant_member",
      "stamp_retention",
    ]);
  });
});

describe("Supabase vault — tenant isolation (row-level security)", () => {
  it("shows a member only their own tenant's rows", async () => {
    const families = await asUser(OWNER_A, (tx) =>
      tx.query<{ name: string }>("select name from public.product_families order by name"),
    );
    expect(families.rows.map((r) => r.name)).toEqual(["Bath toys"]);
    const versions = await asUser(OWNER_B, (tx) =>
      tx.query("select id from public.certificate_versions"),
    );
    expect(versions.rows).toEqual([]);
  });

  it("rejects writes into another tenant", async () => {
    const message = await errorOf(() =>
      asUser(OWNER_A, (tx) =>
        tx.query("insert into public.product_families (tenant_id, name) values ($1, 'Intruder')", [
          TENANT_B,
        ]),
      ),
    );
    expect(message).toMatch(/row-level security/);
  });

  it("rejects writes from viewers", async () => {
    const message = await errorOf(() =>
      asUser(VIEWER_A, (tx) =>
        tx.query(
          "insert into public.product_families (tenant_id, name) values ($1, 'Viewer write')",
          [TENANT_A],
        ),
      ),
    );
    expect(message).toMatch(/row-level security/);
  });

  it("blocks cross-tenant references through composite foreign keys", async () => {
    const message = await errorOf(() =>
      asUser(OWNER_A, (tx) =>
        tx.query("insert into public.skus (tenant_id, family_id, sku) values ($1, $2, 'SKU-X')", [
          TENANT_A,
          FAMILY_B,
        ]),
      ),
    );
    expect(message).toMatch(/foreign key/);
  });

  it("denies anonymous access entirely", async () => {
    const message = await errorOf(() =>
      db.transaction(async (tx) => {
        await tx.exec("set local role anon");
        await tx.query("select * from public.tenants");
      }),
    );
    expect(message).toMatch(/permission denied/);
  });
});

describe("Supabase vault — 5-year immutable records (16 CFR 1110.17)", () => {
  it("stamps retention five years after creation, ignoring caller-supplied dates", async () => {
    const { rows } = await db.query<{ ok: boolean }>(
      "select retention_until = created_at + interval '5 years' and created_at > now() - interval '1 hour' as ok from public.certificate_versions where id = $1",
      [VERSION_A],
    );
    expect(rows[0]?.ok).toBe(true);
  });

  it("refuses to update a certificate version, even for the table owner", async () => {
    const message = await errorOf(() =>
      db.query(
        "update public.certificate_versions set registry_status = 'Incomplete' where id = $1",
        [VERSION_A],
      ),
    );
    expect(message).toContain("IMMUTABLE_RECORD");
  });

  it("refuses to delete a version or sign-off inside the retention window", async () => {
    expect(
      await errorOf(() => db.query("delete from public.sign_offs where id = $1", [SIGN_OFF_A])),
    ).toContain("RETENTION_HOLD");
    expect(
      await errorOf(() =>
        db.query("delete from public.certificate_versions where id = $1", [VERSION_A]),
      ),
    ).toContain("RETENTION_HOLD");
  });

  it("refuses to truncate the vault", async () => {
    expect(await errorOf(() => db.exec("truncate public.field_approvals"))).toContain(
      "IMMUTABLE_RECORD",
    );
  });

  it("has no update or delete grant on append-only tables for signed-in users", async () => {
    const message = await errorOf(() =>
      asUser(OWNER_A, (tx) => tx.query("delete from public.field_approvals")),
    );
    expect(message).toMatch(/permission denied/);
  });
});

describe("Supabase vault — exports require an importer sign-off", () => {
  it("records an export that references an existing sign-off", async () => {
    const { rows } = await asUser(OWNER_A, (tx) =>
      tx.query<{ export_kind: string }>(
        "insert into public.exports (tenant_id, sign_off_id, export_kind, payload_sha256) values ($1, $2, 'CSV_V3', $3) returning export_kind",
        [TENANT_A, SIGN_OFF_A, SHA],
      ),
    );
    expect(rows[0]?.export_kind).toBe("CSV_V3");
  });

  it("rejects an export with no sign-off", async () => {
    const message = await errorOf(() =>
      asUser(OWNER_A, (tx) =>
        tx.query(
          "insert into public.exports (tenant_id, sign_off_id, export_kind, payload_sha256) values ($1, gen_random_uuid(), 'CSV_V3', $2)",
          [TENANT_A, SHA],
        ),
      ),
    );
    expect(message).toMatch(/foreign key/);
  });

  it("rejects a sign-off that approves zero fields", async () => {
    const message = await errorOf(() =>
      asUser(OWNER_A, (tx) =>
        tx.query(
          "insert into public.sign_offs (tenant_id, certificate_version_id, approved_field_count, record_sha256) values ($1, $2, 0, $3)",
          [TENANT_A, VERSION_A, SHA],
        ),
      ),
    );
    expect(message).toMatch(/check constraint/);
  });
});
