import { describe, expect, it } from "vitest";
import {
  CpscAuthError,
  CpscClient,
  CpscIdempotencyLockError,
  CpscNullResponseError,
  CpscPayloadRejectedError,
  CpscTokenExpiredError,
  type FetchLike,
  INITIAL_STATUS_WAIT_MS,
  type ImportRequest,
  InMemoryIdempotencyStore,
  parseTokenExpiration,
} from "./client";
import { CPSC_API_BASE_URL, CPSC_ENDPOINTS } from "./endpoints";
import { parseImportError } from "./error-dictionary";
import type { ProductEntry } from "./payload";
import { reconcileTradeParty } from "./trade-parties";

const START = Date.parse("2026-12-30T12:00:00.000Z");

function fakeClock() {
  let now = START;
  const sleeps: number[] = [];
  return {
    sleeps,
    clock: {
      now: () => now,
      sleep: async (ms: number) => {
        sleeps.push(ms);
        now += ms;
      },
    },
    advance: (ms: number) => {
      now += ms;
    },
  };
}

type Call = {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: string;
  at: number;
};
type Responder = (call: Call) => { status?: number; body: unknown };

function fakeFetch(clock: { now(): number }, responder: Responder) {
  const calls: Call[] = [];
  const fetch: FetchLike = async (url, init) => {
    const call = { url, ...init, at: clock.now() };
    calls.push(call);
    const r = responder(call);
    return {
      status: r.status ?? 200,
      text: async () => (typeof r.body === "string" ? r.body : JSON.stringify(r.body)),
    };
  };
  return { fetch, calls };
}

function endpointOf(url: string): string {
  return new URL(url).pathname.replace("/efiling/api/", "");
}

const TOKEN_OK = {
  statusCode: "200",
  statusMessage: "OK",
  tokenExpiration: "2027-01-30 23:59:59.1234567 +00:00",
};

function entry(overrides: Partial<ProductEntry["coreProduct"]> = {}): ProductEntry {
  const blankParty = {
    gln: "",
    alternateId: "",
    name: "",
    addressLine1: "",
    addressLine2: "",
    aptNumber: "",
    city: "",
    stateProvince: "",
    country: "",
    postalCode: "",
    phone: "",
    email: "",
  };
  return {
    coreProduct: {
      versionId: "BS101-RED-V1",
      primaryProductId: "00812345001012",
      primaryProductIdType: "GTIN",
      identifiers: [{ identifier: "SKU-BS-101-RED", identType: "SKU" }],
      certificateType: "CPC",
      name: "Solid Beechwood Stacker Set",
      tradeBrandName: "",
      description: "",
      color: "Crimson Red / Natural",
      style: "",
      manufacturer: { ...blankParty, gln: "0812345000006", sbmId: "" },
      manufactureDate: "08/2026",
      productionStartDate: "",
      productionEndDate: "",
      lotNumber: "",
      lotNumberAssignedBy: "",
      lastTestDate: "09/11/2026",
      labs: [
        {
          type: "ITL",
          cpscId: "1099",
          ...blankParty,
          citationCodes: ["1303", "4.1"],
          testReportId: "EFSH26091234-CG-01-R1",
          testURL: "",
          testReportAccessKey: "",
          isComponent: "false",
          componentDescription: "",
        },
      ],
      exemptions: [],
      poc: { type: "Importer", ...blankParty },
      ...overrides,
    },
    directives: {
      productUpdate: "N",
      versionIdToUpdate: "",
      manufacturer: { isNew: "N", gln: "0812345000006", alternateId: "" },
      labs: [{ isNew: "N", gln: "", alternateId: "" }],
      poc: { isNew: "N", gln: "", alternateId: "" },
    },
  };
}

const request = (productList: ProductEntry[] = [entry()]): ImportRequest => ({
  certifierId: "brightblock",
  collectionId: "11111111-2222-3333-4444-999999999999",
  doCertify: false,
  productList,
});

