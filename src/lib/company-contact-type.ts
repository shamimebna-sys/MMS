export const COMPANY_CONTACT_TYPE = "General Contact" as const;

export const INDIVIDUAL_CONTACT_TYPES = ["Domestic", "Agriculture Labour"] as const;

export type CompanyEntityType = "Company" | "Individual";
export type CompanyContactType = typeof COMPANY_CONTACT_TYPE | (typeof INDIVIDUAL_CONTACT_TYPES)[number];

export const CONTACT_TYPE_REQUIRED_MESSAGE = "Please select Contact Type (Domestic or Agriculture Labour).";
export const DUPLICATE_COMPANY_EMAIL_MESSAGE = "This email address is already registered to another company.";

export function normalizeCompanyEmail(raw: string | null | undefined): string {
  return (raw ?? "").trim().toLowerCase();
}

export function normalizeCompanyContactType(
  entityType: CompanyEntityType,
  raw: string | null | undefined,
): CompanyContactType | "" {
  if (entityType === "Company") return COMPANY_CONTACT_TYPE;
  const trimmed = (raw ?? "").trim().toLowerCase();
  if (trimmed === "domestic") return "Domestic";
  if (trimmed === "agriculture labour" || trimmed === "agriculture labor") return "Agriculture Labour";
  return "";
}

export function validateCompanyContactType(
  entityType: CompanyEntityType,
  raw: string | null | undefined,
): { ok: true; contactType: CompanyContactType } | { ok: false; error: string } {
  if (entityType === "Company") {
    return { ok: true, contactType: COMPANY_CONTACT_TYPE };
  }
  const normalized = normalizeCompanyContactType("Individual", raw);
  if (normalized === "Domestic" || normalized === "Agriculture Labour") {
    return { ok: true, contactType: normalized };
  }
  return { ok: false, error: CONTACT_TYPE_REQUIRED_MESSAGE };
}
