import type { SqlClient } from "@/lib/payment-ledger";

/**
 * Employee codes are a new 4-digit sequence.
 * Read-only inspection of manpower_db on 2026-11-11 found three employee codes:
 * 2002, 2003, and 2007. All three are 4-digit numbers. None are blank, duplicated,
 * or non-numeric. The highest is 2007. No legacy generation formula was found.
 * A new code is one past the highest valid 4-digit code stored at creation time.
 * When none exists, the sequence starts at 0001. Existing codes are not rewritten.
 */
export const EMPLOYEE_CODE_LOCK_KEY = "mms.employees.code";
export const EMPLOYEE_CODE_EXHAUSTED_MESSAGE =
  "Employee codes have reached 9999. A new employee code cannot be generated.";
export const EMPLOYEE_CODE_EDIT_HINT = "Assigned automatically. Saving changes does not replace this code.";

const FOUR_DIGITS = /^\d{4}$/;

/** Next unused 4-digit code. Gaps are left in place. 9999 is the last code. */
export function nextEmployeeCode(codes: ReadonlyArray<string | null | undefined>): string {
  const used = new Set<string>();
  let highest = 0;
  let sawValid = false;
  for (const raw of codes) {
    if (raw == null) continue;
    const trimmed = String(raw).trim();
    if (!trimmed) continue;
    used.add(trimmed);
    if (!FOUR_DIGITS.test(trimmed)) continue;
    sawValid = true;
    const value = Number(trimmed);
    if (value > highest) highest = value;
  }
  const start = sawValid ? highest + 1 : 1;
  for (let value = start; value <= 9999; value += 1) {
    const code = String(value).padStart(4, "0");
    if (!used.has(code)) return code;
  }
  throw new Error(EMPLOYEE_CODE_EXHAUSTED_MESSAGE);
}

/** Lock the employee-code sequence, then read stored codes. Caller must already be in a transaction. */
export async function allocateEmployeeCode(db: SqlClient): Promise<string> {
  await db.query(`SELECT pg_advisory_xact_lock(hashtext($1::text))::text AS locked`, [EMPLOYEE_CODE_LOCK_KEY]);
  const found = await db.query<{ code: string | null }>(`SELECT btrim(code::text) AS code FROM employees`);
  return nextEmployeeCode(found.rows.map((row) => row.code));
}
