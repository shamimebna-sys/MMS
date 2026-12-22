import { pool } from "@/lib/db";
import { parseExamGroupIds } from "@/lib/exam-groups";
import { canMutateTable, type AccessUser } from "@/lib/auth/permissions";
import { assertCanRead, resolveResource, visibilitySql } from "@/server/resources";

export type ExamMeta = {
  id: number;
  name: string;
  groupLabel: string;
  examLink: string;
  examDateTime: string;
  remarks: string;
};

export type ExamResultRow = {
  id: number;
  candidateId: number;
  candidateName: string;
  passportNo: string;
  abroadEx: number | null;
  localEx: number | null;
  bl: number | null;
  skill: number | null;
  english: number | null;
  result: string;
  status: string;
  groupName: string;
};

export type ExamResultsPageData = {
  exam: ExamMeta;
  rows: ExamResultRow[];
  total: number;
  page: number;
  pageSize: number;
  canEdit: boolean;
};

function formatExamDateTime(examDate: unknown, examTime: unknown): string {
  const datePart =
    examDate instanceof Date
      ? examDate.toISOString().slice(0, 10)
      : typeof examDate === "string"
        ? examDate.trim().slice(0, 10)
        : "";
  const timePart = typeof examTime === "string" ? examTime.trim() : "";
  const combined = [datePart, timePart].filter(Boolean).join(" ");
  return combined || "—";
}

