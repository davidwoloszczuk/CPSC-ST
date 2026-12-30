import { createHash } from "node:crypto";
import type { z } from "zod";
import type { CpscCredentials } from "./credentials";
import {
  API_EXPORT_ASYNC_MAX,
  type API_EXPORT_DATE_TYPES,
  type API_EXPORT_STATUS_FILTERS,
  API_EXPORT_SYNC_MAX,
  type API_EXPORT_VISIBILITY,
  type API_TRADE_PARTY_TYPES,
  CPSC_API_BASE_URL,
  CPSC_ENDPOINTS,
  type CpscEndpoint,
} from "./endpoints";
import { type ImportError, parseImportError } from "./error-dictionary";
import {
  CollectionsResponseSchema,
  ExportAsyncResponseSchema,
  ExportAsyncStatusResponseSchema,
  ExportResponseSchema,
  ImportLogResponseSchema,
  ImportResponseSchema,
  ImportStatusResponseSchema,
  MAX_CERTIFICATE_ENTRY_CHARACTERS,
  type ProductEntry,
  ProductEntrySchema,
  TokenExpirationResponseSchema,
  TradePartiesResponseSchema,
} from "./payload";
import { type Clock, SlidingWindowRateLimiter } from "./rate-limiter";

export type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string },
) => Promise<{
  status: number;
  text(): Promise<string>;
}>;

export class CpscAuthError extends Error {
  readonly kind = "AUTH";
}
export class CpscNullResponseError extends Error {
  readonly kind = "NULL_RESPONSE";
}
export class CpscIdempotencyLockError extends Error {
  readonly kind = "IDEMPOTENCY_LOCK";
}
export class CpscTokenExpiredError extends Error {
  readonly kind = "TOKEN_EXPIRED";
}
export class CpscPayloadRejectedError extends Error {
  readonly kind = "PAYLOAD_REJECTED";
  constructor(
    message: string,
    readonly problems: readonly { index: number; message: string }[],
  ) {
    super(message);
  }
}
export class CpscHttpError extends Error {
  readonly kind = "HTTP";
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export type IdempotencyEntry =
  | { state: "IN_FLIGHT"; at: number }
  | { state: "SUBMITTED"; importId: string; at: number }
  | { state: "UNCERTAIN"; at: number; reason: string };

export interface IdempotencyStore {
  get(key: string): Promise<IdempotencyEntry | undefined>;
  set(key: string, entry: IdempotencyEntry): Promise<void>;
}

export class InMemoryIdempotencyStore implements IdempotencyStore {
  private readonly entries = new Map<string, IdempotencyEntry>();
  async get(key: string) {
    return this.entries.get(key);
  }
  async set(key: string, entry: IdempotencyEntry) {
    this.entries.set(key, entry);
  }
}

export type CpscClientOptions = {
  credentials: CpscCredentials;
  fetch: FetchLike;
  clock: Clock;
  idempotency: IdempotencyStore;
  minTokenValidityMs?: number;
};

export type ImportRequest = {
  certifierId: string;
  collectionId: string;
  doCertify: false;
  productList: readonly ProductEntry[];
};

export type ImportOutcome = {
  importId: string;
  finalStatus: string;
  statusChecks: number;
  log: z.infer<typeof ImportLogResponseSchema>;
  rows: { index: number; imported: boolean; errors: ImportError[] }[];
};

export type ExportFilters = {
  typeOfDate?: (typeof API_EXPORT_DATE_TYPES)[number];
  startDate?: string;
  endDate?: string;
  status?: (typeof API_EXPORT_STATUS_FILTERS)[number];
  visibility?: (typeof API_EXPORT_VISIBILITY)[number];
  searchTerm?: string;
};

/** CPSC support ticket #26404: wait at least 2 seconds after /import before the first status check. */
export const INITIAL_STATUS_WAIT_MS = 2000;
const MAX_STATUS_BACKOFF_MS = 30_000;
const MAX_STATUS_CHECKS = 20;

export function parseTokenExpiration(value: string): number {
  const m = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})(?:\.(\d+))? ([+-]\d{2}:\d{2})$/.exec(
    value.trim(),
  );
  if (!m) throw new Error(`Unrecognized tokenExpiration format: "${value}"`);
  const ms = (m[3] ?? "").padEnd(3, "0").slice(0, 3);
  const parsed = Date.parse(`${m[1]}T${m[2]}.${ms}${m[4]}`);
  if (Number.isNaN(parsed)) throw new Error(`Invalid tokenExpiration: "${value}"`);
  return parsed;
}

