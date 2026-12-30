import { describe, expect, it } from "vitest";
import { type LabSnapshot, checkLab } from "./lab-accreditation";

const snapshot: LabSnapshot = {
  capturedOn: "2026-12-01",
  source: "SYNTHETIC test snapshot (not CPSC data)",
  entries: [
    {
      cpscLabId: "1099",
      name: "Lab A",
      status: "ACCEPTED",
      acceptedCitationCodes: ["1303", "4.1"],
      fccProhibitedEntity: false,
      nonReciprocalEconomy: false,
    },
    {
      cpscLabId: "1142",
      name: "Lab B",
      status: "ACCEPTED",
      fccProhibitedEntity: false,
      nonReciprocalEconomy: true,
    },
    {
      cpscLabId: "1288",
      name: "Lab C",
      status: "SUSPENDED",
      fccProhibitedEntity: true,
      nonReciprocalEconomy: false,
    },
  ],
};

describe("lab accreditation", () => {
  it("warns that a lab is unverified when no snapshot is loaded", () => {
    expect(checkLab("1099", "CPC", [], null, "2026-12-30")[0]?.code).toBe("LAB_UNVERIFIED");
  });
  it("blocks a CPC whose lab is missing or not accepted", () => {
    expect(checkLab("9999", "CPC", [], snapshot, "2026-12-30")[0]?.severity).toBe("BLOCKER");
    expect(checkLab("1288", "CPC", [], snapshot, "2026-12-30").map((i) => i.code)).toEqual([
      "LAB_NOT_ACCEPTED",
      "LAB_FCC_PROHIBITED",
    ]);
  });
  it("warns on missing ITL scope and escalates non-reciprocal labs after the phase-out", () => {
    expect(checkLab("1099", "CPC", ["4.7"], snapshot, "2026-12-30")[0]?.code).toBe(
      "LAB_SCOPE_MISSING",
    );
    expect(checkLab("1142", "CPC", [], snapshot, "2026-12-30")[0]?.severity).toBe("WARNING");
    expect(checkLab("1142", "CPC", [], snapshot, "2028-11-30")[0]?.severity).toBe("BLOCKER");
  });
});
