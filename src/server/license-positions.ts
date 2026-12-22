import { pool } from "@/lib/db";
import {
  evaluateLicensePositionQuota,
  normalizeCompanyEntityType,
  type LicensePositionAssignment,
  type StoredLicensePosition,
} from "@/lib/license-positions";
import type { SqlClient } from "@/lib/payment-ledger";

export type { LicensePositionAssignment, LicensePositionView, StoredLicensePosition } from "@/lib/license-positions";
export {
  evaluateLicensePositionQuota,
  licensePositionExportLines,
  normalizeCompanyEntityType,
  parseLicensePositionsPayload,
  presentLicensePosition,
} from "@/lib/license-positions";

export type LicensePositionOption = {
  id: string;
  title: string;
};

export type LicensePositionDraft = {
  positionId: string;
  quantity: string;
};

function text(value: unknown): string {
  if (value == null) return "";
  return String(value).trim();
}

/** Position rows for a license the caller has already been allowed to read. */
export async function loadLicensePositions(licenseId: number): Promise<StoredLicensePosition[]> {
  const result = await pool.query(
    `SELECT lp.id,
            lp.position_id::text AS position_id,
            COALESCE(p.title, '') AS title,
            COALESCE(lp.quantity::text, '') AS quantity,
            COALESCE(to_char(lp.created_at, 'YYYY-MM-DD HH24:MI:SS'), '') AS created_at,
            COALESCE(to_char(lp.updated_at, 'YYYY-MM-DD HH24:MI:SS'), '') AS updated_at
     FROM license_positions lp
     LEFT JOIN positions p ON p.id::text = lp.position_id::text
     WHERE lp.license_id = $1
     ORDER BY lp.id`,
    [licenseId],
  );
  return result.rows.map((row: Record<string, unknown>) => ({
    id: Number(row.id),
    positionId: text(row.position_id),
    title: text(row.title),
    quantity: text(row.quantity),
    createdAt: text(row.created_at),
    updatedAt: text(row.updated_at),
  }));
}

export async function loadLicensePositionEditorData(
  licenseId: number | null,
): Promise<{ options: LicensePositionOption[]; initialRows: LicensePositionDraft[] }> {
  const [positionsRes, stored] = await Promise.all([
    pool.query<{ id: string; title: string }>(
      `SELECT id::text AS id, COALESCE(title, '') AS title
       FROM positions
       WHERE btrim(COALESCE(status, 'A')) = 'A'
       ORDER BY title ASC, id ASC`,
    ),
    licenseId != null ? loadLicensePositions(licenseId) : Promise.resolve([]),
  ]);

  const options: LicensePositionOption[] = positionsRes.rows.map((row) => ({
    id: text(row.id),
    title: text(row.title) || `Position #${row.id}`,
  }));
  const seenOption = new Set(options.map((item) => item.id));

  const seenAssigned = new Set<string>();
  const initialRows: LicensePositionDraft[] = [];
  for (const row of stored) {
    const qty = Number(row.quantity);
    if (!row.positionId || !Number.isFinite(qty) || qty <= 0) continue;
    if (seenAssigned.has(row.positionId)) continue;
    seenAssigned.add(row.positionId);
    if (!seenOption.has(row.positionId)) {
      seenOption.add(row.positionId);
      options.push({ id: row.positionId, title: row.title || `Deleted Position #${row.positionId}` });
    }
    initialRows.push({ positionId: row.positionId, quantity: String(Math.floor(qty)) });
  }

  return { options, initialRows };
}

export async function replaceLicensePositions(
  db: SqlClient,
  licenseId: number,
  rows: LicensePositionAssignment[],
): Promise<void> {
  await db.query(`DELETE FROM license_positions WHERE license_id = $1`, [licenseId]);
  for (const row of rows) {
    await db.query(
      `INSERT INTO license_positions (license_id, position_id, quantity, created_at, updated_at)
       VALUES ($1, $2, $3, NOW(), NOW())`,
      [licenseId, row.positionId, row.quantity],
    );
  }
}

