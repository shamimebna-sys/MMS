export const COMPANY_STATUS_OPTIONS = ["Active", "Pending", "Release", "Replace", "Replaced"] as const;

export type CompanyStatus = (typeof COMPANY_STATUS_OPTIONS)[number];

export const COMPANY_STATUS_SELECT_OPTIONS: Array<{ value: CompanyStatus; label: CompanyStatus }> =
  COMPANY_STATUS_OPTIONS.map((value) => ({ value, label: value }));

export const REPLACEMENT_CANDIDATE_REQUIRED_MESSAGE =
  "Please select a replacement candidate when Company Status is Replace.";

export const SELF_REPLACEMENT_ERROR_MESSAGE = "A candidate cannot be replaced by themselves.";

export function normalizeCompanyStatus(raw: string | null | undefined): CompanyStatus | "" {
  const cleaned = (raw ?? "").trim().toLowerCase();
  if (!cleaned) return "";
  const match = COMPANY_STATUS_OPTIONS.find((option) => option.toLowerCase() === cleaned);
  return match ?? "";
}

export function isReplaceCompanyStatus(raw: string | null | undefined): boolean {
  return normalizeCompanyStatus(raw) === "Replace";
}

function parsePositiveInt(raw: string | number | null | undefined): number | null {
  if (raw == null || raw === "") return null;
  const text = String(raw).trim();
  if (!/^[1-9]\d*$/.test(text)) return null;
  const num = Number(text);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

export function validateCandidateCompanyReplacement(input: {
  candidateId?: number | null;
  companyStatus?: string | null;
  replacedByCandidateId?: string | number | null;
}):
  | { ok: true; companyStatus: CompanyStatus | null; replacedByCandidateId: number | null }
  | { ok: false; error: string } {
  const status = normalizeCompanyStatus(input.companyStatus);
  if (status === "Replace") {
    const replacementId = parsePositiveInt(input.replacedByCandidateId);
    if (replacementId == null) {
      return { ok: false, error: REPLACEMENT_CANDIDATE_REQUIRED_MESSAGE };
    }
    if (input.candidateId != null && replacementId === input.candidateId) {
      return { ok: false, error: SELF_REPLACEMENT_ERROR_MESSAGE };
    }
    return { ok: true, companyStatus: "Replace", replacedByCandidateId: replacementId };
  }
  return {
    ok: true,
    companyStatus: status || null,
    replacedByCandidateId: null,
  };
}

export function normalizeOptionalId(raw: unknown): number | null {
  if (raw == null || raw === "") return null;
  const num = typeof raw === "number" ? raw : Number(String(raw).trim());
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

export function detectClassGroupChange(beforeGroupId: unknown, afterGroupId: unknown): boolean {
  return normalizeOptionalId(beforeGroupId) !== normalizeOptionalId(afterGroupId);
}

export function detectReplacementEvent(
  before: { companyStatus?: string | null; replacedByCandidateId?: unknown } | null,
  after: { companyStatus?: string | null; replacedByCandidateId?: unknown },
): boolean {
  const afterStatus = normalizeCompanyStatus(after.companyStatus);
  const afterReplacementId = normalizeOptionalId(after.replacedByCandidateId);
  if (afterStatus !== "Replace" || afterReplacementId == null) return false;
  if (!before) return true;
  const beforeStatus = normalizeCompanyStatus(before.companyStatus);
  const beforeReplacementId = normalizeOptionalId(before.replacedByCandidateId);
  return beforeStatus !== "Replace" || beforeReplacementId !== afterReplacementId;
}