export async function loadExamResultsPage(
  user: AccessUser,
  examId: number,
  options: { q?: string; page?: number; size?: number; all?: boolean } = {},
): Promise<ExamResultsPageData | null> {
  if (!Number.isInteger(examId) || examId <= 0) return null;

  const resource = resolveResource("exam_results");
  if (!resource) return null;
  assertCanRead(user, resource);

  const examRes = await pool.query<{
    id: number;
    name: string | null;
    exam_date: Date | string | null;
    exam_time: string | null;
    class_group_id: string | null;
    exam_link: string | null;
    remarks: string | null;
  }>(
    `SELECT id, name, exam_date, exam_time, class_group_id, exam_link, remarks
     FROM exams
     WHERE id = $1
     LIMIT 1`,
    [examId],
  );
  const examRow = examRes.rows[0];
  if (!examRow) return null;

  const examGroupIds = parseExamGroupIds(examRow.class_group_id);
  let groupLabel = "—";
  if (examGroupIds.length > 0) {
    const groupRes = await pool.query<{ id: number; name: string | null }>(
      `SELECT id, name FROM class_groups WHERE id = ANY($1::int[])`,
      [examGroupIds.map(Number)],
    );
    const byId = new Map<string, string>();
    for (const g of groupRes.rows) {
      byId.set(String(g.id), (g.name ?? "").trim() || `Group #${g.id}`);
    }
    const labels = examGroupIds.map((id) => byId.get(id) ?? `Group #${id}`);
    if (labels.length > 0) groupLabel = labels.join(", ");
  }

  const size = options.all
    ? 10000
    : options.size === 25 || options.size === 50 || options.size === 100
      ? options.size
      : 10;
  const safePage = Number.isFinite(options.page) && (options.page ?? 0) > 0 ? Math.floor(options.page!) : 1;

  const params: unknown[] = [examId];
  const visibility = visibilitySql(resource, user, params);
  const clauses = [
    `er.exam_id = $1`,
    `er.id IN (SELECT id FROM exam_results WHERE ${visibility})`,
    `COALESCE(c.id, c_code.id) IS NOT NULL`,
  ];

  const term = (options.q ?? "").trim();
  if (term) {
    params.push(`%${term}%`);
    const p = `$${params.length}`;
    clauses.push(
      `(COALESCE(c.name, '') ILIKE ${p} OR COALESCE(c.passport_no, '') ILIKE ${p} OR COALESCE(c.code, '') ILIKE ${p} OR COALESCE(c_code.name, '') ILIKE ${p} OR COALESCE(c_code.passport_no, '') ILIKE ${p} OR COALESCE(c_code.code, '') ILIKE ${p} OR COALESCE(g.name, '') ILIKE ${p} OR COALESCE(er.result, '') ILIKE ${p})`,
    );
  }

  const where = clauses.join(" AND ");
  const countRes = await pool.query<{ count: number }>(
    `SELECT COUNT(*)::int AS count
     FROM exam_results er
     LEFT JOIN candidates c ON c.id = er.candidate_id
     LEFT JOIN candidates c_code ON c.id IS NULL AND NULLIF(btrim(c_code.code), '') = er.candidate_id::text
     LEFT JOIN class_groups g ON g.id::text = btrim(COALESCE(NULLIF(er.class_group_id, ''), c.class_group_id::text, c_code.class_group_id::text, ''))
     WHERE ${where}`,
    params,
  );
  const total = Number(countRes.rows[0]?.count ?? 0);

  const listParams = params.slice();
  listParams.push(size, (safePage - 1) * size);

  const listRes = await pool.query<{
    id: number;
    candidate_id: number | null;
    candidate_name: string | null;
    passport_no: string | null;
    abroad_ex: number | null;
    local_ex: number | null;
    bl: number | null;
    skill: number | null;
    english: number | null;
    result: string | null;
    status: string | null;
    group_name: string | null;
  }>(
    `SELECT er.id,
            COALESCE(c.id, c_code.id, er.candidate_id) AS candidate_id,
            COALESCE(
              NULLIF(btrim(c.name), ''),
              NULLIF(btrim(c_code.name), ''),
              NULLIF(btrim(c.code), ''),
              NULLIF(btrim(c_code.code), ''),
              'Candidate #' || COALESCE(er.candidate_id::text, er.id::text)
            ) AS candidate_name,
            COALESCE(NULLIF(btrim(c.passport_no), ''), NULLIF(btrim(c_code.passport_no), ''), '') AS passport_no,
            er.abroad_ex,
            er.local_ex,
            er.bl,
            er.skill,
            er.english,
            btrim(COALESCE(er.result, '')) AS result,
            btrim(COALESCE(er.status, '')) AS status,
            COALESCE(btrim(g.name), '') AS group_name
     FROM exam_results er
     LEFT JOIN candidates c ON c.id = er.candidate_id
     LEFT JOIN candidates c_code ON c.id IS NULL AND NULLIF(btrim(c_code.code), '') = er.candidate_id::text
     LEFT JOIN class_groups g ON g.id::text = btrim(COALESCE(NULLIF(er.class_group_id, ''), c.class_group_id::text, c_code.class_group_id::text, ''))
     WHERE ${where}
     ORDER BY er.id ASC
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams,
  );

  return {
    exam: {
      id: Number(examRow.id),
      name: (examRow.name ?? "").trim() || `Exam #${examRow.id}`,
      groupLabel,
      examLink: (examRow.exam_link ?? "").trim(),
      examDateTime: formatExamDateTime(examRow.exam_date, examRow.exam_time),
      remarks: (examRow.remarks ?? "").trim(),
    },
    rows: listRes.rows.map((r) => ({
      id: Number(r.id),
      candidateId: Number(r.candidate_id ?? 0),
      candidateName: r.candidate_name ?? "",
      passportNo: r.passport_no ?? "",
      abroadEx: r.abroad_ex != null ? Number(r.abroad_ex) : null,
      localEx: r.local_ex != null ? Number(r.local_ex) : null,
      bl: r.bl != null ? Number(r.bl) : null,
      skill: r.skill != null ? Number(r.skill) : null,
      english: r.english != null ? Number(r.english) : null,
      result: (r.result ?? "").trim(),
      status: (r.status ?? "").trim(),
      groupName: (r.group_name ?? "").trim(),
    })),
    total,
    page: safePage,
    pageSize: size,
    canEdit: canMutateTable(user, "exam_results", "edit"),
  };
}
