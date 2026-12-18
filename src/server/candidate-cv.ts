import type { AccessUser } from "@/lib/auth/permissions";
import { formatContractPeriod, formatReportCell } from "@/lib/agency-candidate-report";
import { pool } from "@/lib/db";
import { normalizeCompanyEntityType } from "@/lib/license-positions";
import { statusLabel } from "@/lib/utils";
import { assertCanRead, getResource, visibilitySql } from "@/server/resources";

export type CandidateCvData = {
  id: number;
  code: string;
  name: string;
  initials: string;
  photoPath: string;
  agency: string;
  position: string;
  classGroup: string;
  nationality: string;
  mobile: string;
  email: string;
  presentAddress: string;
  permanentAddress: string;
  dob: string;
  gender: string;
  fatherName: string;
  motherName: string;
  maritalStatus: string;
  bloodGroup: string;
  height: string;
  weight: string;
  abroadExperience: string;
  localExperience: string;
  skills: string;
  languages: string;
  educationSummary: string;
  experienceSummary: string;
  aboutMe: string;
  passportNo: string;
  passportIssueDate: string;
  passportExpireDate: string;
  nid: string;
  bid: string;
  stampOnFile: string;
  policeClearance: {
    authority: string;
    country: string;
    issueDate: string;
    expireDate: string;
    status: string;
  } | null;
  medical: {
    country: string;
    issueDate: string;
    expireDate: string;
    status: string;
  } | null;
  immigrationRecipe: {
    issueType: string;
    documentNo: string;
    issueDate: string;
    expireDate: string;
    status: string;
    remarks: string;
  } | null;
  visa: {
    mpNo: string;
    issueDate: string;
    expireDate: string;
    status: string;
  } | null;
  employer: {
    companyName: string;
    companyType: string;
    contactType: string;
    companyPhone: string;
    companyAddress: string;
    idNo: string;
    employerLiabilityExpireDate: string;
    licenseNo: string;
    ame: string;
  } | null;
  deployment: {
    typeOfContact: string;
    contactPeriod: string;
    contractIssueDate: string;
    contractExpireDate: string;
    mpNo: string;
    bmetTrainingDates: string;
    bmetStatus: string;
    flightAirline: string;
    flightDateTime: string;
    arcNo: string;
    arcIssueDate: string;
    arcExpireDate: string;
    arcStatus: string;
    paymentSummary: string;
  } | null;
  documents: Array<{
    title: string;
    documentNo: string;
    issueDate: string;
    expireDate: string;
    remarks: string;
  }>;
};

function computeInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "CV";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

function fmtStatus(raw: unknown): string {
  const text = String(raw ?? "").trim();
  if (!text) return "-";
  return statusLabel(text) || text;
}