function happyResponder(statuses: string[]): Responder {
  let i = 0;
  return (call) => {
    switch (endpointOf(call.url)) {
      case "getTokenExpiration":
        return { body: TOKEN_OK };
      case "import":
        return {
          body: {
            statusCode: "200",
            statusMessage: "OK",
            importId: "imp-1",
            importStatus: "Attempting to upload.",
          },
        };
      case "getImportStatus":
        return {
          body: {
            statusCode: "200",
            statusMessage: "OK",
            percentComplete: "50",
            importStatus: statuses[Math.min(i++, statuses.length - 1)],
          },
        };
      case "getImportLog":
        return {
          body: {
            statusCode: "200",
            statusMessage: "OK",
            productList: [
              {
                coreProduct: {},
                directives: {},
                validations: {
                  importedInd: "N",
                  errorDetectedInd: "Y",
                  errors: [
                    {
                      errorCode: "1025",
                      errorField: "versionId",
                      errorMessage: "The Certificate Version is invalid.",
                    },
                    {
                      errorCode: "2005",
                      errorField: "manufacturer.alternateId",
                      errorMessage:
                        "The Alternate ID for the Manufacturer is already being used by an existing Manufacturer.",
                    },
                    {
                      errorCode: "3006",
                      errorField: "labs[0].citationCodes",
                      errorMessage: "Lab 1 could not find citation 4.2.",
                    },
                  ],
                },
              },
            ],
          },
        };
      default:
        return { status: 404, body: "" };
    }
  };
}

