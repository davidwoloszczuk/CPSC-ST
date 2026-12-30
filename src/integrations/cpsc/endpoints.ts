/** CPSC eFiling API Specifications V4: the API resides at efiling.saferproducts.gov under /efiling/api. */
export const CPSC_API_BASE_URL = "https://efiling.saferproducts.gov/efiling/api";

export const CPSC_ENDPOINTS = {
  getCollections: { method: "GET", quote: "getCollections (GET)" },
  import: { method: "POST", quote: "import (POST)" },
  getImportStatus: { method: "GET", quote: "getImportStatus (GET)" },
  getImportLog: { method: "GET", quote: "getImportLog (GET)" },
  export: { method: "GET", quote: "export (GET)" },
  exportAsync: { method: "GET", quote: "exportAsync (GET)" },
  exportAsyncStatus: { method: "GET", quote: "exportAsyncStatus (GET)" },
  exportAsyncData: { method: "GET", quote: "exportAsyncData (GET)" },
  getCertificates: { method: "POST", quote: "getCertificates (POST)" },
  getTradeParties: { method: "GET", quote: "getTradeParties (GET)" },
  getTokenExpiration: { method: "GET", quote: "getTokenExpiration (GET)" },
} as const;

export type CpscEndpoint = keyof typeof CPSC_ENDPOINTS;

export const API_PRIMARY_PRODUCT_ID_TYPES = [
  "GTIN",
  "UPC",
  "SKU",
  "Model #",
  "Serial #",
  "Registered #",
  "Alternate ID",
] as const;
export const API_POC_TYPES = ["Importer", "Manufacturer", "Laboratory", "Broker", "Other"] as const;
export const API_LAB_TYPES = ["ITL", "LAB"] as const;
export const API_LOT_ASSIGNED_BY = ["Manufacturer", "Seller"] as const;
export const API_EXPORT_DATE_TYPES = [
  "Last Test Date",
  "Manufacture Date",
  "Production Start Date",
  "Create Date",
] as const;
export const API_EXPORT_STATUS_FILTERS = [
  "Complete",
  "Incomplete",
  "Awaiting Certification",
] as const;
export const API_EXPORT_VISIBILITY = ["Visible", "Archived", "Both"] as const;
export const API_TRADE_PARTY_TYPES = [
  "All",
  "Manufacturer",
  "Laboratory",
  "Point of Contact",
] as const;
export const API_EXPORT_SYNC_MAX = 10_000;
export const API_EXPORT_ASYNC_MAX = 50_000;

export const API_SPEC_QUOTES = {
  primaryProductIdTypes:
    "Acceptable values: GTIN, UPC, SKU, Model #, Serial #, Registered #, Alternate ID",
  pocTypes: 'Acceptable values: "Importer", "Manufacturer", "Laboratory", "Broker" or "Other".',
  labTypes: ['The type of lab. Acceptable values are: "ITL" and', '"LAB".'],
  lotAssignedBy: [
    "provided, the other becomes mandatory. Valid",
    'values for lotNumberAssignedBy are "Manufacturer" and "Seller".',
  ],
  exportDateTypes:
    'Type of Date (String of "Last Test Date", "Manufacture Date", "Production Start Date", or "Create Date"',
  exportVisibility: "Visibility filter (String of “Visible”, “Archived” or “Both”",
  tradePartyTypes:
    "Trade Party Type (String of “All”, “Manufacturer”, “Laboratory” or “Point of Contact”",
  exportSyncMax: "This call can only retrieve a maximum of 10,000 product certificates at one time",
  exportAsyncMax: "This call can retrieve a maximum of 50,000 product certificates at one time.",
  nullResponse:
    "null errors are not always an indication that no data was ingested by the Product Registry",
  pollBeforeLog:
    "It is recommended that users poll getImportStatus until a status of “Complete” is returned before attempting to retrieve an import log from this endpoint.",
  lastTestDateQuirk:
    "the Product Registry currently requires a date be provided in this field, so the date of upload can be used instead",
  apiPhoneLimit: "Phone number of the manufacturer. 20",
} as const;
