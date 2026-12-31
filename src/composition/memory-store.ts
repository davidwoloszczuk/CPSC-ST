import { randomUUID } from "node:crypto";
import type {
  DraftSummary,
  ExportKind,
  SignOffRecordInput,
  StoredDraft,
  VaultStore,
} from "@/integrations/supabase";

export const DEMO_TENANT_ID = "00000000-0000-4000-8000-0000000de000";
const MAX_DEMO_DRAFTS = 50;

export type MemorySignOff = SignOffRecordInput & { id: string };
export type MemoryExport = {
  id: string;
  signOffId: string;
  kind: ExportKind;
  payloadSha256: string;
};

export type MemoryVaultStore = VaultStore & {
  readonly signOffs: readonly MemorySignOff[];
  readonly exports: readonly MemoryExport[];
};

export function createMemoryVaultStore(
  tenantId: string = DEMO_TENANT_ID,
  clock: () => string = () => new Date().toISOString(),
): MemoryVaultStore {
  const drafts = new Map<string, StoredDraft>();
  const signOffs: MemorySignOff[] = [];
  const exports: MemoryExport[] = [];
  return {
    kind: "memory",
    signOffs,
    exports,
    async saveDraft(forTenant, draft) {
      if (forTenant !== tenantId) throw new Error("TENANT_MISMATCH: demo store has one tenant.");
      const stored: StoredDraft = { ...draft, id: randomUUID(), tenantId, createdAt: clock() };
      drafts.set(stored.id, stored);
      while (drafts.size > MAX_DEMO_DRAFTS) {
        const oldest = drafts.keys().next().value;
        if (oldest === undefined) break;
        drafts.delete(oldest);
      }
      return stored;
    },
    async getDraft(id) {
      return drafts.get(id) ?? null;
    },
    async listDrafts(): Promise<DraftSummary[]> {
      return [...drafts.values()].reverse().map(({ review: _review, ...summary }) => summary);
    },
    async recordSignOff(input) {
      if (!drafts.has(input.draftId)) throw new Error("DRAFT_NOT_FOUND: no such draft.");
      if (input.approvals.length === 0) throw new Error("APPROVALS_REQUIRED: nothing approved.");
      const id = randomUUID();
      signOffs.push({ ...input, id });
      return id;
    },
    async recordExport(signOffId, kind, payloadSha256) {
      if (!signOffs.some((s) => s.id === signOffId))
        throw new Error("SIGN_OFF_NOT_FOUND: exports need a sign-off.");
      const id = randomUUID();
      exports.push({ id, signOffId, kind, payloadSha256 });
      return id;
    },
  };
}

const DEMO_STORE_KEY = Symbol.for("cpsc-efiling.demo-vault-store");

export function demoVaultStore(): MemoryVaultStore {
  const holder = globalThis as typeof globalThis & { [DEMO_STORE_KEY]?: MemoryVaultStore };
  holder[DEMO_STORE_KEY] ??= createMemoryVaultStore();
  return holder[DEMO_STORE_KEY];
}
