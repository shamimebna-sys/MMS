import { pool } from "@/lib/db";
import { writeAudit } from "@/server/audit";

export const CANDIDATE_CLASS_GROUP_CHANGE_ACTION = "class_group_change";
export const CANDIDATE_REPLACEMENT_ACTION = "candidate_replacement";

export type ClassGroupHistoryEntry = {
  id: string;
  timestamp: string;
  fromGroupId: number | null;
  fromGroupLabel: string;
  toGroupId: number | null;
  toGroupLabel: string;
  actorName: string;
};

export type CandidateReplacementHistoryEntry = {
  id: string;
  timestamp: string;
  replacedCandidateId: number;
  replacedCandidateCode: string;
  replacedCandidateName: string;
  replacementCandidateId: number;
  replacementCandidateCode: string;
  replacementCandidateName: string;
  companierName: string;
  licenseNo: string;
  positionTitle: string;
  actorName: string;
  direction: "replaced_by" | "replaced";
};

export type CandidateResultHistoryEntry = {
  id: number;
  examId: number | null;
  examName: string;
  examDateTime: string;
  abroadEx: number | null;
  localEx: number | null;
  bl: number | null;
  skill: number | null;
  english: number | null;
  result: string;
  status: string;
};

export type CandidateHistories = {
  groupChanges: ClassGroupHistoryEntry[];
  replacements: CandidateReplacementHistoryEntry[];
  examResults: CandidateResultHistoryEntry[];
};

function formatEntityLabel(code: string | null | undefined, name: string | null | undefined, fallbackId: number | null): string {
  const cleanCode = (code ?? "").trim();
  const cleanName = (name ?? "").trim();
  if (cleanCode && cleanName) return `(${cleanCode}) ${cleanName}`;
  if (cleanName) return cleanName;
  if (cleanCode) return cleanCode;
  return fallbackId != null ? `#${fallbackId}` : "—";
}

async function lookupClassGroup(id: number | null): Promise<{ id: number | null; code: string; name: string; label: string }> {
  if (id == null) return { id: null, code: "", name: "", label: "None" };
  try {
    const res = await pool.query<{ id: number; code: string | null; name: string | null }>(
      `SELECT id, code, name FROM class_groups WHERE id = $1 LIMIT 1`,
      [id],
    );
    const row = res.rows[0];
    const code = (row?.code ?? "").trim();
    const name = (row?.name ?? "").trim();
    return { id, code, name, label: formatEntityLabel(code, name, id) };
  } catch {
    return { id, code: "", name: "", label: `#${id}` };
  }
}

async function lookupCandidateBrief(id: number): Promise<{ id: number; code: string; name: string }> {
  try {
    const res = await pool.query<{ id: number; code: string | null; name: string | null }>(
      `SELECT id, code, name FROM candidates WHERE id = $1 LIMIT 1`,
      [id],
    );
    const row = res.rows[0];
    return {
      id,
      code: (row?.code ?? "").trim(),
      name: (row?.name ?? "").trim() || `Candidate #${id}`,
    };
  } catch {
    return { id, code: "", name: `Candidate #${id}` };
  }
}

async function lookupReplacementContext(companierId: number | null, positionId: number | null): Promise<{
  companierId: number | null;
  companierName: string;
  positionId: number | null;
  positionTitle: string;
  licenseId: number | null;
  licenseNo: string;
}> {
  let companierName = "";
  let positionTitle = "";
  let licenseId: number | null = null;
  let licenseNo = "";

  if (companierId != null) {
    try {
      const compRes = await pool.query<{ name: string | null }>(
        `SELECT name FROM companiers WHERE id = $1 LIMIT 1`,
        [companierId],
      );
      companierName = (compRes.rows[0]?.name ?? "").trim();
    } catch {
      // Ignore optional lookup errors
    }
  }

  if (positionId != null) {
    try {
      const posRes = await pool.query<{ title: string | null }>(
        `SELECT title FROM positions WHERE id = $1 LIMIT 1`,
        [positionId],
      );
      positionTitle = (posRes.rows[0]?.title ?? "").trim();
    } catch {
      // Ignore optional lookup errors
    }
  }

  if (companierId != null) {
    try {
      const licRes =
        positionId != null
          ? await pool.query<{ id: number; license_no: string | null }>(
              `SELECT l.id, l.license_no
               FROM licenses l
               JOIN license_positions lp ON lp.license_id = l.id
               WHERE l.companier_id = $1 AND lp.position_id = $2
               ORDER BY l.id DESC
               LIMIT 1`,
              [companierId, positionId],
            )
          : await pool.query<{ id: number; license_no: string | null }>(
              `SELECT id, license_no FROM licenses WHERE companier_id = $1 ORDER BY id DESC LIMIT 1`,
              [companierId],
            );
      if (licRes.rows[0]) {
        licenseId = Number(licRes.rows[0].id);
        licenseNo = (licRes.rows[0].license_no ?? "").trim();
      }
    } catch {
      // Ignore optional lookup errors
    }
  }

  return { companierId, companierName, positionId, positionTitle, licenseId, licenseNo };
}

