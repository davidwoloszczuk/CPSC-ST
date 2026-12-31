import { z } from "zod";
import type { VaultClient } from "./clients";

export type CertificateKind = "CPC" | "GCC";

export type StoredDraft = {
  readonly id: string;
  readonly tenantId: string;
  readonly documentName: string;
  readonly documentSha256: string;
  readonly pageCount: number;
  readonly certificateType: CertificateKind;
  readonly review: unknown;
  readonly createdAt: string;
};

export type DraftSummary = Omit<StoredDraft, "review">;

export type NewDraft = {
  readonly documentName: string;
  readonly documentSha256: string;
  readonly pageCount: number;
  readonly certificateType: CertificateKind;
  readonly review: unknown;
};

export type ApprovalRecord = { path: string; value: string; provenance: unknown };

export type SignOffRecordInput = {
  readonly draftId: string;
  readonly family: string;
  readonly sku: string;
  readonly certificateType: CertificateKind;
  readonly versionId: string;
  readonly certifierName: string;
  readonly testRecordsPoc: string;
  readonly record: unknown;
  readonly approvals: readonly ApprovalRecord[];
  readonly recordSha256: string;
};

export type ExportKind = "CSV_V3" | "API_V4_IMPORT" | "BROKER_HANDOFF";

export interface VaultStore {
  readonly kind: "memory" | "supabase";
  saveDraft(tenantId: string, draft: NewDraft): Promise<StoredDraft>;
  getDraft(id: string): Promise<StoredDraft | null>;
  listDrafts(): Promise<DraftSummary[]>;
  recordSignOff(input: SignOffRecordInput): Promise<string>;
  recordExport(signOffId: string, kind: ExportKind, payloadSha256: string): Promise<string>;
}

export class VaultError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "VaultError";
  }
}

const DraftRowSchema = z.object({
  id: z.string().uuid(),
  tenant_id: z.string().uuid(),
  document_name: z.string(),
  document_sha256: z.string().regex(/^[0-9a-f]{64}$/),
  page_count: z.number().int().positive(),
  certificate_type: z.enum(["CPC", "GCC"]),
  review: z.unknown().optional(),
  created_at: z.string(),
});

const UuidSchema = z.string().uuid();
const DRAFT_SUMMARY_COLUMNS =
  "id, tenant_id, document_name, document_sha256, page_count, certificate_type, created_at";

function toDraft(row: unknown): StoredDraft {
  const r = DraftRowSchema.parse(row);
  return {
    id: r.id,
    tenantId: r.tenant_id,
    documentName: r.document_name,
    documentSha256: r.document_sha256,
    pageCount: r.page_count,
    certificateType: r.certificate_type,
    review: r.review ?? null,
    createdAt: r.created_at,
  };
}

function summaryOf(draft: StoredDraft): DraftSummary {
  const { review: _review, ...summary } = draft;
  return summary;
}

function vaultError(error: { message: string; code?: string }): VaultError {
  const coded = /^([A-Z_]{3,}):/.exec(error.message);
  return new VaultError(coded?.[1] ?? error.code ?? "VAULT_ERROR", error.message);
}

export function createSupabaseVaultStore(client: VaultClient): VaultStore {
  return {
    kind: "supabase",
    async saveDraft(tenantId, draft) {
      const { data, error } = await client
        .from("drafts")
        .insert({
          tenant_id: tenantId,
          document_name: draft.documentName,
          document_sha256: draft.documentSha256,
          page_count: draft.pageCount,
          certificate_type: draft.certificateType,
          review: draft.review,
        })
        .select()
        .single();
      if (error) throw vaultError(error);
      return toDraft(data);
    },
    async getDraft(id) {
      if (!UuidSchema.safeParse(id).success) return null;
      const { data, error } = await client.from("drafts").select().eq("id", id).maybeSingle();
      if (error) throw vaultError(error);
      return data ? toDraft(data) : null;
    },
    async listDrafts() {
      const { data, error } = await client
        .from("drafts")
        .select(DRAFT_SUMMARY_COLUMNS)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw vaultError(error);
      return (data ?? []).map((row) => summaryOf(toDraft(row)));
    },
    async recordSignOff(input) {
      const { data, error } = await client.rpc("record_sign_off", {
        p_draft_id: input.draftId,
        p_family: input.family,
        p_sku: input.sku,
        p_certificate_type: input.certificateType,
        p_version_id: input.versionId,
        p_certifier_name: input.certifierName,
        p_test_records_poc: input.testRecordsPoc,
        p_record: input.record,
        p_approvals: input.approvals,
        p_record_sha256: input.recordSha256,
      });
      if (error) throw vaultError(error);
      return UuidSchema.parse(data);
    },
    async recordExport(signOffId, kind, payloadSha256) {
      const { data, error } = await client.rpc("record_export", {
        p_sign_off_id: signOffId,
        p_kind: kind,
        p_payload_sha256: payloadSha256,
      });
      if (error) throw vaultError(error);
      return UuidSchema.parse(data);
    },
  };
}
