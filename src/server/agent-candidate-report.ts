import type { AccessUser } from "@/lib/auth/permissions";
import {
  formatContractPeriod,
  formatReportCell,
  type AgencyCandidateFieldKey,
} from "@/lib/agency-candidate-report";
import { resolveEffectiveAgentIdForPdf } from "@/lib/candidate-agent-scope";
import { pool } from "@/lib/db";

export type AgentCandidateReportRow = Record<AgencyCandidateFieldKey, string> & {
  id: number;
};

export async function loadAgentCandidateListReport(
  user: AccessUser,
  requestedAgentId: string | undefined,
): Promise<{ agentId: number | null; rows: AgentCandidateReportRow[] }> {
  const effectiveAgentId = resolveEffectiveAgentIdForPdf(user, requestedAgentId);
  if (effectiveAgentId == null) {
    return { agentId: null, rows: [] };
  }

  const res = await pool.query<Record<string, unknown>>(
    `SELECT
       c.id,
       COALESCE(ag.name, '') AS agency_name,
       COALESCE(c.code, '') AS registration_serial_no,
       COALESCE(c.name, '') AS candidate_name,
       COALESCE(NULLIF(btrim(c.nationality), ''), NULLIF(btrim(ct.name), ''), '') AS nationality,
       COALESCE(c.passport_no, '') AS passport_no,
       COALESCE(to_char(c.dob, 'YYYY-MM-DD'), '') AS dob,
       COALESCE(c.gender, '') AS gender,
       COALESCE(NULLIF(btrim(pos.title), ''), NULLIF(btrim(c.position), ''), '') AS position_title,
       COALESCE(latest_visa.visa_mp_no, '') AS mp_no,
       COALESCE(comp.name, '') AS company_name,
       COALESCE(
         NULLIF(btrim(comp.license_no), ''),
         NULLIF(btrim(comp.vat_no), ''),
         NULLIF(btrim(latest_lic.license_no), ''),
         ''
       ) AS ame,
       COALESCE(NULLIF(btrim(comp.mobile), ''), NULLIF(btrim(comp.owner_mobile), ''), '') AS company_phone_no,
       COALESCE(comp.address, '') AS company_address,
       COALESCE(latest_arc.arc_number, '') AS arc_no,
       COALESCE(NULLIF(btrim(latest_doc.issue_type), ''), NULLIF(btrim(c.company_status), ''), '') AS type_of_contact,
       COALESCE(to_char(latest_lc.issue_date, 'YYYY-MM-DD'), '') AS lc_issue_date,
       COALESCE(to_char(latest_lc.expire_date, 'YYYY-MM-DD'), '') AS lc_expire_date,
       COALESCE(
         to_char(latest_lc.issue_date, 'YYYY-MM-DD'),
         to_char(latest_arc.issue_date, 'YYYY-MM-DD'),
         to_char(latest_visa.issue_date, 'YYYY-MM-DD'),
         ''
       ) AS issue_date,
       COALESCE(
         to_char(latest_lc.expire_date, 'YYYY-MM-DD'),
         to_char(latest_arc.expire_date, 'YYYY-MM-DD'),
         to_char(latest_visa.expire_date, 'YYYY-MM-DD'),
         ''
       ) AS expired_date
     FROM candidates c
     LEFT JOIN agenciers ag ON ag.id = c.agencier_id
     LEFT JOIN countries ct ON ct.id = c.country_id
     LEFT JOIN positions pos ON pos.id = c.position_id
     LEFT JOIN companiers comp ON comp.id = c.companier_id
     LEFT JOIN LATERAL (
       SELECT v.visa_mp_no, v.issue_date, v.expire_date
       FROM visa_immigrations v
       WHERE v.candidate_id = c.id
       ORDER BY v.id DESC
       LIMIT 1
     ) latest_visa ON true
     LEFT JOIN LATERAL (
       SELECT a.arc_number, a.issue_date, a.expire_date
       FROM arcs a
       WHERE a.candidate_id = c.id
       ORDER BY a.id DESC
       LIMIT 1
     ) latest_arc ON true
     LEFT JOIN LATERAL (
       SELECT lc.issue_date, lc.expire_date
       FROM labour_contracts lc
       WHERE lc.candidate_id = c.id
       ORDER BY lc.id DESC
       LIMIT 1
     ) latest_lc ON true
     LEFT JOIN LATERAL (
       SELECT l.license_no
       FROM licenses l
       WHERE l.companier_id = c.companier_id
       ORDER BY l.id DESC
       LIMIT 1
     ) latest_lic ON true
     LEFT JOIN LATERAL (
       SELECT cd.issue_type
       FROM candidate_documents cd
       WHERE cd.candidate_id = c.id
         AND NULLIF(btrim(cd.issue_type), '') IS NOT NULL
       ORDER BY cd.id DESC
       LIMIT 1
     ) latest_doc ON true
     WHERE c.deleted_at IS NULL
       AND c.agent_id = $1
     ORDER BY c.id DESC`,
    [effectiveAgentId],
  );

  return {
    agentId: effectiveAgentId,
    rows: res.rows.map((row) => ({
      id: Number(row.id),
      agencyName: formatReportCell(String(row.agency_name ?? "")),
      registrationSerialNo: formatReportCell(String(row.registration_serial_no ?? "")),
      candidateName: formatReportCell(String(row.candidate_name ?? "")),
      nationality: formatReportCell(String(row.nationality ?? "")),
      passportNo: formatReportCell(String(row.passport_no ?? "")),
      dob: formatReportCell(String(row.dob ?? "")),
      gender: formatReportCell(String(row.gender ?? "")),
      position: formatReportCell(String(row.position_title ?? "")),
      mpNo: formatReportCell(String(row.mp_no ?? "")),
      companyName: formatReportCell(String(row.company_name ?? "")),
      ame: formatReportCell(String(row.ame ?? "")),
      companyPhoneNo: formatReportCell(String(row.company_phone_no ?? "")),
      companyAddress: formatReportCell(String(row.company_address ?? "")),
      arcNo: formatReportCell(String(row.arc_no ?? "")),
      typeOfContact: formatReportCell(String(row.type_of_contact ?? "")),
      contactPeriod: formatContractPeriod(String(row.lc_issue_date ?? ""), String(row.lc_expire_date ?? "")),
      issueDate: formatReportCell(String(row.issue_date ?? "")),
      expiredDate: formatReportCell(String(row.expired_date ?? "")),
    })),
  };
}
