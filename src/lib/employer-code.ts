import { nextEmployeeCode } from "@/lib/employee-code";
import type { SqlClient } from "@/lib/payment-ledger";

export const EMPLOYER_CODE_LOCK_KEY = "mms.employers.code";
export const EMPLOYER_CODE_EXHAUSTED_MESSAGE =
  "Employer codes have reached 9999. A new employer code cannot be generated.";
export const EMPLOYER_CODE_EDIT_HINT = "Assigned automatically. Saving changes does not replace this code.";

/** Next unused 4-digit employer code. */
export function nextEmployerCode(codes: ReadonlyArray<string | null | undefined>): string {
  try {
    return nextEmployeeCode(codes);
  } catch {
    throw new Error(EMPLOYER_CODE_EXHAUSTED_MESSAGE);
  }
}

/** Lock the employer-code sequence, then read stored codes. Caller must already be in a transaction. */
export async function allocateEmployerCode(db: SqlClient): Promise<string> {
  await db.query(`SELECT pg_advisory_xact_lock(hashtext($1::text))::text AS locked`, [EMPLOYER_CODE_LOCK_KEY]);
  const found = await db.query<{ code: string | null }>(`SELECT btrim(code::text) AS code FROM employers`);
  return nextEmployerCode(found.rows.map((row) => row.code));
}
