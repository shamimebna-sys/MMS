import type { SqlClient } from "@/lib/payment-ledger";

export const AGENT_CODE_LOCK_KEY = "mms.agents.code";
export const AGENT_CODE_EXHAUSTED_MESSAGE =
  "Agent codes have reached 9999. A new agent code cannot be generated.";
export const AGENT_CODE_EDIT_HINT = "Assigned automatically. Saving changes does not replace this code.";

const NUMERIC_CODE = /^\d{3,4}$/;

/**
 * Next unused agent code.
 * Existing agents in the database use 3-digit (101..116) and 4-digit (1018..1046) numeric codes.
 * Continues from the highest valid code (e.g. 1046 -> 1047), or starts at 101 when none exist.
 */
export function nextAgentCode(codes: ReadonlyArray<string | null | undefined>): string {
  const used = new Set<string>();
  let highest = 0;
  let sawValid = false;
  for (const raw of codes) {
    if (raw == null) continue;
    const trimmed = String(raw).trim();
    if (!trimmed) continue;
    used.add(trimmed);
    if (!NUMERIC_CODE.test(trimmed)) continue;
    sawValid = true;
    const value = Number(trimmed);
    if (value > highest) highest = value;
  }
  const start = sawValid ? highest + 1 : 101;
  for (let value = start; value <= 9999; value += 1) {
    const code = String(value);
    if (!used.has(code)) return code;
  }
  throw new Error(AGENT_CODE_EXHAUSTED_MESSAGE);
}

/** Lock the agent-code sequence, then read stored codes. Caller must already be in a transaction. */
export async function allocateAgentCode(db: SqlClient): Promise<string> {
  await db.query(`SELECT pg_advisory_xact_lock(hashtext($1::text))::text AS locked`, [AGENT_CODE_LOCK_KEY]);
  const found = await db.query<{ code: string | null }>(`SELECT btrim(code::text) AS code FROM agents`);
  return nextAgentCode(found.rows.map((row) => row.code));
}
