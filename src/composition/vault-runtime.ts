import { createHash } from "node:crypto";
import {
  type CookieAdapter,
  type ImporterIdentity,
  type StoredDraft,
  type VaultStore,
  createMyTenant,
  createSupabaseVaultStore,
  createVaultServerClient,
  exchangeAuthCode,
  resolveImporter,
  sendMagicLink,
  signOutImporter,
} from "@/integrations/supabase";
import { type AppMode, currentAppMode, llmSourceFromEnv, safeNextPath } from "./app-mode";
import {
  DEMO_IMPORTER_USER_ID,
  type ReviewDraft,
  buildReviewDraft,
  exportCsvV3,
  signOffDraft,
} from "./draft";
import { loadSyntheticLabSnapshot } from "./fixtures";
import { DEMO_TENANT_ID, demoVaultStore } from "./memory-store";
import type { TicReview } from "./tic-review";
import { type UploadOutcome, parseStoredReview, processPdfUpload } from "./upload-flow";

export type VaultAccess =
  | { kind: "allow" }
  | { kind: "redirect"; to: string; reason: "SIGN_IN_REQUIRED" | "ONBOARDING_REQUIRED" };

export const LIVE_VAULT_PREFIXES = ["/upload", "/onboarding"] as const;

export function isLiveVaultPath(pathname: string): boolean {
  return LIVE_VAULT_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export function decideVaultAccess(
  mode: AppMode["mode"],
  identity: ImporterIdentity,
  pathname: string,
): VaultAccess {
  if (mode === "demo" || !isLiveVaultPath(pathname)) return { kind: "allow" };
  if (identity.status === "anonymous")
    return {
      kind: "redirect",
      to: `/login?next=${encodeURIComponent(safeNextPath(pathname))}`,
      reason: "SIGN_IN_REQUIRED",
    };
  const onboarding = pathname === "/onboarding" || pathname.startsWith("/onboarding/");
  if (identity.status === "no-tenant" && !onboarding)
    return { kind: "redirect", to: "/onboarding", reason: "ONBOARDING_REQUIRED" };
  if (identity.status === "ready" && onboarding)
    return { kind: "redirect", to: "/upload", reason: "ONBOARDING_REQUIRED" };
  return { kind: "allow" };
}

export type VaultSession = {
  readonly mode: AppMode;
  readonly identity: ImporterIdentity;
  readonly store: VaultStore | null;
  readonly tenantId: string | null;
  readonly userId: string | null;
  readonly certifierName: string;
  readonly canEdit: boolean;
};

const DEMO_IDENTITY: ImporterIdentity = {
  status: "ready",
  userId: DEMO_IMPORTER_USER_ID,
  email: null,
  tenantId: DEMO_TENANT_ID,
  role: "owner",
};

export async function openVaultSession(
  cookies: CookieAdapter,
  mode: AppMode = currentAppMode(),
): Promise<VaultSession> {
  if (mode.mode === "demo")
    return {
      mode,
      identity: DEMO_IDENTITY,
      store: demoVaultStore(),
      tenantId: DEMO_TENANT_ID,
      userId: DEMO_IMPORTER_USER_ID,
      certifierName: "Demo importer",
      canEdit: true,
    };
  const client = createVaultServerClient(mode.supabase, cookies);
  const identity = await resolveImporter(client);
  if (identity.status !== "ready")
    return {
      mode,
      identity,
      store: null,
      tenantId: null,
      userId: identity.status === "no-tenant" ? identity.userId : null,
      certifierName: "",
      canEdit: false,
    };
  return {
    mode,
    identity,
    store: createSupabaseVaultStore(client),
    tenantId: identity.tenantId,
    userId: identity.userId,
    certifierName: identity.email ?? identity.userId,
    canEdit: identity.role !== "viewer",
  };
}

function liveClient(cookies: CookieAdapter, mode: AppMode = currentAppMode()) {
  return mode.mode === "live" ? createVaultServerClient(mode.supabase, cookies) : null;
}

export async function requestMagicLink(
  cookies: CookieAdapter,
  email: string,
  origin: string,
  next: string | null,
) {
  const mode = currentAppMode();
  const client = liveClient(cookies, mode);
  if (!client || mode.mode !== "live")
    return { ok: false as const, message: "Sign-in is turned off in demo mode." };
  const base = mode.siteUrl ?? origin;
  const callback = `${base}/auth/callback?next=${encodeURIComponent(safeNextPath(next))}`;
  return sendMagicLink(client, email, callback);
}

export async function completeMagicLink(cookies: CookieAdapter, code: string | null) {
  const client = liveClient(cookies);
  if (!client || !code) return { ok: false as const, message: "Missing sign-in code." };
  return exchangeAuthCode(client, code);
}

export async function signOutOfVault(cookies: CookieAdapter): Promise<void> {
  const client = liveClient(cookies);
  if (client) await signOutImporter(client);
}

export async function createWorkspace(cookies: CookieAdapter, name: string) {
  const client = liveClient(cookies);
  if (!client) return { ok: false as const, message: "Workspaces are not used in demo mode." };
  return createMyTenant(client, name);
}

export type UploadedDraftPage = {
  readonly draft: StoredDraft;
  readonly review: TicReview;
  readonly skuIndex: number;
  readonly reviewDraft: ReviewDraft;
};

export async function loadUploadedDraft(
  store: VaultStore,
  draftId: string,
  skuIndex: number,
  importerValues: Readonly<Record<string, string>> = {},
): Promise<UploadedDraftPage | null> {
  const draft = await store.getDraft(draftId);
  if (!draft) return null;
  const review = parseStoredReview(draft.review);
  if (!review) return null;
  const reviewDraft = buildReviewDraft(review, skuIndex, {
    importerDefaults: "blank",
    importerValues,
  });
  if (!reviewDraft) return null;
  return { draft, review, skuIndex, reviewDraft };
}

export type UploadedExportResult =
  | {
      ok: true;
      csv: string;
      filename: string;
      warnings: string[];
      signOffId: string;
      exportId: string;
    }
  | { ok: false; problems: string[] };

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

export async function exportUploadedDraft(input: {
  session: VaultSession;
  draftId: string;
  skuIndex: number;
  approvedPaths: readonly string[];
  importerValues: Readonly<Record<string, string>>;
  now: string;
}): Promise<UploadedExportResult> {
  const { session } = input;
  if (!session.store || !session.userId)
    return { ok: false, problems: ["Sign in to your workspace first."] };
  if (!session.canEdit)
    return { ok: false, problems: ["Viewers cannot sign off certificates in this workspace."] };
  const page = await loadUploadedDraft(
    session.store,
    input.draftId,
    input.skuIndex,
    input.importerValues,
  );
  if (!page) return { ok: false, problems: ["Draft not found in your workspace."] };
  const signed = signOffDraft(page.reviewDraft, input.approvedPaths, {
    userId: session.userId,
    at: input.now,
  });
  if (!signed.ok) return signed;
  const today = input.now.slice(0, 10);
  const exported = exportCsvV3([signed.certificate], {
    today,
    now: input.now,
    filename: `cpsc-csv-v3-${page.reviewDraft.sku.replace(/[^A-Za-z0-9-]+/g, "_")}.csv`,
  });
  if (!exported.ok) return exported;
  const record = signed.certificate.record;
  const approved = new Set(signed.certificate.approvedPaths);
  const approvals = page.reviewDraft.fields
    .filter((f) => approved.has(f.path))
    .map((f) => ({ path: f.path, value: f.value, provenance: f.provenance }));
  try {
    const signOffId = await session.store.recordSignOff({
      draftId: page.draft.id,
      family: record.tradeBrandName || record.productName,
      sku: page.reviewDraft.sku || record.primaryProductId,
      certificateType: record.certificateType,
      versionId: record.newVersionId,
      certifierName: session.certifierName,
      testRecordsPoc: session.certifierName,
      record,
      approvals,
      recordSha256: sha256(JSON.stringify(record)),
    });
    const exportId = await session.store.recordExport(signOffId, "CSV_V3", sha256(exported.csv));
    return { ...exported, signOffId, exportId };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, problems: [`The vault refused the sign-off: ${message}`] };
  }
}

export async function uploadPdfForSession(
  session: VaultSession,
  file: { fileName: string; size: number; bytes: Uint8Array; certificateType: "CPC" | "GCC" },
  today: string,
): Promise<UploadOutcome> {
  if (!session.store || !session.tenantId)
    return { ok: false, code: "VAULT_WRITE_FAILED", message: "Sign in to your workspace first." };
  if (!session.canEdit)
    return {
      ok: false,
      code: "VAULT_WRITE_FAILED",
      message: "Viewers cannot upload reports to this workspace.",
    };
  return processPdfUpload({
    ...file,
    today,
    tenantId: session.tenantId,
    store: session.store,
    llm: session.mode.llmEnabled ? llmSourceFromEnv(process.env) : null,
    labSnapshot: session.mode.mode === "demo" ? loadSyntheticLabSnapshot() : null,
  });
}
