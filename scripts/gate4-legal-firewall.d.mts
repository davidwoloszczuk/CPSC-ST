export type SignOffGuard = { file: string; pattern: RegExp };
export const FIREWALL_RULES: readonly { id: string; regex: RegExp; fix: string }[];
export const SIGN_OFF_GUARDS: readonly SignOffGuard[];
export function runGate4(
  root: string,
  extraGuards?: readonly SignOffGuard[],
): { files: number; violations: string[] };