export async function recordCandidateClassGroupChange(input: {
  candidateId: number;
  fromClassGroupId: number | null;
  toClassGroupId: number | null;
  actorId: number | null;
  actorName: string;
  ip: string | null;
}): Promise<void> {
  const [candidate, fromGroup, toGroup] = await Promise.all([
    lookupCandidateBrief(input.candidateId),
    lookupClassGroup(input.fromClassGroupId),
    lookupClassGroup(input.toClassGroupId),
  ]);

  await writeAudit({
    userId: input.actorId,
    action: CANDIDATE_CLASS_GROUP_CHANGE_ACTION,
    entityType: "candidates",
    entityId: String(input.candidateId),
    metadata: {
      candidateId: candidate.id,
      candidateCode: candidate.code,
      candidateName: candidate.name,
      fromClassGroupId: fromGroup.id,
      fromClassGroupCode: fromGroup.code,
      fromClassGroupName: fromGroup.name,
      fromClassGroupLabel: fromGroup.label,
      toClassGroupId: toGroup.id,
      toClassGroupCode: toGroup.code,
      toClassGroupName: toGroup.name,
      toClassGroupLabel: toGroup.label,
      actorName: input.actorName,
    },
    ip: input.ip,
  });
}

export async function recordCandidateReplacement(input: {
  replacedCandidateId: number;
  replacementCandidateId: number;
  previousCompanyStatus: string | null;
  previousReplacementCandidateId: number | null;
  companierId: number | null;
  positionId: number | null;
  actorId: number | null;
  actorName: string;
  ip: string | null;
}): Promise<void> {
  const [replaced, replacement, context] = await Promise.all([
    lookupCandidateBrief(input.replacedCandidateId),
    lookupCandidateBrief(input.replacementCandidateId),
    lookupReplacementContext(input.companierId, input.positionId),
  ]);

  await writeAudit({
    userId: input.actorId,
    action: CANDIDATE_REPLACEMENT_ACTION,
    entityType: "candidates",
    entityId: String(input.replacedCandidateId),
    metadata: {
      replacedCandidateId: replaced.id,
      replacedCandidateCode: replaced.code,
      replacedCandidateName: replaced.name,
      replacementCandidateId: replacement.id,
      replacementCandidateCode: replacement.code,
      replacementCandidateName: replacement.name,
      companyStatus: "Replace",
      previousCompanyStatus: input.previousCompanyStatus,
      previousReplacementCandidateId: input.previousReplacementCandidateId,
      companierId: context.companierId,
      companierName: context.companierName,
      licenseId: context.licenseId,
      licenseNo: context.licenseNo,
      positionId: context.positionId,
      positionTitle: context.positionTitle,
      actorName: input.actorName,
      mapping: "old_replaced_by_new",
    },
    ip: input.ip,
  });
}

function asMeta(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return raw as Record<string, unknown>;
}

function metaString(meta: Record<string, unknown>, key: string): string {
  const val = meta[key];
  return val == null ? "" : String(val).trim();
}

function metaNumber(meta: Record<string, unknown>, key: string): number | null {
  const val = meta[key];
  if (val == null || val === "") return null;
  const num = Number(val);
  return Number.isSafeInteger(num) ? num : null;
}

