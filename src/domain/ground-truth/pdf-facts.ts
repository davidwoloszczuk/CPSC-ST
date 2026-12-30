export type PdfTextFile =
  | "User-Guide-for-CSV-Upload_V3.txt"
  | "eFiling-API-Specifications_V4.txt"
  | "20260928eFilingCitationTestingExclusionDisclaimGuidance.txt";

export type PdfFact = { readonly id: string; readonly file: PdfTextFile; readonly quote: string };

const GUIDE: PdfTextFile = "User-Guide-for-CSV-Upload_V3.txt";
const API: PdfTextFile = "eFiling-API-Specifications_V4.txt";
const CITATIONS: PdfTextFile = "20260928eFilingCitationTestingExclusionDisclaimGuidance.txt";

export const PDF_FACTS: readonly PdfFact[] = [
  {
    id: "csv.noCommas",
    file: GUIDE,
    quote: "users must remove all commas from their certificate data",
  },
  { id: "csv.textDates", file: GUIDE, quote: 'manually set the relevant cells to "Text" format' },
  {
    id: "csv.nolExclusions",
    file: GUIDE,
    quote:
      'users should include a laboratory of type "NOL" and provide the relevant testing exclusion codes in the corresponding "Lab [#] Citation Codes" column',
  },
  { id: "csv.semicolon", file: GUIDE, quote: "be separated by a semi-colon." },
  {
    id: "csv.extraLabColumns",
    file: GUIDE,
    quote:
      "you can add more by inserting additional columns and updating the header labels accordingly",
  },
  {
    id: "csv.gracePeriodBlocksVersion",
    file: GUIDE,
    quote:
      "A new version cannot currently be created via CSV upload if the existing certificate is still within its 48-hour editing grace period.",
  },
  {
    id: "csv.updateStatuses",
    file: GUIDE,
    quote:
      'The certificate is in "Complete" status but its 48-hour editing grace period is still active.',
  },
  {
    id: "csv.newVersionRequiresComplete",
    file: GUIDE,
    quote: 'The existing certificate must be in "Complete" status.',
  },
  {
    id: "csv.limit.newVersionId",
    file: GUIDE,
    quote: "New Version ID The desired version identifier for a new or Alphanumeric 19",
  },
  {
    id: "csv.limit.primaryProductId",
    file: GUIDE,
    quote: "Primary Product ID of which must be specified in the next Alphanumeric 19",
  },
  {
    id: "csv.limit.productName",
    file: GUIDE,
    quote: "Product Name (Model) The name of the product. Alphanumeric 250",
  },
  {
    id: "csv.limit.manufacturerId",
    file: GUIDE,
    quote: "uploaded. More details on the requirements Alphanumeric 50",
  },
  {
    id: "csv.limit.currentVersionId",
    file: GUIDE,
    quote: 'Current Version Required if "Product Update" value is "Y" Alphanumeric 19',
  },
  { id: "csv.limit.mfrName", file: GUIDE, quote: "Manufacturer 100 Name" },
  { id: "csv.limit.mfrAddress1", file: GUIDE, quote: "Manufacturer 100 Address Line 1" },
  {
    id: "csv.limit.mfrAddress2",
    file: GUIDE,
    quote: "the product—including name, full address and contact 100 Address Line 2",
  },
  { id: "csv.limit.mfrApt", file: GUIDE, quote: "Apt/Suite 10 Number" },
  {
    id: "csv.limit.mfrCity",
    file: GUIDE,
    quote: "exists within the destination Product Collection, these fields can 50 City",
  },
  {
    id: "csv.limit.mfrState",
    file: GUIDE,
    quote: "provided in the appropriate field. 100 State/Province",
  },
  {
    id: "csv.limit.mfrCountry",
    file: GUIDE,
    quote: "If name, address or contact information is provided on a row 50 County",
  },
  {
    id: "csv.limit.mfrZip",
    file: GUIDE,
    quote: '"N" (for no), that information will be ignored and the trade party 10 Zip/Postal Code',
  },
  {
    id: "csv.limit.mfrPhone",
    file: GUIDE,
    quote: "associated with the product certificate. 50 Phone",
  },
  { id: "csv.limit.mfrEmail", file: GUIDE, quote: "Manufacturer 50 Email" },
  {
    id: "csv.limit.labAltId",
    file: GUIDE,
    quote: 'One of these fields is required if "Lab {#} Type" is "LAB". Alphanumeric 50',
  },
  {
    id: "csv.limit.labName",
    file: GUIDE,
    quote: "Lab {#} Name All mandatory identifying information for a laboratory that 100",
  },
  {
    id: "csv.limit.labAddress1",
    file: GUIDE,
    quote: "Lab {#} Address conducted testing of a product—including name, full address 100",
  },
  {
    id: "csv.limit.labCity",
    file: GUIDE,
    quote: "Lab {#} City provided in the appropriate field. 50",
  },
  {
    id: "csv.limit.labCountry",
    file: GUIDE,
    quote: 'Lab {#} Country where the value of "Lab {#} Is New?" is left blank or set to "N" 50',
  },
  {
    id: "csv.limit.labAddress2",
    file: GUIDE,
    quote: 'Lab {#} Address New?" is submitted with a value of "Y" (for yes). 100 Line 2',
  },
  {
    id: "csv.limit.labApt",
    file: GUIDE,
    quote: "Apt/Suite within the destination Product Collection, these fields can be 10 Number",
  },
  {
    id: "csv.limit.labState",
    file: GUIDE,
    quote:
      "Lab {#} 100 State/Province If name, address or contact information is provided on a row",
  },
  {
    id: "csv.limit.labZip",
    file: GUIDE,
    quote:
      "Lab {#} (for no), that information will be ignored and the trade party 10 Zip/Postal Code",
  },
  {
    id: "csv.limit.labPhone",
    file: GUIDE,
    quote: "Lab {#} Phone associated with the product certificate. 50",
  },
  { id: "csv.limit.labEmail", file: GUIDE, quote: "Lab {#} Email 50" },
  { id: "csv.limit.pocAltId", file: GUIDE, quote: "POC Alternate 50 ID" },
  {
    id: "csv.limit.pocGln",
    file: GUIDE,
    quote: "POC GLN Test Result Records—including name, full address and contact 50",
  },
  {
    id: "csv.limit.pocName",
    file: GUIDE,
    quote: 'POC Name information—is required to be provided if "Point of Contact 100',
  },
  {
    id: "csv.limit.pocAddress1",
    file: GUIDE,
    quote: 'POC Address (POC) for Test Result Records" contains a value of "Other", and 100 Line 1',
  },
  { id: "csv.limit.pocAddress2", file: GUIDE, quote: "POC Address 100 Line 2" },
  {
    id: "csv.limit.pocApt",
    file: GUIDE,
    quote:
      "POC Apt/Suite already exists within the destination Product Collection, these Free text 10 Number",
  },
  {
    id: "csv.limit.pocCity",
    file: GUIDE,
    quote: "POC City that entry is provided in the appropriate field. 50",
  },
  { id: "csv.limit.pocState", file: GUIDE, quote: "POC 100 State/Province" },
  {
    id: "csv.limit.pocCountry",
    file: GUIDE,
    quote: 'POC Country where the value of "POC Is New?" is left blank or set to "N" (for 50',
  },
  {
    id: "csv.limit.pocZip",
    file: GUIDE,
    quote: "POC Zip/Postal no), that information will be ignored and the trade party entry 10 Code",
  },
  {
    id: "csv.limit.pocPhone",
    file: GUIDE,
    quote: "POC Phone associated with the product certificate. 50",
  },
  { id: "csv.limit.pocEmail", file: GUIDE, quote: "POC Email 50" },
  {
    id: "csv.limit.identifiers",
    file: GUIDE,
    quote: "identifier type that was used as a product's Alphanumeric 50",
  },
  { id: "csv.limit.tradeBrand", file: GUIDE, quote: "Trade/Brand Name Free text 50" },
  { id: "csv.limit.description", file: GUIDE, quote: "Product/Model Free text 250 Description" },
  { id: "csv.limit.color", file: GUIDE, quote: "Product/Model Color Free text 50" },
  { id: "csv.limit.style", file: GUIDE, quote: "Product/Model Style Free text 50" },
  { id: "csv.limit.lotNumber", file: GUIDE, quote: "Lot Number Alphanumeric 20" },
  {
    id: "csv.limit.testReportId",
    file: GUIDE,
    quote: "Lab {#} Test Report ID If providing information for more than one Alphanumeric 400",
  },
  {
    id: "csv.limit.testUrl",
    file: GUIDE,
    quote: "Lab {#} Test URL test report in these fields, separate the Free text 400",
  },
  {
    id: "csv.limit.accessKey",
    file: GUIDE,
    quote:
      "Lab {#} Test Report different report details with a semi-colon. Alphanumeric 400 Access Key",
  },
  {
    id: "csv.limit.componentDescription",
    file: GUIDE,
    quote: 'results are for, available if the "…is Free text 250',
  },
  {
    id: "csv.format.manufactureDate",
    file: GUIDE,
    quote: "Manufacture Date The month and year the product was Date in format: MM/CCYY",
  },
  {
    id: "csv.format.lastTestDate",
    file: GUIDE,
    quote:
      "Last Test Date The most recent date of testing for the Date in format: -- product. MM/DD/CCYY",
  },
  {
    id: "csv.format.productionStartDate",
    file: GUIDE,
    quote: "Production Start Date Date in format: -- MM/DD/CCYY",
  },
  {
    id: "csv.format.productionEndDate",
    file: GUIDE,
    quote: "Production End Date Date in format: -- MM/DD/CCYY",
  },
  { id: "csv.enum.labType", file: GUIDE, quote: "ITL / LAB / NOL" },
  {
    id: "csv.enum.certificateType",
    file: GUIDE,
    quote: "Certificate Type The type of certificate being provided. GCC / CPC",
  },
  { id: "csv.enum.primaryIdType", file: GUIDE, quote: "Registered Number / Alternate Identifier" },
  {
    id: "csv.enum.pocType",
    file: GUIDE,
    quote:
      "Laboratory / Broker / -- for Test Result Records contact information are only required if a Other",
  },
  {
    id: "csv.enum.lotAssignedBy",
    file: GUIDE,
    quote: "Lot Number Assigned By Seller / Manufacturer",
  },
  { id: "csv.enum.isComponent", file: GUIDE, quote: "True / False / Yes / No" },
  {
    id: "api.export.max",
    file: API,
    quote: "can only retrieve a maximum of 10,000 product certificates at one time",
  },
  {
    id: "api.exportAsync.max",
    file: API,
    quote: "This call can retrieve a maximum of 50,000 product certificates at one time.",
  },
  {
    id: "api.lastTestDate.exclusionOnly",
    file: API,
    quote: "the date of upload can be used instead until the application is updated",
  },
  {
    id: "citations.length",
    file: CITATIONS,
    quote: "Each citation code is a 3-14 character code.",
  },
  {
    id: "citations.astmSection",
    file: CITATIONS,
    quote: "The citation code is the ASTM section number.",
  },
];