export async function assertCandidatePositionQuota(
  db: SqlClient,
  input: {
    companierId: number | null;
    positionId: number | null;
    candidateId: number | null;
    replacedByCandidateId?: number | null;
    status: string | null;
  },
): Promise<void> {
  if (input.companierId == null || input.positionId == null) return;
  if (input.companierId <= 0 || input.positionId <= 0) return;
  if ((input.status ?? "A").trim().toUpperCase() === "I") return;
  const excludeIds = [input.candidateId, input.replacedByCandidateId].filter(
    (v): v is number => v != null && Number.isInteger(v) && v > 0,
  );

  const [quotaRes, anyRes, assignedRes, posRes] = await Promise.all([
    db.query<{ total_quota: string }>(
      `SELECT COALESCE(SUM(COALESCE(lp.quantity, 0)), 0)::text AS total_quota
       FROM license_positions lp
       JOIN licenses l ON l.id = lp.license_id
       WHERE l.companier_id = $1
         AND lp.position_id = $2
         AND btrim(COALESCE(l.status, 'A')) = 'A'
         AND COALESCE(lp.quantity, 0) > 0`,
      [input.companierId, input.positionId],
    ),
    db.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt
       FROM license_positions lp
       JOIN licenses l ON l.id = lp.license_id
       WHERE l.companier_id = $1
         AND btrim(COALESCE(l.status, 'A')) = 'A'
         AND COALESCE(lp.quantity, 0) > 0`,
      [input.companierId],
    ),
    db.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt
       FROM candidates c
       WHERE c.deleted_at IS NULL
         AND c.companier_id = $1
         AND c.position_id = $2
         AND btrim(COALESCE(c.status, 'A')) <> 'I'
         AND UPPER(btrim(COALESCE(c.company_status, ''))) <> 'REPLACED'
         AND NOT EXISTS (
           SELECT 1
           FROM candidates rep
           WHERE rep.deleted_at IS NULL
             AND rep.companier_id = c.companier_id
             AND rep.position_id = c.position_id
             AND rep.replaced_by_candidate_id = c.id
             AND btrim(COALESCE(rep.status, 'A')) <> 'I'
         )
         AND NOT EXISTS (
           SELECT 1
           FROM audit_logs al
           WHERE al.entity_type = 'candidates'
             AND al.action = 'candidate_replacement'
             AND COALESCE(al.metadata->>'companierId', '') = c.companier_id::text
             AND COALESCE(al.metadata->>'positionId', '') = c.position_id::text
             AND (
               CASE
                 WHEN COALESCE(al.metadata->>'mapping', '') = 'old_replaced_by_new'
                   THEN COALESCE(al.metadata->>'replacedCandidateId', '')
                 ELSE COALESCE(al.metadata->>'replacementCandidateId', '')
               END
             ) = c.id::text
             AND NOT EXISTS (
               SELECT 1
               FROM audit_logs al_newer
               WHERE al_newer.entity_type = 'candidates'
                 AND al_newer.action = 'candidate_replacement'
                 AND COALESCE(al_newer.metadata->>'companierId', '') = c.companier_id::text
                 AND COALESCE(al_newer.metadata->>'positionId', '') = c.position_id::text
                 AND (al_newer.created_at, al_newer.id) > (al.created_at, al.id)
                 AND (
                   CASE
                     WHEN COALESCE(al_newer.metadata->>'mapping', '') = 'old_replaced_by_new'
                       THEN COALESCE(al_newer.metadata->>'replacementCandidateId', '')
                     ELSE COALESCE(al_newer.metadata->>'replacedCandidateId', '')
                   END
                 ) = c.id::text
             )
         )
         AND (CARDINALITY($3::int[]) = 0 OR c.id <> ALL($3::int[]))`,
      [input.companierId, input.positionId, excludeIds],
    ),
    db.query<{ title: string | null }>(`SELECT title FROM positions WHERE id = $1 LIMIT 1`, [input.positionId]),
  ]);

  const error = evaluateLicensePositionQuota({
    positionTitle: text(posRes.rows[0]?.title) || `Position #${input.positionId}`,
    totalQuota: Number(quotaRes.rows[0]?.total_quota ?? 0),
    assignedCount: Number(assignedRes.rows[0]?.cnt ?? 0),
    companyHasLicensedPositions: Number(anyRes.rows[0]?.cnt ?? 0) > 0,
  });
  if (error) throw new Error(error);
}

export type AssignedCandidateBrief = {
  id: number;
  name: string;
  passportNo: string;
  arcNo: string;
  visaMp: string;
  flightDate: string;
  status: string;
};