export async function loadCandidateCvData(user: AccessUser, candidateId: number): Promise<CandidateCvData | null> {
  const resource = getResource("candidates");
  if (!resource) return null;
  assertCanRead(user, resource);

  const params: unknown[] = [candidateId];
  const visibility = visibilitySql(resource, user, params);
  const res = await pool.query<Record<string, unknown>>(
    `SELECT
       c.id,
       COALESCE(c.code, '') AS code,
       COALESCE(c.name, '') AS name,
       COALESCE(NULLIF(btrim(c.half_photo_file_path), ''), NULLIF(btrim(c.full_photo_file_path), ''), '') AS photo_path,
       COALESCE(ag.name, '') AS agency_name,
       COALESCE(NULLIF(btrim(pos.title), ''), NULLIF(btrim(c.position), ''), '') AS position_title,
       COALESCE(g.name, '') AS class_group_name,
       COALESCE(NULLIF(btrim(c.nationality), ''), NULLIF(btrim(ct.name), ''), '') AS nationality,
       COALESCE(c.mobile, '') AS mobile,
       COALESCE(c.email, '') AS email,
       COALESCE(c.present_address_house, '') AS present_address,
       COALESCE(c.permanent_address_house, '') AS permanent_address,
       COALESCE(to_char(c.dob, 'YYYY-MM-DD'), '') AS dob,
       COALESCE(c.gender, '') AS gender,
       COALESCE(c.father_name, '') AS father_name,
       COALESCE(c.mother_name, '') AS mother_name,
       COALESCE(c.marital_status, '') AS marital_status,
       COALESCE(c.blood_group, '') AS blood_group,
       COALESCE(c.height, '') AS height,
       COALESCE(c.weight, '') AS weight,
       c.abroad_ex,
       c.local_ex,
       COALESCE(c.skills, '') AS skills,
       COALESCE(c.other_skills, '') AS other_skills,
       COALESCE(c.expertise, '') AS expertise,
       COALESCE(c.basic_info_special, '') AS basic_info_special,
       COALESCE(NULLIF(btrim(c.basic_info_career), ''), NULLIF(btrim(c.remarks), ''), '') AS about_me,
       COALESCE(c.passport_no, '') AS passport_no,
       COALESCE(to_char(c.passport_issue_date, 'YYYY-MM-DD'), '') AS passport_issue_date,
       COALESCE(to_char(c.passport_expire_date, 'YYYY-MM-DD'), '') AS passport_expire_date,
       COALESCE(c.nid, '') AS nid,
       COALESCE(c.bid, '') AS bid,
       (NULLIF(btrim(c.stamp_file_path), '') IS NOT NULL) AS has_stamp,
       c.companier_id,
       COALESCE(comp.name, '') AS company_name,
       COALESCE(comp.owner_name, '') AS company_owner_name,
       COALESCE(comp.contact_type, '') AS company_contact_type,
       COALESCE(NULLIF(btrim(comp.mobile), ''), NULLIF(btrim(comp.owner_mobile), ''), '') AS company_phone,
       COALESCE(comp.address, '') AS company_address,
       COALESCE(comp.id_no, '') AS company_id_no,
       COALESCE(to_char(comp.employer_liability_expire_date, 'YYYY-MM-DD'), '') AS employer_liability_expire_date,
       COALESCE(NULLIF(btrim(latest_lic.license_no), ''), NULLIF(btrim(comp.license_no), ''), '') AS license_no,
       COALESCE(NULLIF(btrim(latest_lic.ame), ''), NULLIF(btrim(comp.vat_no), ''), '') AS ame,
       COALESCE(c.company_status, '') AS company_status,
       (SELECT id FROM users u WHERE u.candidate_id = c.id ORDER BY u.id ASC LIMIT 1) AS linked_user_id
     FROM candidates c
     LEFT JOIN agenciers ag ON ag.id = c.agencier_id
     LEFT JOIN class_groups g ON g.id = c.class_group_id
     LEFT JOIN countries ct ON ct.id = c.country_id
     LEFT JOIN positions pos ON pos.id = c.position_id
     LEFT JOIN companiers comp ON comp.id = c.companier_id
     LEFT JOIN LATERAL (
       SELECT l.license_no, l.ame
       FROM licenses l
       WHERE l.companier_id = c.companier_id
       ORDER BY l.id DESC
       LIMIT 1
     ) latest_lic ON true
     WHERE c.id = $1
       AND c.id IN (SELECT id FROM candidates WHERE ${visibility})
     LIMIT 1`,
    params,
  );

  const row = res.rows[0];
  if (!row) return null;

  const linkedUserId = row.linked_user_id != null ? Number(row.linked_user_id) : null;

  const [policeRes, medicalRes, recipeRes, visaRes, lcRes, bmetRes, flightRes, arcRes, payRes, docsRes, eduRes, expRes, langRes, skillListRes] =
    await Promise.all([
      pool.query<Record<string, unknown>>(
        `SELECT COALESCE(th.name, '') AS thana_name,
                COALESCE(ct.name, '') AS country_name,
                COALESCE(to_char(p.issue_date, 'YYYY-MM-DD'), '') AS issue_date,
                COALESCE(to_char(p.expire_date, 'YYYY-MM-DD'), '') AS expire_date,
                COALESCE(p.status, '') AS status
         FROM police_clearances p
         LEFT JOIN thanas th ON th.id = p.thana_id
         LEFT JOIN countries ct ON ct.id = p.country_id
         WHERE p.candidate_id = $1
         ORDER BY p.id DESC
         LIMIT 1`,
        [candidateId],
      ),
      pool.query<Record<string, unknown>>(
        `SELECT COALESCE(ct.name, '') AS country_name,
                COALESCE(to_char(m.issue_date, 'YYYY-MM-DD'), '') AS issue_date,
                COALESCE(to_char(m.expire_date, 'YYYY-MM-DD'), '') AS expire_date,
                COALESCE(m.status, '') AS status
         FROM medicals m
         LEFT JOIN countries ct ON ct.id = m.country_id
         WHERE m.candidate_id = $1
         ORDER BY m.id DESC
         LIMIT 1`,
        [candidateId],
      ),
      pool.query<Record<string, unknown>>(
        `SELECT COALESCE(cd.issue_type, '') AS issue_type,
                COALESCE(cd.document_no, '') AS document_no,
                COALESCE(to_char(cd.issue_date, 'YYYY-MM-DD'), '') AS issue_date,
                COALESCE(to_char(cd.expire_date, 'YYYY-MM-DD'), '') AS expire_date,
                COALESCE(cd.status, '') AS status,
                COALESCE(cd.reason, '') AS reason
         FROM candidate_documents cd
         JOIN document_types dt ON dt.id = cd.document_type_id
         WHERE cd.candidate_id = $1
           AND LOWER(btrim(COALESCE(dt.name, ''))) IN ('immigration receipt', 'immigration recipe')
         ORDER BY cd.id DESC
         LIMIT 1`,
        [candidateId],
      ),
      pool.query<Record<string, unknown>>(
        `SELECT COALESCE(visa_mp_no, '') AS visa_mp_no,
                COALESCE(to_char(issue_date, 'YYYY-MM-DD'), '') AS issue_date,
                COALESCE(to_char(expire_date, 'YYYY-MM-DD'), '') AS expire_date,
                COALESCE(status, '') AS status
         FROM visa_immigrations
         WHERE candidate_id = $1
         ORDER BY id DESC
         LIMIT 1`,
        [candidateId],
      ),
      pool.query<Record<string, unknown>>(
        `SELECT COALESCE(to_char(issue_date, 'YYYY-MM-DD'), '') AS issue_date,
                COALESCE(to_char(expire_date, 'YYYY-MM-DD'), '') AS expire_date,
                COALESCE(status, '') AS status
         FROM labour_contracts
         WHERE candidate_id = $1
         ORDER BY id DESC
         LIMIT 1`,
        [candidateId],
      ),
      pool.query<Record<string, unknown>>(
        `SELECT COALESCE(to_char(training_start_date, 'YYYY-MM-DD'), '') AS start_date,
                COALESCE(to_char(training_end_date, 'YYYY-MM-DD'), '') AS end_date,
                COALESCE(to_char(certificate_issue_date, 'YYYY-MM-DD'), '') AS cert_date,
                COALESCE(status, '') AS status
         FROM manpower_trainings
         WHERE candidate_id = $1
         ORDER BY id DESC
         LIMIT 1`,
        [candidateId],
      ),
      pool.query<Record<string, unknown>>(
        `SELECT COALESCE(airlinece_name, '') AS airline,
                COALESCE(to_char(flight_date, 'YYYY-MM-DD'), '') AS flight_date,
                COALESCE(NULLIF(btrim(flight_time), ''), NULLIF(btrim(departure_time), ''), '') AS flight_time
         FROM flight_schedules
         WHERE candidate_id = $1
         ORDER BY id DESC
         LIMIT 1`,
        [candidateId],
      ),
      pool.query<Record<string, unknown>>(
        `SELECT COALESCE(arc_number, '') AS arc_number,
                COALESCE(to_char(issue_date, 'YYYY-MM-DD'), '') AS issue_date,
                COALESCE(to_char(expire_date, 'YYYY-MM-DD'), '') AS expire_date,
                COALESCE(is_lifetime, '') AS is_lifetime,
                COALESCE(status, '') AS status
         FROM arcs
         WHERE candidate_id = $1
         ORDER BY id DESC
         LIMIT 1`,
        [candidateId],
      ),
      pool.query<{ approved_count: number; pending_count: number }>(
        `SELECT
           COUNT(*) FILTER (WHERE btrim(COALESCE(status, '')) = 'A')::int AS approved_count,
           COUNT(*) FILTER (WHERE btrim(COALESCE(status, '')) <> 'A')::int AS pending_count
         FROM payments
         WHERE candidate_id = $1`,
        [candidateId],
      ),
      pool.query<Record<string, unknown>>(
        `SELECT COALESCE(dt.name, 'Document') AS title,
                COALESCE(cd.document_no, '') AS document_no,
                COALESCE(to_char(cd.issue_date, 'YYYY-MM-DD'), '') AS issue_date,
                COALESCE(to_char(cd.expire_date, 'YYYY-MM-DD'), '') AS expire_date,
                COALESCE(cd.reason, '') AS remarks
         FROM candidate_documents cd
         LEFT JOIN document_types dt ON dt.id = cd.document_type_id
         WHERE cd.candidate_id = $1
         ORDER BY cd.id DESC
         LIMIT 25`,
        [candidateId],
      ),
      linkedUserId
        ? pool.query<Record<string, unknown>>(
            `SELECT COALESCE(exam_name, '') AS exam_name, COALESCE(institute_name, '') AS institute_name
             FROM educations WHERE user_id = $1 ORDER BY id DESC LIMIT 4`,
            [linkedUserId],
          )
        : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
      linkedUserId
        ? pool.query<Record<string, unknown>>(
            `SELECT COALESCE(designation, '') AS designation, COALESCE(company_name, '') AS company_name
             FROM experiences WHERE user_id = $1 ORDER BY id DESC LIMIT 4`,
            [linkedUserId],
          )
        : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
      linkedUserId
        ? pool.query<Record<string, unknown>>(
            `SELECT COALESCE(language_name, '') AS language_name FROM language_list WHERE user_id = $1 ORDER BY id ASC LIMIT 6`,
            [linkedUserId],
          )
        : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
      linkedUserId
        ? pool.query<Record<string, unknown>>(
            `SELECT COALESCE(skill_name, '') AS skill_name FROM skill_list WHERE user_id = $1 ORDER BY id ASC LIMIT 10`,
            [linkedUserId],
          )
        : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
    ]);

  const str = (key: string) => String(row[key] ?? "").trim();
  const fullName = str("name") || `Candidate #${candidateId}`;
  const hasCompany = row.companier_id != null;

  const policeRow = policeRes.rows[0];
  const medicalRow = medicalRes.rows[0];
  const recipeRow = recipeRes.rows[0];
  const visaRow = visaRes.rows[0];
  const lcRow = lcRes.rows[0];
  const bmetRow = bmetRes.rows[0];
  const flightRow = flightRes.rows[0];
  const arcRow = arcRes.rows[0];
  const payRow = payRes.rows[0];

  const skillParts = [
    str("skills"),
    str("other_skills"),
    str("expertise"),
    str("basic_info_special"),
    ...skillListRes.rows.map((r) => String(r.skill_name ?? "").trim()),
  ].filter(Boolean);

  const eduParts = eduRes.rows
    .map((r) => [String(r.exam_name ?? "").trim(), String(r.institute_name ?? "").trim()].filter(Boolean).join(" — "))
    .filter(Boolean);

  const expParts = expRes.rows
    .map((r) => [String(r.designation ?? "").trim(), String(r.company_name ?? "").trim()].filter(Boolean).join(" at "))
    .filter(Boolean);

  const langParts = langRes.rows.map((r) => String(r.language_name ?? "").trim()).filter(Boolean);

  const approvedPay = Number(payRow?.approved_count ?? 0);
  const pendingPay = Number(payRow?.pending_count ?? 0);
  const paymentSummary =
    approvedPay > 0 ? `Done (${approvedPay} approved)` : pendingPay > 0 ? `Pending (${pendingPay} submitted)` : "-";

  const hasDeployment = Boolean(lcRow || visaRow || bmetRow || flightRow || arcRow || approvedPay > 0 || pendingPay > 0);
  const lcIssue = String(lcRow?.issue_date ?? "");
  const lcExpire = String(lcRow?.expire_date ?? "");
  const bmetDates = bmetRow
    ? [String(bmetRow.start_date ?? ""), String(bmetRow.end_date ?? "")].filter(Boolean).join(" to ") ||
      String(bmetRow.cert_date ?? "")
    : "";
  const flightDateTime = flightRow
    ? [String(flightRow.flight_date ?? ""), String(flightRow.flight_time ?? "")].filter(Boolean).join(" ")
    : "";

  return {
    id: candidateId,
    code: str("code") || String(candidateId),
    name: fullName,
    initials: computeInitials(fullName),
    photoPath: str("photo_path"),
    agency: formatReportCell(str("agency_name")),
    position: formatReportCell(str("position_title")),
    classGroup: formatReportCell(str("class_group_name")),
    nationality: formatReportCell(str("nationality")),
    mobile: formatReportCell(str("mobile")),
    email: formatReportCell(str("email")),
    presentAddress: formatReportCell(str("present_address")),
    permanentAddress: formatReportCell(str("permanent_address")),
    dob: formatReportCell(str("dob")),
    gender: formatReportCell(str("gender")),
    fatherName: formatReportCell(str("father_name")),
    motherName: formatReportCell(str("mother_name")),
    maritalStatus: formatReportCell(str("marital_status")),
    bloodGroup: formatReportCell(str("blood_group")),
    height: formatReportCell(str("height")),
    weight: formatReportCell(str("weight")),
    abroadExperience: row.abroad_ex != null ? `${row.abroad_ex} yrs` : "-",
    localExperience: row.local_ex != null ? `${row.local_ex} yrs` : "-",
    skills: skillParts.length > 0 ? Array.from(new Set(skillParts)).join(", ") : "-",
    languages: langParts.length > 0 ? langParts.join(", ") : "-",
    educationSummary: eduParts.length > 0 ? eduParts.join(" | ") : "-",
    experienceSummary: expParts.length > 0 ? expParts.join(" | ") : "-",
    aboutMe: str("about_me"),
    passportNo: formatReportCell(str("passport_no")),
    passportIssueDate: formatReportCell(str("passport_issue_date")),
    passportExpireDate: formatReportCell(str("passport_expire_date")),
    nid: formatReportCell(str("nid")),
    bid: formatReportCell(str("bid")),
    stampOnFile: row.has_stamp === true ? "Yes" : "No",
    policeClearance: policeRow
      ? {
          authority: formatReportCell(String(policeRow.thana_name ?? "")),
          country: formatReportCell(String(policeRow.country_name ?? "")),
          issueDate: formatReportCell(String(policeRow.issue_date ?? "")),
          expireDate: formatReportCell(String(policeRow.expire_date ?? "")),
          status: fmtStatus(policeRow.status),
        }
      : null,
    medical: medicalRow
      ? {
          country: formatReportCell(String(medicalRow.country_name ?? "")),
          issueDate: formatReportCell(String(medicalRow.issue_date ?? "")),
          expireDate: formatReportCell(String(medicalRow.expire_date ?? "")),
          status: fmtStatus(medicalRow.status),
        }
      : null,
    immigrationRecipe: recipeRow
      ? {
          issueType: formatReportCell(String(recipeRow.issue_type ?? "")),
          documentNo: formatReportCell(String(recipeRow.document_no ?? "")),
          issueDate: formatReportCell(String(recipeRow.issue_date ?? "")),
          expireDate: formatReportCell(String(recipeRow.expire_date ?? "")),
          status: fmtStatus(recipeRow.status),
          remarks: formatReportCell(String(recipeRow.reason ?? "")),
        }
      : null,
    visa: visaRow
      ? {
          mpNo: formatReportCell(String(visaRow.visa_mp_no ?? "")),
          issueDate: formatReportCell(String(visaRow.issue_date ?? "")),
          expireDate: formatReportCell(String(visaRow.expire_date ?? "")),
          status: fmtStatus(visaRow.status),
        }
      : null,
    employer: hasCompany
      ? {
          companyName: formatReportCell(str("company_name")),
          companyType: normalizeCompanyEntityType(str("company_owner_name")),
          contactType: formatReportCell(str("company_contact_type")),
          companyPhone: formatReportCell(str("company_phone")),
          companyAddress: formatReportCell(str("company_address")),
          idNo: formatReportCell(str("company_id_no")),
          employerLiabilityExpireDate: formatReportCell(str("employer_liability_expire_date")),
          licenseNo: formatReportCell(str("license_no")),
          ame: formatReportCell(str("ame")),
        }
      : null,
    deployment: hasDeployment
      ? {
          typeOfContact: formatReportCell(str("company_contact_type") || str("company_status")),
          contactPeriod: formatContractPeriod(lcIssue, lcExpire),
          contractIssueDate: formatReportCell(lcIssue),
          contractExpireDate: formatReportCell(lcExpire),
          mpNo: formatReportCell(String(visaRow?.visa_mp_no ?? "")),
          bmetTrainingDates: formatReportCell(bmetDates),
          bmetStatus: bmetRow ? fmtStatus(bmetRow.status) : "-",
          flightAirline: formatReportCell(String(flightRow?.airline ?? "")),
          flightDateTime: formatReportCell(flightDateTime),
          arcNo: formatReportCell(String(arcRow?.arc_number ?? "")),
          arcIssueDate: formatReportCell(String(arcRow?.issue_date ?? "")),
          arcExpireDate: arcRow?.is_lifetime === "Y" ? "Lifetime" : formatReportCell(String(arcRow?.expire_date ?? "")),
          arcStatus: arcRow ? fmtStatus(arcRow.status) : "-",
          paymentSummary,
        }
      : null,
    documents: docsRes.rows.map((d) => ({
      title: formatReportCell(String(d.title ?? "")),
      documentNo: formatReportCell(String(d.document_no ?? "")),
      issueDate: formatReportCell(String(d.issue_date ?? "")),
      expireDate: formatReportCell(String(d.expire_date ?? "")),
      remarks: formatReportCell(String(d.remarks ?? "")),
    })),
  };
}