export const CSV_V3_REQUIRED_HEADERS = [
  "Product Update",
  "New Version ID",
  "Primary Product ID",
  "Primary Product ID Type",
  "Certificate Type",
  "Product Name (Model)",
  "Manufacturer GLN",
  "Manufacturer Alternate ID",
  "Manufacture Date",
  "Lab 1 Type",
  "Lab 1 Citation Codes",
  "Last Test Date",
  "Point of Contact (POC) for Test Result Records",
] as const;

export const CSV_V3_PRIMARY_PRODUCT_ID_TYPES = [
  "GTIN",
  "UPC",
  "SKU",
  "Model Number",
  "Serial Number",
  "Registered Number",
  "Alternate Identifier",
] as const;

export const CSV_V3_LAB_TYPES = ["ITL", "LAB", "NOL"] as const;
export const CSV_V3_POC_TYPES = [
  "Importer",
  "Manufacturer",
  "Laboratory",
  "Broker",
  "Other",
] as const;
export const CSV_V3_LOT_ASSIGNED_BY = ["Seller", "Manufacturer"] as const;
export const CSV_V3_IS_COMPONENT_VALUES = ["True", "False", "Yes", "No"] as const;

export const CSV_V3_LENGTH_LIMITS: Readonly<Record<string, number>> = {
  "Current Version ID": 19,
  "New Version ID": 19,
  "Primary Product ID": 19,
  GTIN: 50,
  UPC: 50,
  SKU: 50,
  "Model Number": 50,
  "Serial Number": 50,
  "Registered Number": 50,
  "Alternate Identifier": 50,
  "Product Name (Model)": 250,
  "Trade/Brand Name": 50,
  "Product/Model Description": 250,
  "Product/Model Color": 50,
  "Product/Model Style": 50,
  "Manufacturer GLN": 50,
  "Manufacturer Alternate ID": 50,
  "Manufacturer Name": 100,
  "Manufacturer Address Line 1": 100,
  "Manufacturer Address Line 2": 100,
  "Manufacturer Apt/Suite Number": 10,
  "Manufacturer City": 50,
  "Manufacturer State/Province": 100,
  "Manufacturer Country": 50,
  "Manufacturer Zip/Postal Code": 10,
  "Manufacturer Phone": 50,
  "Manufacturer Email": 50,
  "Lot Number": 20,
  "Lab {#} Alternate ID": 50,
  "Lab {#} GLN": 50,
  "Lab {#} Name": 100,
  "Lab {#} Address Line 1": 100,
  "Lab {#} Address Line 2": 100,
  "Lab {#} Apt/Suite Number": 10,
  "Lab {#} City": 50,
  "Lab {#} State/Province": 100,
  "Lab {#} Country": 50,
  "Lab {#} Zip/Postal Code": 10,
  "Lab {#} Phone": 50,
  "Lab {#} Email": 50,
  "Lab {#} Test Report ID": 400,
  "Lab {#} Test URL": 400,
  "Lab {#} Test Report Access Key": 400,
  "Lab {#} Component Description": 250,
  "POC Alternate ID": 50,
  "POC GLN": 50,
  "POC Name": 100,
  "POC Address Line 1": 100,
  "POC Address Line 2": 100,
  "POC Apt/Suite Number": 10,
  "POC City": 50,
  "POC State/Province": 100,
  "POC Country": 50,
  "POC Zip/Postal Code": 10,
  "POC Phone": 50,
  "POC Email": 50,
};