export type CompanyLicensePositionSummary = {
  positionId: string;
  title: string;
  quantity: number;
  assignedCount: number;
  remainingCount: number;
  candidates: AssignedCandidateBrief[];
};

export type CompanyLicenseSummary = {
  id: number;
  licenseNo: string;
  ame: string;
  status: string;
  startDate: string;
  expireDate: string;
  licenseFilePath: string;
  positions: CompanyLicensePositionSummary[];
};

export type CompanyLicensesPanelData = {
  company: {
    id: number;
    code: string;
    name: string;
    entityType: "Company" | "Individual";
    email: string;
    mobile: string;
    address: string;
    status: string;
  };
  licenses: CompanyLicenseSummary[];
  positionOptions: LicensePositionOption[];
};

export async function loadCompanyLicensesPanelData(companyId: number): Promise<CompanyLicensesPanelData | null> {
  const companyRes = await pool.query<{
    id: number;
    code: string | null;
    name: string | null;
    owner_name: string | null;
    email: string | null;
    mobile: string | null;
    address: string | null;
    status: string | null;
  }>(
    `SELECT id, code, name, owner_name, email, mobile, address, btrim(COALESCE(status, 'A')) AS status
     FROM companiers
     WHERE id = $1 AND deleted_at IS NULL
     LIMIT 1`,
    [companyId],
  );
  const companyRow = companyRes.rows[0];
  if (!companyRow) return null;

  const [licensesRes, candidatesRes, editorData] = await Promise.all([
    pool.query<{
      id: number;
      license_no: string | null;
      ame: string | null;
      status: string | null;
      start_date: string | null;
      expire_date: string | null;
      license_file_path: string | null;
    }>(
      `SELECT id,
              license_no,
              COALESCE(ame, '') AS ame,
              btrim(COALESCE(status, 'A')) AS status,
              COALESCE(to_char(license_start_date, 'YYYY-MM-DD'), '') AS start_date,
              COALESCE(to_char(license_expire_date, 'YYYY-MM-DD'), '') AS expire_date,
              COALESCE(license_file_path, '') AS license_file_path
       FROM licenses
       WHERE companier_id = $1
       ORDER BY id DESC`,
      [companyId],
    ),
    pool.query<{
      id: number;
      name: string | null;
      passport_no: string | null;
      arc_no: string | null;
      visa_mp: string | null;
      flight_date: string | null;
      status: string | null;
      position_id: string | null;
    }>(
      `SELECT c.id,
              c.name,
              c.passport_no,
              COALESCE((SELECT arc_number FROM arcs WHERE candidate_id = c.id ORDER BY id DESC LIMIT 1), '') AS arc_no,
              COALESCE((SELECT visa_mp_no FROM visa_immigrations WHERE candidate_id = c.id ORDER BY id DESC LIMIT 1), '') AS visa_mp,
              COALESCE((SELECT to_char(flight_date, 'YYYY-MM-DD') FROM flight_schedules WHERE candidate_id = c.id ORDER BY id DESC LIMIT 1), '') AS flight_date,
              btrim(COALESCE(c.status, 'A')) AS status,
              c.position_id::text AS position_id
       FROM candidates c
       WHERE c.deleted_at IS NULL
         AND c.companier_id = $1
         AND c.position_id IS NOT NULL
         AND btrim(COALESCE(c.status, 'A')) <> 'I'
         AND UPPER(btrim(COALESCE(c.company_status, ''))) <> 'REPLACED'
         AND NOT EXISTS (
           SELECT 1
           FROM candidates rep
           WHERE rep.deleted_at IS NULL
             AND rep.companier_id = c.companier_id
             AND rep.position_id = c.position_id
             AND rep.replaced_by_candidate_id = c.id
             AND btrim(COALESCE(rep.status, 'A')) <> 'I'
         )
         AND NOT EXISTS (
           SELECT 1
           FROM audit_logs al
           WHERE al.entity_type = 'candidates'
             AND al.action = 'candidate_replacement'
             AND COALESCE(al.metadata->>'companierId', '') = c.companier_id::text
             AND COALESCE(al.metadata->>'positionId', '') = c.position_id::text
             AND (
               CASE
                 WHEN COALESCE(al.metadata->>'mapping', '') = 'old_replaced_by_new'
                   THEN COALESCE(al.metadata->>'replacedCandidateId', '')
                 ELSE COALESCE(al.metadata->>'replacementCandidateId', '')
               END
             ) = c.id::text
             AND NOT EXISTS (
               SELECT 1
               FROM audit_logs al_newer
               WHERE al_newer.entity_type = 'candidates'
                 AND al_newer.action = 'candidate_replacement'
                 AND COALESCE(al_newer.metadata->>'companierId', '') = c.companier_id::text
                 AND COALESCE(al_newer.metadata->>'positionId', '') = c.position_id::text
                 AND (al_newer.created_at, al_newer.id) > (al.created_at, al.id)
                 AND (
                   CASE
                     WHEN COALESCE(al_newer.metadata->>'mapping', '') = 'old_replaced_by_new'
                       THEN COALESCE(al_newer.metadata->>'replacementCandidateId', '')
                     ELSE COALESCE(al_newer.metadata->>'replacedCandidateId', '')
                   END
                 ) = c.id::text
             )
         )
       ORDER BY c.id DESC`,
      [companyId],
    ),
    loadLicensePositionEditorData(null),
  ]);

  const candidatesByPos = new Map<string, AssignedCandidateBrief[]>();
  for (const row of candidatesRes.rows) {
    const posId = text(row.position_id);
    if (!posId) continue;
    const rawStatus = text(row.status).toUpperCase();
    const statusLabel = rawStatus === "A" ? "Active" : rawStatus === "P" ? "Pending" : rawStatus || "Active";
    const list = candidatesByPos.get(posId) ?? [];
    list.push({
      id: Number(row.id),
      name: text(row.name) || `Candidate #${row.id}`,
      passportNo: text(row.passport_no),
      arcNo: text(row.arc_no),
      visaMp: text(row.visa_mp),
      flightDate: text(row.flight_date),
      status: statusLabel,
    });
    candidatesByPos.set(posId, list);
  }

  const licenseIds = licensesRes.rows.map((row) => Number(row.id));
  const positionsByLicense = new Map<number, CompanyLicensePositionSummary[]>();
  if (licenseIds.length > 0) {
    const lpRes = await pool.query<{
      license_id: number;
      position_id: string;
      title: string | null;
      quantity: number | null;
    }>(
      `SELECT lp.license_id,
              lp.position_id::text AS position_id,
              COALESCE(p.title, '') AS title,
              lp.quantity
       FROM license_positions lp
       LEFT JOIN positions p ON p.id = lp.position_id
       WHERE lp.license_id = ANY($1::int[])
         AND COALESCE(lp.quantity, 0) > 0
       ORDER BY lp.id ASC`,
      [licenseIds],
    );
    for (const row of lpRes.rows) {
      const lid = Number(row.license_id);
      const posId = text(row.position_id);
      const qty = Number(row.quantity ?? 0);
      const assigned = candidatesByPos.get(posId) ?? [];
      const list = positionsByLicense.get(lid) ?? [];
      list.push({
        positionId: posId,
        title: text(row.title) || `Deleted Position #${posId}`,
        quantity: qty,
        assignedCount: assigned.length,
        remainingCount: Math.max(0, qty - assigned.length),
        candidates: assigned,
      });
      positionsByLicense.set(lid, list);
    }
  }

  return {
    company: {
      id: Number(companyRow.id),
      code: text(companyRow.code),
      name: text(companyRow.name) || `Company #${companyRow.id}`,
      entityType: normalizeCompanyEntityType(companyRow.owner_name),
      email: text(companyRow.email),
      mobile: text(companyRow.mobile),
      address: text(companyRow.address),
      status: text(companyRow.status) === "I" ? "Inactive" : "Active",
    },
    licenses: licensesRes.rows.map((row) => ({
      id: Number(row.id),
      licenseNo: text(row.license_no) || `#${row.id}`,
      ame: text(row.ame),
      status: text(row.status) === "I" ? "Inactive" : "Active",
      startDate: text(row.start_date),
      expireDate: text(row.expire_date),
      licenseFilePath: text(row.license_file_path),
      positions: positionsByLicense.get(Number(row.id)) ?? [],
    })),
    positionOptions: editorData.options,
  };
}
