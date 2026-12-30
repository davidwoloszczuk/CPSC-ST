import type { TradeParty } from "./payload";

export type TradePartyKind = "MANUFACTURER" | "LABORATORY" | "POINT OF CONTACT";
export type PartyReference = { gln: string; alternateId: string };
export type Reconciliation =
  | { isNew: false; match: TradeParty; reason: string }
  | { isNew: true; reason: string };

function same(a: string | null | undefined, b: string): boolean {
  return Boolean(a) && Boolean(b) && (a ?? "").trim().toLowerCase() === b.trim().toLowerCase();
}

/** CPSC support ticket #26404: reuse an existing Trade Party GLN/Alternate ID; never create duplicates. */
export function reconcileTradeParty(
  kind: TradePartyKind,
  ref: PartyReference,
  existing: readonly TradeParty[],
): Reconciliation {
  const ofKind = existing.filter((p) => p.tradePartyType.toUpperCase() === kind);
  const byGln = ofKind.find((p) => same(p.gln, ref.gln));
  if (byGln)
    return {
      isNew: false,
      match: byGln,
      reason: `Reusing existing ${kind.toLowerCase()} with GLN ${ref.gln}.`,
    };
  const byAlt = ofKind.find((p) => same(p.alternateId, ref.alternateId));
  if (byAlt)
    return {
      isNew: false,
      match: byAlt,
      reason: `Reusing existing ${kind.toLowerCase()} with Alternate ID ${ref.alternateId}.`,
    };
  return {
    isNew: true,
    reason: `No existing ${kind.toLowerCase()} matches; it will be added once.`,
  };
}
