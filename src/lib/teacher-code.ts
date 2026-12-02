import type { SqlClient } from "@/lib/payment-ledger";

export const TEACHER_CODE_LOCK_KEY = "mms.teachers.code";
export const TEACHER_CODE_EXHAUSTED_MESSAGE =
  "Teacher codes have reached 9999. A new teacher code cannot be generated.";
export const TEACHER_CODE_EDIT_HINT = "Assigned automatically. Saving changes does not replace this code.";

const FOUR_DIGITS = /^\d{4}$/;

/** Next unused 4-digit teacher code. Starts at 2001 when none exist. */
export function nextTeacherCode(codes: ReadonlyArray<string | null | undefined>): string {
  const used = new Set<string>();
  let highest = 2000;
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
  const start = sawValid ? highest + 1 : 2001;
  for (let value = start; value <= 9999; value += 1) {
    const code = String(value).padStart(4, "0");
    if (!used.has(code)) return code;
  }
  throw new Error(TEACHER_CODE_EXHAUSTED_MESSAGE);
}

/** Lock the teacher-code sequence, then read stored codes. Caller must already be in a transaction. */
export async function allocateTeacherCode(db: SqlClient): Promise<string> {
  await db.query(`SELECT pg_advisory_xact_lock(hashtext($1::text))::text AS locked`, [TEACHER_CODE_LOCK_KEY]);
  const found = await db.query<{ code: string | null }>(`SELECT btrim(code::text) AS code FROM teachers`);
  return nextTeacherCode(found.rows.map((row) => row.code));
}