export async function loadCandidateHistories(candidateId: number): Promise<CandidateHistories> {
  try {
    const [groupRes, replacementRes, examRes] = await Promise.all([
      pool.query<{
        id: string;
        created_at: Date | string;
        metadata: unknown;
        user_name: string | null;
      }>(
        `SELECT al.id::text AS id, al.created_at, al.metadata, u.name AS user_name
         FROM audit_logs al
         LEFT JOIN users u ON u.id = al.user_id
         WHERE al.entity_type = 'candidates'
           AND al.entity_id = $1
           AND al.action = $2
         ORDER BY al.created_at DESC, al.id DESC
         LIMIT 50`,
        [String(candidateId), CANDIDATE_CLASS_GROUP_CHANGE_ACTION],
      ),
      pool.query<{
        id: string;
        created_at: Date | string;
        entity_id: string | null;
        metadata: unknown;
        user_name: string | null;
      }>(
        `SELECT al.id::text AS id, al.created_at, al.entity_id, al.metadata, u.name AS user_name
         FROM audit_logs al
         LEFT JOIN users u ON u.id = al.user_id
         WHERE al.entity_type = 'candidates'
           AND al.action = $2
           AND (
             al.entity_id = $1
             OR al.metadata->>'replacementCandidateId' = $1
             OR al.metadata->>'replacedCandidateId' = $1
           )
         ORDER BY al.created_at DESC, al.id DESC
         LIMIT 50`,
        [String(candidateId), CANDIDATE_REPLACEMENT_ACTION],
      ),
      pool.query<{
        id: number;
        exam_id: number | null;
        exam_name: string | null;
        exam_date: Date | string | null;
        exam_time: string | null;
        abroad_ex: number | null;
        local_ex: number | null;
        bl: number | null;
        skill: number | null;
        english: number | null;
        result: string | null;
        status: string | null;
      }>(
        `SELECT er.id,
                er.exam_id,
                e.name AS exam_name,
                e.exam_date,
                e.exam_time,
                er.abroad_ex,
                er.local_ex,
                er.bl,
                er.skill,
                er.english,
                btrim(COALESCE(er.result, '')) AS result,
                btrim(COALESCE(er.status, '')) AS status
         FROM exam_results er
         LEFT JOIN exams e ON e.id = er.exam_id
         WHERE er.candidate_id = $1
         ORDER BY er.id DESC
         LIMIT 50`,
        [candidateId],
      ),
    ]);

    const groupChanges: ClassGroupHistoryEntry[] = groupRes.rows.map((row) => {
      const meta = asMeta(row.metadata);
      const fromGroupId = metaNumber(meta, "fromClassGroupId");
      const toGroupId = metaNumber(meta, "toClassGroupId");
      return {
        id: row.id,
        timestamp: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
        fromGroupId,
        fromGroupLabel:
          metaString(meta, "fromClassGroupLabel") ||
          formatEntityLabel(metaString(meta, "fromClassGroupCode"), metaString(meta, "fromClassGroupName"), fromGroupId),
        toGroupId,
        toGroupLabel:
          metaString(meta, "toClassGroupLabel") ||
          formatEntityLabel(metaString(meta, "toClassGroupCode"), metaString(meta, "toClassGroupName"), toGroupId),
        actorName: (row.user_name ?? "").trim() || metaString(meta, "actorName") || "System",
      };
    });

    const replacements: CandidateReplacementHistoryEntry[] = replacementRes.rows.map((row) => {
      const meta = asMeta(row.metadata);
      const isV2 = metaString(meta, "mapping") === "old_replaced_by_new";
      const rawReplacedId = metaNumber(meta, "replacedCandidateId") ?? Number(row.entity_id ?? candidateId);
      const rawReplacementId = metaNumber(meta, "replacementCandidateId") ?? 0;
      const replacedId = isV2 ? rawReplacedId : rawReplacementId || rawReplacedId;
      const replacementId = isV2 ? rawReplacementId : rawReplacedId;
      const replacedCode = isV2 ? metaString(meta, "replacedCandidateCode") : metaString(meta, "replacementCandidateCode");
      const replacedName = isV2
        ? metaString(meta, "replacedCandidateName") || `Candidate #${replacedId}`
        : metaString(meta, "replacementCandidateName") || `Candidate #${replacedId}`;
      const replacementCode = isV2 ? metaString(meta, "replacementCandidateCode") : metaString(meta, "replacedCandidateCode");
      const replacementName = isV2
        ? metaString(meta, "replacementCandidateName") || `Candidate #${replacementId}`
        : metaString(meta, "replacedCandidateName") || `Candidate #${replacementId}`;
      return {
        id: row.id,
        timestamp: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
        replacedCandidateId: replacedId,
        replacedCandidateCode: replacedCode,
        replacedCandidateName: replacedName,
        replacementCandidateId: replacementId,
        replacementCandidateCode: replacementCode,
        replacementCandidateName: replacementName,
        companierName: metaString(meta, "companierName"),
        licenseNo: metaString(meta, "licenseNo"),
        positionTitle: metaString(meta, "positionTitle"),
        actorName: (row.user_name ?? "").trim() || metaString(meta, "actorName") || "System",
        direction: replacedId === candidateId ? "replaced_by" : "replaced",
      };
    });

    const examResults: CandidateResultHistoryEntry[] = examRes.rows.map((row) => {
      const datePart =
        row.exam_date instanceof Date
          ? row.exam_date.toISOString().slice(0, 10)
          : typeof row.exam_date === "string"
            ? row.exam_date.trim().slice(0, 10)
            : "";
      const timePart = typeof row.exam_time === "string" ? row.exam_time.trim() : "";
      const examDateTime = [datePart, timePart].filter(Boolean).join(" ") || "—";
      const examId = row.exam_id != null ? Number(row.exam_id) : null;
      return {
        id: Number(row.id),
        examId,
        examName: (row.exam_name ?? "").trim() || (examId != null ? `Exam #${examId}` : "Exam"),
        examDateTime,
        abroadEx: row.abroad_ex != null ? Number(row.abroad_ex) : null,
        localEx: row.local_ex != null ? Number(row.local_ex) : null,
        bl: row.bl != null ? Number(row.bl) : null,
        skill: row.skill != null ? Number(row.skill) : null,
        english: row.english != null ? Number(row.english) : null,
        result: (row.result ?? "").trim(),
        status: (row.status ?? "").trim(),
      };
    });

    return { groupChanges, replacements, examResults };
  } catch {
    return { groupChanges: [], replacements: [], examResults: [] };
  }
}
