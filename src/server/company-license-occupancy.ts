import type { AccessUser } from "@/lib/auth/permissions";
import {
  canAccessCompanyLicenseOccupancyReport,
  isScopedCompanyUser,
  normalizeLicenseStatusFilter,
  resolveOccupancyCompanyId,
  shouldDisplayOccupancyPosition,
} from "@/lib/company-license-occupancy";
import { pool } from "@/lib/db";
import type { AssignedCandidateBrief, CompanyLicensePositionSummary } from "@/server/license-positions";

function text(value: unknown): string {
  return value == null ? "" : String(value).trim();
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

export type OccupancyReplacementEntry = {
  id: string;
  timestamp: string;
  replacedCandidateId: number;
  replacedCandidateCode: string;
  replacedCandidateName: string;
  replacementCandidateId: number;
  replacementCandidateCode: string;
  replacementCandidateName: string;
};

export type OccupancyPositionSummary = CompanyLicensePositionSummary & {
  replacementCount: number;
  replacements: OccupancyReplacementEntry[];
};

export type OccupancyCompanyOption = {
  id: string;
  label: string;
};

export type OccupancyLicenseRow = {
  id: number;
  licenseNo: string;
  ame: string;
  status: "Active" | "Inactive";
  startDate: string;
  expireDate: string;
  licenseFilePath: string;
  totalQuota: number;
  occupiedCount: number;
  remainingCount: number;
  positions: OccupancyPositionSummary[];
};

export type OccupancyCompanyGroup = {
  id: number;
  name: string;
  code: string;
  licenseCount: number;
  totalQuota: number;
  occupiedCount: number;
  remainingCount: number;
  licenses: OccupancyLicenseRow[];
};

export type CompanyLicenseOccupancyReportData = {
  scopedCompany: boolean;
  hasSelection: boolean;
  companyOptions: OccupancyCompanyOption[];
  selectedCompanyId: string;
  selectedStatus: "" | "A" | "I";
  q: string;
  summary: {
    companyCount: number;
    licenseCount: number;
    totalQuota: number;
    occupiedCount: number;
    remainingCount: number;
  };
  companies: OccupancyCompanyGroup[];
};

export async function loadCompanyLicenseOccupancyReport(
  user: AccessUser,
  filters: { company?: string; status?: string; q?: string },
): Promise<CompanyLicenseOccupancyReportData> {
  if (!canAccessCompanyLicenseOccupancyReport(user)) {
    throw new Error("You do not have access to this report.");
  }

  const scopedCompany = isScopedCompanyUser(user);
  const effectiveCompanyId = resolveOccupancyCompanyId(user, filters.company);
  const selectedStatus = normalizeLicenseStatusFilter(filters.status);
  const q = (filters.q ?? "").trim();
  const term = q.toLowerCase();
  const hasSelection = effectiveCompanyId != null || q.length > 0;

  const companyOptionsParams: unknown[] = [];
  let companyOptionsWhere = "deleted_at IS NULL";
  if (scopedCompany && effectiveCompanyId != null) {
    companyOptionsParams.push(effectiveCompanyId);
    companyOptionsWhere += ` AND id = $${companyOptionsParams.length}`;
  }

  const companyOptionsRes = await pool.query<{ id: number; code: string | null; name: string | null }>(
    `SELECT id, code, name
     FROM companiers
     WHERE ${companyOptionsWhere}
     ORDER BY name ASC NULLS LAST, id ASC
     LIMIT 500`,
    companyOptionsParams,
  );

  const companyOptions = companyOptionsRes.rows.map((r) => {
    const code = text(r.code);
    const name = text(r.name) || `Company #${r.id}`;
    return { id: String(r.id), label: code ? `(${code}) ${name}` : name };
  });

  if (!hasSelection) {
    return {
      scopedCompany,
      hasSelection: false,
      companyOptions,
      selectedCompanyId: "",
      selectedStatus,
      q,
      summary: { companyCount: 0, licenseCount: 0, totalQuota: 0, occupiedCount: 0, remainingCount: 0 },
      companies: [],
    };
  }

  const licenseParams: unknown[] = [];
  const licenseWhere: string[] = ["comp.deleted_at IS NULL"];
  if (effectiveCompanyId != null) {
    licenseParams.push(effectiveCompanyId);
    licenseWhere.push(`l.companier_id = $${licenseParams.length}`);
  }
  if (selectedStatus) {
    licenseParams.push(selectedStatus);
    licenseWhere.push(`UPPER(btrim(COALESCE(l.status, 'A'))) = $${licenseParams.length}`);
  }

  const licensesRes = await pool.query<{
    id: number;
    companier_id: number;
    company_code: string | null;
    company_name: string | null;
    license_no: string | null;
    ame: string | null;
    status: string | null;
    start_date: string | null;
    expire_date: string | null;
    license_file_path: string | null;
  }>(
    `SELECT l.id,
            l.companier_id,
            comp.code AS company_code,
            comp.name AS company_name,
            l.license_no,
            COALESCE(l.ame, '') AS ame,
            UPPER(btrim(COALESCE(l.status, 'A'))) AS status,
            COALESCE(to_char(l.license_start_date, 'YYYY-MM-DD'), '') AS start_date,
            COALESCE(to_char(l.license_expire_date, 'YYYY-MM-DD'), '') AS expire_date,
            COALESCE(l.license_file_path, '') AS license_file_path
     FROM licenses l
     JOIN companiers comp ON comp.id = l.companier_id
     WHERE ${licenseWhere.join(" AND ")}
     ORDER BY comp.name ASC NULLS LAST, l.id DESC`,
    licenseParams,
  );

  const licenseIds = licensesRes.rows.map((r) => Number(r.id));
  const companyIds = Array.from(new Set(licensesRes.rows.map((r) => Number(r.companier_id))));

  const lpByLicense = new Map<number, Array<{ positionId: string; title: string; quantity: number }>>();
  const candidatesByCompanyPos = new Map<string, AssignedCandidateBrief[]>();
  const replacementsByCompanyLicPos = new Map<string, OccupancyReplacementEntry[]>();
  const replacementsByCompanyPos = new Map<string, OccupancyReplacementEntry[]>();

  if (licenseIds.length > 0 && companyIds.length > 0) {
    const [lpRes, candRes, replacementRes] = await Promise.all([
      pool.query<{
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
         ORDER BY lp.id ASC`,
        [licenseIds],
      ),
      pool.query<{
        id: number;
        companier_id: number;
        position_id: string;
        name: string | null;
        passport_no: string | null;
        arc_no: string | null;
        visa_mp: string | null;
        flight_date: string | null;
        status: string | null;
      }>(
        `SELECT c.id,
                c.companier_id,
                c.position_id::text AS position_id,
                c.name,
                c.passport_no,
                COALESCE((SELECT arc_number FROM arcs WHERE candidate_id = c.id ORDER BY id DESC LIMIT 1), '') AS arc_no,
                COALESCE((SELECT visa_mp_no FROM visa_immigrations WHERE candidate_id = c.id ORDER BY id DESC LIMIT 1), '') AS visa_mp,
                COALESCE((SELECT to_char(flight_date, 'YYYY-MM-DD') FROM flight_schedules WHERE candidate_id = c.id ORDER BY id DESC LIMIT 1), '') AS flight_date,
                UPPER(btrim(COALESCE(c.status, 'A'))) AS status
         FROM candidates c
         WHERE c.deleted_at IS NULL
           AND c.companier_id = ANY($1::int[])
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
        [companyIds],
      ),
      pool.query<{
        id: string;
        created_at: Date | string;
        entity_id: string | null;
        metadata: unknown;
      }>(
        `SELECT id::text AS id, created_at, entity_id, metadata
         FROM audit_logs
         WHERE entity_type = 'candidates'
           AND action = 'candidate_replacement'
           AND COALESCE(metadata->>'companierId', '') = ANY($1::text[])
         ORDER BY created_at ASC, id ASC`,
        [companyIds.map((id) => String(id))],
      ),
    ]);

    for (const row of lpRes.rows) {
      const lid = Number(row.license_id);
      const list = lpByLicense.get(lid) ?? [];
      list.push({
        positionId: text(row.position_id),
        title: text(row.title) || `Position #${row.position_id}`,
        quantity: Math.max(0, Number(row.quantity ?? 0)),
      });
      lpByLicense.set(lid, list);
    }

    for (const row of candRes.rows) {
      const key = `${Number(row.companier_id)}:${text(row.position_id)}`;
      const rawStatus = text(row.status);
      const statusLabel = rawStatus === "A" ? "Active" : rawStatus === "P" ? "Pending" : rawStatus || "Active";
      const list = candidatesByCompanyPos.get(key) ?? [];
      list.push({
        id: Number(row.id),
        name: text(row.name) || `Candidate #${row.id}`,
        passportNo: text(row.passport_no),
        arcNo: text(row.arc_no),
        visaMp: text(row.visa_mp),
        flightDate: text(row.flight_date),
        status: statusLabel,
      });
      candidatesByCompanyPos.set(key, list);
    }

    for (const row of replacementRes.rows) {
      const meta = asMeta(row.metadata);
      const cid = metaString(meta, "companierId");
      const pid = metaString(meta, "positionId");
      if (!cid || !pid) continue;
      const lid = metaString(meta, "licenseId");
      const isV2 = metaString(meta, "mapping") === "old_replaced_by_new";
      const rawReplacedId = metaNumber(meta, "replacedCandidateId") ?? Number(row.entity_id ?? 0);
      const rawReplacementId = metaNumber(meta, "replacementCandidateId") ?? 0;
      const replacedId = isV2 ? rawReplacedId : rawReplacementId || rawReplacedId;
      const replacementId = isV2 ? rawReplacementId : rawReplacedId;
      const entry: OccupancyReplacementEntry = {
        id: row.id,
        timestamp: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
        replacedCandidateId: replacedId,
        replacedCandidateCode: isV2
          ? metaString(meta, "replacedCandidateCode")
          : metaString(meta, "replacementCandidateCode"),
        replacedCandidateName:
          (isV2
            ? metaString(meta, "replacedCandidateName")
            : metaString(meta, "replacementCandidateName")) || `Candidate #${replacedId}`,
        replacementCandidateId: replacementId,
        replacementCandidateCode: isV2
          ? metaString(meta, "replacementCandidateCode")
          : metaString(meta, "replacedCandidateCode"),
        replacementCandidateName:
          (isV2
            ? metaString(meta, "replacementCandidateName")
            : metaString(meta, "replacedCandidateName")) || `Candidate #${replacementId}`,
      };
      if (lid) {
        const licPosKey = `${cid}:${lid}:${pid}`;
        const list = replacementsByCompanyLicPos.get(licPosKey) ?? [];
        list.push(entry);
        replacementsByCompanyLicPos.set(licPosKey, list);
      } else {
        const posKey = `${cid}:${pid}`;
        const list = replacementsByCompanyPos.get(posKey) ?? [];
        list.push(entry);
        replacementsByCompanyPos.set(posKey, list);
      }
    }
  }

  const companyGroups = new Map<number, OccupancyCompanyGroup>();

  for (const row of licensesRes.rows) {
    const cid = Number(row.companier_id);
    const lid = Number(row.id);
    const companyName = text(row.company_name) || `Company #${cid}`;
    const companyCode = text(row.company_code);
    const licenseNo = text(row.license_no) || `#${lid}`;
    const ame = text(row.ame);

    const rawPositions = lpByLicense.get(lid) ?? [];
    const headerMatches =
      !term ||
      companyName.toLowerCase().includes(term) ||
      companyCode.toLowerCase().includes(term) ||
      licenseNo.toLowerCase().includes(term) ||
      ame.toLowerCase().includes(term);

    const positions: OccupancyPositionSummary[] = [];
    for (const lp of rawPositions) {
      const assigned = candidatesByCompanyPos.get(`${cid}:${lp.positionId}`) ?? [];
      if (!shouldDisplayOccupancyPosition(lp.quantity, assigned.length)) {
        continue;
      }
      const posReplacements =
        replacementsByCompanyLicPos.get(`${cid}:${lid}:${lp.positionId}`) ??
        replacementsByCompanyPos.get(`${cid}:${lp.positionId}`) ??
        [];
      const matchingCandidates = headerMatches
        ? assigned
        : assigned.filter(
            (cand) =>
              cand.name.toLowerCase().includes(term) ||
              cand.passportNo.toLowerCase().includes(term) ||
              cand.arcNo.toLowerCase().includes(term) ||
              cand.visaMp.toLowerCase().includes(term),
          );
      const matchingReplacement =
        !headerMatches &&
        posReplacements.some(
          (rep) =>
            rep.replacedCandidateName.toLowerCase().includes(term) ||
            rep.replacedCandidateCode.toLowerCase().includes(term) ||
            rep.replacementCandidateName.toLowerCase().includes(term) ||
            rep.replacementCandidateCode.toLowerCase().includes(term),
        );
      if (
        !headerMatches &&
        matchingCandidates.length === 0 &&
        !matchingReplacement &&
        !lp.title.toLowerCase().includes(term)
      ) {
        continue;
      }
      const occupiedList =
        headerMatches || lp.title.toLowerCase().includes(term) ? assigned : matchingCandidates;
      positions.push({
        positionId: lp.positionId,
        title: lp.title,
        quantity: lp.quantity,
        assignedCount: assigned.length,
        remainingCount: Math.max(0, lp.quantity - assigned.length),
        candidates: occupiedList,
        replacementCount: posReplacements.length,
        replacements: posReplacements,
      });
    }

    if (!headerMatches && positions.length === 0) {
      continue;
    }

    const totalQuota = positions.reduce((sum, pos) => sum + pos.quantity, 0);
    const occupiedCount = positions.reduce((sum, pos) => sum + pos.assignedCount, 0);
    const remainingCount = positions.reduce((sum, pos) => sum + pos.remainingCount, 0);

    const licenseRow: OccupancyLicenseRow = {
      id: lid,
      licenseNo,
      ame,
      status: text(row.status) === "I" ? "Inactive" : "Active",
      startDate: text(row.start_date),
      expireDate: text(row.expire_date),
      licenseFilePath: text(row.license_file_path),
      totalQuota,
      occupiedCount,
      remainingCount,
      positions,
    };

    const existing = companyGroups.get(cid);
    if (existing) {
      existing.licenses.push(licenseRow);
      existing.licenseCount += 1;
      existing.totalQuota += totalQuota;
      existing.occupiedCount += occupiedCount;
      existing.remainingCount += remainingCount;
    } else {
      companyGroups.set(cid, {
        id: cid,
        name: companyName,
        code: companyCode,
        licenseCount: 1,
        totalQuota,
        occupiedCount,
        remainingCount,
        licenses: [licenseRow],
      });
    }
  }

  const companies = Array.from(companyGroups.values());
  const summary = companies.reduce(
    (acc, comp) => ({
      companyCount: acc.companyCount + 1,
      licenseCount: acc.licenseCount + comp.licenseCount,
      totalQuota: acc.totalQuota + comp.totalQuota,
      occupiedCount: acc.occupiedCount + comp.occupiedCount,
      remainingCount: acc.remainingCount + comp.remainingCount,
    }),
    { companyCount: 0, licenseCount: 0, totalQuota: 0, occupiedCount: 0, remainingCount: 0 },
  );

  return {
    scopedCompany,
    hasSelection: true,
    companyOptions,
    selectedCompanyId: effectiveCompanyId != null ? String(effectiveCompanyId) : "",
    selectedStatus,
    q,
    summary,
    companies,
  };
}
