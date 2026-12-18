import { hasFullAccess, type AccessUser } from "@/lib/auth/permissions";

export type AgencyCandidateFieldKey =
  | "agencyName"
  | "registrationSerialNo"
  | "candidateName"
  | "nationality"
  | "passportNo"
  | "dob"
  | "gender"
  | "position"
  | "mpNo"
  | "companyName"
  | "ame"
  | "companyPhoneNo"
  | "companyAddress"
  | "arcNo"
  | "typeOfContact"
  | "contactPeriod"
  | "issueDate"
  | "expiredDate";

export type AgencyCandidateFieldDef = {
  key: AgencyCandidateFieldKey;
  label: string;
  mono?: boolean;
  pdfWeight: number;
  pdfNoWrap?: boolean;
};

export const AGENCY_CANDIDATE_FIELDS: readonly AgencyCandidateFieldDef[] = [
  { key: "agencyName", label: "Agency Name", pdfWeight: 1.35 },
  { key: "registrationSerialNo", label: "Registration Serial No", mono: true, pdfWeight: 1.05, pdfNoWrap: true },
  { key: "candidateName", label: "Candidate Name", pdfWeight: 1.55 },
  { key: "nationality", label: "Nationality", pdfWeight: 1.08, pdfNoWrap: true },
  { key: "passportNo", label: "Passport No", mono: true, pdfWeight: 1.08, pdfNoWrap: true },
  { key: "dob", label: "DOB", mono: true, pdfWeight: 1.05, pdfNoWrap: true },
  { key: "gender", label: "Gender", pdfWeight: 0.65, pdfNoWrap: true },
  { key: "position", label: "Position", pdfWeight: 1.05 },
  { key: "mpNo", label: "MP No", mono: true, pdfWeight: 0.95, pdfNoWrap: true },
  { key: "companyName", label: "Company Name", pdfWeight: 1.6 },
  { key: "ame", label: "A.M.E", mono: true, pdfWeight: 0.9, pdfNoWrap: true },
  { key: "companyPhoneNo", label: "Company Phone No", mono: true, pdfWeight: 1.0, pdfNoWrap: true },
  { key: "companyAddress", label: "Company Address", pdfWeight: 1.7 },
  { key: "arcNo", label: "ARC No", mono: true, pdfWeight: 0.95, pdfNoWrap: true },
  { key: "typeOfContact", label: "Type of Contact", pdfWeight: 0.95 },
  { key: "contactPeriod", label: "Contact Period", mono: true, pdfWeight: 0.9, pdfNoWrap: true },
  { key: "issueDate", label: "Issue Date", mono: true, pdfWeight: 1.05, pdfNoWrap: true },
  { key: "expiredDate", label: "Expired Date", mono: true, pdfWeight: 1.05, pdfNoWrap: true },
];

export const ALL_AGENCY_CANDIDATE_FIELD_KEYS: AgencyCandidateFieldKey[] = AGENCY_CANDIDATE_FIELDS.map((f) => f.key);

const VALID_FIELD_SET = new Set<string>(ALL_AGENCY_CANDIDATE_FIELD_KEYS);

export function canAccessAgencyCandidateReport(user: AccessUser | null | undefined): boolean {
  if (!user) return false;
  if (user.status && user.status !== "A") return false;
  if (hasFullAccess(user)) return true;
  if ((user.roleName === "Agency" || user.roleName === "Agencier") && user.agencierId != null && user.agencierId > 0) {
    return true;
  }
  return false;
}

export function isScopedAgencyUser(user: AccessUser): boolean {
  return !hasFullAccess(user) && (user.roleName === "Agency" || user.roleName === "Agencier");
}

/**
 * Resolves the effective agency ID strictly on the server:
 * - Scoped Agency/Agencier users are locked to their own `user.agencierId`.
 * - Full-access users (owner/admin/sadmin) may select an agency ID.
 */
export function resolveEffectiveAgencyId(user: AccessUser, requestedAgencyId: string | number | null | undefined): number | null {
  if (!canAccessAgencyCandidateReport(user)) return null;
  if (!hasFullAccess(user)) {
    return user.agencierId != null && user.agencierId > 0 ? user.agencierId : null;
  }
  if (typeof requestedAgencyId === "number") {
    return Number.isInteger(requestedAgencyId) && requestedAgencyId > 0 ? requestedAgencyId : null;
  }
  const trimmed = (requestedAgencyId ?? "").trim();
  if (!/^[1-9]\d*$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export function parseSelectedReportFields(raw: string | string[] | undefined): AgencyCandidateFieldKey[] {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? raw.split(",")
      : [];
  const selected = new Set<AgencyCandidateFieldKey>();
  for (const item of list) {
    const clean = item.trim();
    if (VALID_FIELD_SET.has(clean)) {
      selected.add(clean as AgencyCandidateFieldKey);
    }
  }
  return ALL_AGENCY_CANDIDATE_FIELD_KEYS.filter((key) => selected.has(key));
}

export function formatReportCell(value: string | null | undefined): string {
  const clean = (value ?? "").trim();
  return clean || "-";
}

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseUtcDate(raw: string | null | undefined): number | null {
  const match = ISO_DATE_RE.exec((raw ?? "").trim());
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const ms = Date.UTC(y, m - 1, d);
  const dt = new Date(ms);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return ms;
}

/**
 * Formats a contract duration cleanly as "1 year", "2 years", "6 months", etc.
 * Returns "-" when dates are missing or invalid.
 */
export function formatContractPeriod(
  issueDate: string | null | undefined,
  expireDate: string | null | undefined,
): string {
  const startMs = parseUtcDate(issueDate);
  const endMs = parseUtcDate(expireDate);
  if (startMs == null || endMs == null || endMs < startMs) return "-";
  const days = Math.round((endMs - startMs) / 86_400_000);
  if (days <= 0) return "-";
  if (days >= 335) {
    const years = Math.max(1, Math.round(days / 365.25));
    return years === 1 ? "1 year" : `${years} years`;
  }
  if (days >= 28) {
    const months = Math.max(1, Math.round(days / 30.4375));
    return months === 1 ? "1 month" : `${months} months`;
  }
  return days === 1 ? "1 day" : `${days} days`;
}

export function buildAgencyCandidatePdfUrl(options: {
  agencyId?: string | number | null;
  fields: readonly AgencyCandidateFieldKey[];
  isScopedAgency: boolean;
}): string {
  const params = new URLSearchParams();
  params.set("kind", "agency-candidate-list");
  if (!options.isScopedAgency && options.agencyId != null && String(options.agencyId).trim()) {
    params.set("agencyId", String(options.agencyId).trim());
  }
  const ordered = ALL_AGENCY_CANDIDATE_FIELD_KEYS.filter((k) => options.fields.includes(k));
  params.set("fields", ordered.join(","));
  return `/api/exports/pdf?${params.toString()}`;
}