export const CSV_V3_LENGTH_LIMIT_PROVENANCE: Readonly<Record<string, string>> = {
  "Current Version ID": "csv.limit.currentVersionId",
  "New Version ID": "csv.limit.newVersionId",
  "Primary Product ID": "csv.limit.primaryProductId",
  GTIN: "csv.limit.identifiers",
  UPC: "csv.limit.identifiers",
  SKU: "csv.limit.identifiers",
  "Model Number": "csv.limit.identifiers",
  "Serial Number": "csv.limit.identifiers",
  "Registered Number": "csv.limit.identifiers",
  "Alternate Identifier": "csv.limit.identifiers",
  "Product Name (Model)": "csv.limit.productName",
  "Trade/Brand Name": "csv.limit.tradeBrand",
  "Product/Model Description": "csv.limit.description",
  "Product/Model Color": "csv.limit.color",
  "Product/Model Style": "csv.limit.style",
  "Manufacturer GLN": "csv.limit.manufacturerId",
  "Manufacturer Alternate ID": "csv.limit.manufacturerId",
  "Manufacturer Name": "csv.limit.mfrName",
  "Manufacturer Address Line 1": "csv.limit.mfrAddress1",
  "Manufacturer Address Line 2": "csv.limit.mfrAddress2",
  "Manufacturer Apt/Suite Number": "csv.limit.mfrApt",
  "Manufacturer City": "csv.limit.mfrCity",
  "Manufacturer State/Province": "csv.limit.mfrState",
  "Manufacturer Country": "csv.limit.mfrCountry",
  "Manufacturer Zip/Postal Code": "csv.limit.mfrZip",
  "Manufacturer Phone": "csv.limit.mfrPhone",
  "Manufacturer Email": "csv.limit.mfrEmail",
  "Lot Number": "csv.limit.lotNumber",
  "Lab {#} Alternate ID": "csv.limit.labAltId",
  "Lab {#} GLN": "csv.limit.labAltId",
  "Lab {#} Name": "csv.limit.labName",
  "Lab {#} Address Line 1": "csv.limit.labAddress1",
  "Lab {#} Address Line 2": "csv.limit.labAddress2",
  "Lab {#} Apt/Suite Number": "csv.limit.labApt",
  "Lab {#} City": "csv.limit.labCity",
  "Lab {#} State/Province": "csv.limit.labState",
  "Lab {#} Country": "csv.limit.labCountry",
  "Lab {#} Zip/Postal Code": "csv.limit.labZip",
  "Lab {#} Phone": "csv.limit.labPhone",
  "Lab {#} Email": "csv.limit.labEmail",
  "Lab {#} Test Report ID": "csv.limit.testReportId",
  "Lab {#} Test URL": "csv.limit.testUrl",
  "Lab {#} Test Report Access Key": "csv.limit.accessKey",
  "Lab {#} Component Description": "csv.limit.componentDescription",
  "POC Alternate ID": "csv.limit.pocAltId",
  "POC GLN": "csv.limit.pocGln",
  "POC Name": "csv.limit.pocName",
  "POC Address Line 1": "csv.limit.pocAddress1",
  "POC Address Line 2": "csv.limit.pocAddress2",
  "POC Apt/Suite Number": "csv.limit.pocApt",
  "POC City": "csv.limit.pocCity",
  "POC State/Province": "csv.limit.pocState",
  "POC Country": "csv.limit.pocCountry",
  "POC Zip/Postal Code": "csv.limit.pocZip",
  "POC Phone": "csv.limit.pocPhone",
  "POC Email": "csv.limit.pocEmail",
};

export const API_EXPORT_SYNC_MAX = 10_000;
export const API_EXPORT_ASYNC_MAX = 50_000;