describe("Gate 5 — CPSC API V4 client (mocked)", () => {
  it("exposes exactly the 11 API V4 endpoints under the CPSC base URL", () => {
    expect(Object.keys(CPSC_ENDPOINTS)).toEqual([
      "getCollections",
      "import",
      "getImportStatus",
      "getImportLog",
      "export",
      "exportAsync",
      "exportAsyncStatus",
      "exportAsyncData",
      "getCertificates",
      "getTradeParties",
      "getTokenExpiration",
    ]);
    expect(CPSC_API_BASE_URL).toBe("https://efiling.saferproducts.gov/efiling/api");
  });

  it("sends Authorization: Bearer <JWT> and X-API-Secret on every call", async () => {
    const { clock } = fakeClock();
    const { fetch, calls } = fakeFetch(clock, () => ({ body: TOKEN_OK }));
    const client = new CpscClient({
      credentials: { jwt: "eyJ.jwt.sig", secret: "s3cret" },
      fetch,
      clock,
      idempotency: new InMemoryIdempotencyStore(),
    });
    await client.getTokenExpiration();
    expect(calls[0]?.headers.Authorization).toBe("Bearer eyJ.jwt.sig");
    expect(calls[0]?.headers["X-API-Secret"]).toBe("s3cret");
    expect(calls[0]?.url).toBe(`${CPSC_API_BASE_URL}/getTokenExpiration`);
  });

  it("throttles to at most 5 requests in any 1-second window", async () => {
    const { clock } = fakeClock();
    const { fetch, calls } = fakeFetch(clock, () => ({ body: TOKEN_OK }));
    const client = new CpscClient({
      credentials: { jwt: "j", secret: "s" },
      fetch,
      clock,
      idempotency: new InMemoryIdempotencyStore(),
    });
    for (let i = 0; i < 17; i++) await client.getTokenExpiration();
    const times = calls.map((c) => c.at);
    for (const t of times)
      expect(times.filter((u) => u >= t && u < t + 1000).length).toBeLessThanOrEqual(5);
    expect(times.at(-1)).toBeGreaterThanOrEqual(START + 3000);
  });

  it("waits ≥2s before the first status check, backs off, and always fetches the import log", async () => {
    const { clock, sleeps } = fakeClock();
    const { fetch, calls } = fakeFetch(
      clock,
      happyResponder(["Uploading…", "Uploading…", "Complete"]),
    );
    const client = new CpscClient({
      credentials: { jwt: "j", secret: "s" },
      fetch,
      clock,
      idempotency: new InMemoryIdempotencyStore(),
    });
    const outcome = await client.runImport(request());
    const names = calls.map((c) => endpointOf(c.url));
    expect(names).toEqual([
      "getTokenExpiration",
      "import",
      "getImportStatus",
      "getImportStatus",
      "getImportStatus",
      "getImportLog",
    ]);
    const importAt = calls[1]?.at ?? 0;
    expect((calls[2]?.at ?? 0) - importAt).toBeGreaterThanOrEqual(INITIAL_STATUS_WAIT_MS);
    expect(sleeps.slice(0, 3)).toEqual([2000, 4000, 8000]);
    expect(new URL(calls[1]?.url ?? "").searchParams.get("doCertify")).toBe("false");
    expect(outcome.finalStatus).toBe("Complete");
    expect(outcome.rows[0]?.errors.map((e) => [e.code, e.category, e.inDictionary])).toEqual([
      ["1025", "CERTIFICATE_DATA", true],
      ["2005", "TRADE_PARTY_DATA", true],
      ["3006", "CITATION_EXCLUSION_TESTING", true],
    ]);
  });

  it("locks the payload after a null response and refuses to retry without touching the network", async () => {
    const { clock } = fakeClock();
    const responder: Responder = (call) =>
      endpointOf(call.url) === "import" ? { body: "null" } : { body: TOKEN_OK };
    const { fetch, calls } = fakeFetch(clock, responder);
    const client = new CpscClient({
      credentials: { jwt: "j", secret: "s" },
      fetch,
      clock,
      idempotency: new InMemoryIdempotencyStore(),
    });
    await expect(client.runImport(request())).rejects.toBeInstanceOf(CpscNullResponseError);
    const before = calls.length;
    await expect(client.runImport(request())).rejects.toBeInstanceOf(CpscIdempotencyLockError);
    expect(calls.length).toBe(before);
  });

  it("locks the payload when /import answers without an importId", async () => {
    const { clock } = fakeClock();
    const responder: Responder = (call) =>
      endpointOf(call.url) === "import" ? { body: { statusCode: "200" } } : { body: TOKEN_OK };
    const { fetch } = fakeFetch(clock, responder);
    const client = new CpscClient({
      credentials: { jwt: "j", secret: "s" },
      fetch,
      clock,
      idempotency: new InMemoryIdempotencyStore(),
    });
    await expect(client.runImport(request())).rejects.toBeInstanceOf(CpscNullResponseError);
    await expect(client.runImport(request())).rejects.toBeInstanceOf(CpscIdempotencyLockError);
  });

  it("parses tokenExpiration and refuses to import with an expiring token", async () => {
    expect(new Date(parseTokenExpiration("2023-12-31 23:59:59.1234567 +00:00")).toISOString()).toBe(
      "2023-12-31T23:59:59.123Z",
    );
    const { clock } = fakeClock();
    const responder: Responder = () => ({
      body: { ...TOKEN_OK, tokenExpiration: "2026-12-30 12:05:00.0000000 +00:00" },
    });
    const { fetch, calls } = fakeFetch(clock, responder);
    const client = new CpscClient({
      credentials: { jwt: "j", secret: "s" },
      fetch,
      clock,
      idempotency: new InMemoryIdempotencyStore(),
    });
    await expect(client.runImport(request())).rejects.toBeInstanceOf(CpscTokenExpiredError);
    expect(calls.map((c) => endpointOf(c.url))).toEqual(["getTokenExpiration"]);
  });

  it("maps 401/403 to an auth error", async () => {
    const { clock } = fakeClock();
    const { fetch } = fakeFetch(clock, () => ({ status: 403, body: "" }));
    const client = new CpscClient({
      credentials: { jwt: "j", secret: "s" },
      fetch,
      clock,
      idempotency: new InMemoryIdempotencyStore(),
    });
    await expect(client.getCollections()).rejects.toBeInstanceOf(CpscAuthError);
  });

  it("rejects non-Latin text and rows over 5,000 characters before any network call", async () => {
    const { clock } = fakeClock();
    const { fetch, calls } = fakeFetch(clock, () => ({ body: TOKEN_OK }));
    const client = new CpscClient({
      credentials: { jwt: "j", secret: "s" },
      fetch,
      clock,
      idempotency: new InMemoryIdempotencyStore(),
    });
    await expect(client.runImport(request([entry({ name: "积木套装" })]))).rejects.toBeInstanceOf(
      CpscPayloadRejectedError,
    );
    const huge = entry({
      labs: Array.from({ length: 5 }, (_, i) => ({
        ...entry().coreProduct.labs[0],
        cpscId: String(1100 + i),
        testReportId: "R".repeat(400),
        testURL: "U".repeat(400),
        testReportAccessKey: "K".repeat(400),
      })) as ProductEntry["coreProduct"]["labs"],
    });
    const err = await client.runImport(request([huge])).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CpscPayloadRejectedError);
    expect((err as CpscPayloadRejectedError).problems.map((p) => p.message).join()).toContain(
      "at most 5000",
    );
    expect(calls).toHaveLength(0);
  });

  it("never sends an ITL as a trade party", async () => {
    const { clock } = fakeClock();
    const { fetch, calls } = fakeFetch(clock, () => ({ body: TOKEN_OK }));
    const client = new CpscClient({
      credentials: { jwt: "j", secret: "s" },
      fetch,
      clock,
      idempotency: new InMemoryIdempotencyStore(),
    });
    const itlAsParty = entry({
      labs: [
        { ...entry().coreProduct.labs[0], name: "Some Lab", alternateId: "lab-1" },
      ] as ProductEntry["coreProduct"]["labs"],
    });
    await expect(client.runImport(request([itlAsParty]))).rejects.toBeInstanceOf(
      CpscPayloadRejectedError,
    );
    expect(calls).toHaveLength(0);
  });

  it("resolves dictionary categories and flags codes outside the dictionary", () => {
    expect(
      parseImportError({
        errorCode: "2027",
        errorField: "labs[1].cpscId",
        errorMessage: "Lab 2 was not found.",
      }),
    ).toMatchObject({
      category: "TRADE_PARTY_DATA",
      inDictionary: true,
      dictionaryMessage: "Lab <#> was not found.",
    });
    expect(parseImportError({ errorCode: "1999" })).toMatchObject({
      category: "CERTIFICATE_DATA",
      inDictionary: false,
    });
    expect(parseImportError({ errorCode: "9001" }).category).toBe("UNKNOWN");
  });

  it("reuses existing trade parties by GLN or Alternate ID instead of duplicating", () => {
    const existing = [
      {
        tradePartyType: "MANUFACTURER",
        tradePartyName: "Ningbo WoodCraft",
        gln: "",
        alternateId: "Ningbo-WoodCraft",
      },
    ];
    expect(
      reconcileTradeParty("MANUFACTURER", { gln: "", alternateId: "ningbo-woodcraft" }, existing)
        .isNew,
    ).toBe(false);
    expect(
      reconcileTradeParty("MANUFACTURER", { gln: "999", alternateId: "other" }, existing).isNew,
    ).toBe(true);
  });

  it("flags the 10,000 export cap and async 'result set too large' failures", async () => {
    const { clock } = fakeClock();
    const responder: Responder = (call) =>
      endpointOf(call.url) === "export"
        ? {
            body: {
              statusCode: "200",
              productList: Array.from({ length: 10_000 }, () => ({
                coreProduct: {},
                productMetadata: {},
              })),
            },
          }
        : { body: { statusCode: "200", exportStatus: "Failed: The result set is too large" } };
    const { fetch } = fakeFetch(clock, responder);
    const client = new CpscClient({
      credentials: { jwt: "j", secret: "s" },
      fetch,
      clock,
      idempotency: new InMemoryIdempotencyStore(),
    });
    expect((await client.export("c", "k")).atCap).toBe(true);
    expect(await client.exportAsyncStatus("e")).toMatchObject({
      failed: true,
      tooLarge: true,
      cap: 50_000,
    });
  });
});