export function payloadKey(request: ImportRequest): string {
  return createHash("sha256")
    .update(JSON.stringify([request.certifierId, request.collectionId, request.productList]))
    .digest("hex");
}

export function validateProductList(
  productList: readonly ProductEntry[],
): { index: number; message: string }[] {
  const problems: { index: number; message: string }[] = [];
  productList.forEach((entry, index) => {
    const parsed = ProductEntrySchema.safeParse(entry);
    if (!parsed.success) {
      for (const issue of parsed.error.issues)
        problems.push({ index, message: `${issue.path.join(".")}: ${issue.message}` });
    }
    const size = JSON.stringify(entry).length;
    if (size > MAX_CERTIFICATE_ENTRY_CHARACTERS) {
      problems.push({
        index,
        message: `Certificate entry is ${size} characters; CPSC accepts at most ${MAX_CERTIFICATE_ENTRY_CHARACTERS} per certificate (CPSC support ticket #26404).`,
      });
    }
  });
  return problems;
}

export class CpscClient {
  private readonly limiter: SlidingWindowRateLimiter;

  constructor(private readonly options: CpscClientOptions) {
    this.limiter = new SlidingWindowRateLimiter(options.clock);
  }

  private async call<S extends z.ZodTypeAny>(
    endpoint: CpscEndpoint,
    schema: S,
    query: Record<string, string | boolean | undefined> = {},
    body?: unknown,
  ): Promise<z.infer<S>> {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) if (v !== undefined) params.set(k, String(v));
    const qs = params.toString();
    const url = `${CPSC_API_BASE_URL}/${endpoint}${qs ? `?${qs}` : ""}`;
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.options.credentials.jwt}`,
      "X-API-Secret": this.options.credentials.secret,
      Accept: "application/json",
    };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    await this.limiter.acquire();
    const response = await this.options.fetch(url, {
      method: CPSC_ENDPOINTS[endpoint].method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (response.status === 401 || response.status === 403) {
      throw new CpscAuthError(
        `CPSC rejected the token for /${endpoint} (HTTP ${response.status}). Ask the importer to generate a new eFiling API token.`,
      );
    }
    const raw = await response.text();
    if (response.status >= 400)
      throw new CpscHttpError(`/${endpoint} failed with HTTP ${response.status}.`, response.status);
    const trimmed = raw.trim();
    if (trimmed === "" || trimmed === "null") {
      throw new CpscNullResponseError(`/${endpoint} returned a null response.`);
    }
    const parsed = schema.safeParse(JSON.parse(trimmed));
    if (!parsed.success)
      throw new CpscHttpError(
        `/${endpoint} returned an unexpected shape: ${parsed.error.message}`,
        response.status,
      );
    return parsed.data;
  }

  getCollections() {
    return this.call("getCollections", CollectionsResponseSchema);
  }

  async getTokenExpiration(): Promise<{ raw: string; expiresAt: number }> {
    const r = await this.call("getTokenExpiration", TokenExpirationResponseSchema);
    return { raw: r.tokenExpiration, expiresAt: parseTokenExpiration(r.tokenExpiration) };
  }

  async assertTokenValid(): Promise<number> {
    const { expiresAt, raw } = await this.getTokenExpiration();
    const margin = this.options.minTokenValidityMs ?? 10 * 60_000;
    if (expiresAt - this.options.clock.now() < margin) {
      throw new CpscTokenExpiredError(
        `The CPSC API token expires at ${raw}; generate a new token before uploading.`,
      );
    }
    return expiresAt;
  }

  getImportStatus(importId: string) {
    return this.call("getImportStatus", ImportStatusResponseSchema, { importId });
  }

  getImportLog(importId: string, errorsOnly = false) {
    return this.call("getImportLog", ImportLogResponseSchema, {
      importId,
      errorsOnly: String(errorsOnly),
    });
  }

  async export(certifierId: string, collectionId: string, filters: ExportFilters = {}) {
    const r = await this.call("export", ExportResponseSchema, {
      certifierId,
      collectionId,
      ...filters,
    });
    return { ...r, atCap: r.productList.length >= API_EXPORT_SYNC_MAX, cap: API_EXPORT_SYNC_MAX };
  }

  exportAsync(certifierId: string, collectionId: string, filters: ExportFilters = {}) {
    return this.call("exportAsync", ExportAsyncResponseSchema, {
      certifierId,
      collectionId,
      ...filters,
    });
  }

  async exportAsyncStatus(exportId: string) {
    const r = await this.call("exportAsyncStatus", ExportAsyncStatusResponseSchema, { exportId });
    const status = r.exportStatus.toLowerCase();
    return {
      ...r,
      completed: status === "completed" || status === "downloaded",
      failed: status.startsWith("failed"),
      tooLarge: status === "failed: the result set is too large",
      cap: API_EXPORT_ASYNC_MAX,
    };
  }

  exportAsyncData(exportId: string) {
    return this.call("exportAsyncData", ExportResponseSchema, { exportId });
  }

  getCertificates(
    certifierId: string,
    collectionId: string,
    tuples: readonly { productId: string; version: string }[],
  ) {
    return this.call(
      "getCertificates",
      ExportResponseSchema,
      { certifierId, collectionId },
      tuples,
    );
  }

  getTradeParties(
    certifierId: string,
    collectionId: string | undefined,
    tradePartyType: (typeof API_TRADE_PARTY_TYPES)[number] = "All",
  ) {
    return this.call("getTradeParties", TradePartiesResponseSchema, {
      certifierId,
      collectionId,
      tradePartyType,
    });
  }

  async runImport(request: ImportRequest): Promise<ImportOutcome> {
    const problems = validateProductList(request.productList);
    if (problems.length > 0) {
      throw new CpscPayloadRejectedError(
        "Payload rejected before upload; nothing was sent to CPSC.",
        problems,
      );
    }
    const key = payloadKey(request);
    const prior = await this.options.idempotency.get(key);
    if (prior?.state === "UNCERTAIN" || prior?.state === "IN_FLIGHT") {
      throw new CpscIdempotencyLockError(
        "A previous upload of this exact payload got no usable response, so CPSC may already have ingested it. Retrying would cause Version ID errors. Check the collection with export/getCertificates, then contact EFilingSupport@cpsc.gov with the payload before releasing the lock.",
      );
    }
    if (prior?.state === "SUBMITTED") {
      throw new CpscIdempotencyLockError(
        `This exact payload was already submitted as import ${prior.importId}; check its import log instead of re-uploading.`,
      );
    }
    await this.assertTokenValid();
    await this.options.idempotency.set(key, { state: "IN_FLIGHT", at: this.options.clock.now() });
    let importId: string | undefined;
    try {
      const response = await this.call(
        "import",
        ImportResponseSchema,
        { certifierId: request.certifierId, collectionId: request.collectionId, doCertify: false },
        { productList: request.productList },
      );
      importId = response.importId;
    } catch (error) {
      if (error instanceof CpscAuthError) {
        await this.options.idempotency.set(key, {
          state: "UNCERTAIN",
          at: this.options.clock.now(),
          reason: "auth error during import",
        });
        throw error;
      }
      await this.options.idempotency.set(key, {
        state: "UNCERTAIN",
        at: this.options.clock.now(),
        reason: error instanceof Error ? error.message : "unknown error",
      });
      throw error instanceof CpscNullResponseError
        ? error
        : new CpscNullResponseError(`Import outcome unknown: ${String(error)}`);
    }
    if (!importId) {
      await this.options.idempotency.set(key, {
        state: "UNCERTAIN",
        at: this.options.clock.now(),
        reason: "no importId returned",
      });
      throw new CpscNullResponseError(
        "/import returned no importId; the upload outcome is unknown and the payload is now locked.",
      );
    }
    await this.options.idempotency.set(key, {
      state: "SUBMITTED",
      importId,
      at: this.options.clock.now(),
    });

    await this.options.clock.sleep(INITIAL_STATUS_WAIT_MS);
    let wait = INITIAL_STATUS_WAIT_MS;
    let finalStatus = "";
    let statusChecks = 0;
    while (statusChecks < MAX_STATUS_CHECKS) {
      const status = await this.getImportStatus(importId);
      statusChecks++;
      finalStatus = status.importStatus;
      if (/^complete$/i.test(finalStatus) || /^failed$/i.test(finalStatus)) break;
      wait = Math.min(wait * 2, MAX_STATUS_BACKOFF_MS);
      await this.options.clock.sleep(wait);
    }
    const log = await this.getImportLog(importId);
    const rows = log.productList.map((entry, index) => ({
      index,
      imported: entry.validations?.importedInd === "Y",
      errors: (entry.validations?.errors ?? []).map(parseImportError),
    }));
    return { importId, finalStatus, statusChecks, log, rows };
  }
}
