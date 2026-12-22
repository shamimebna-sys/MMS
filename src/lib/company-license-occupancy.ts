import { canBrowseTable, hasFullAccess, hasGrant, type AccessUser } from "@/lib/auth/permissions";

export function isScopedCompanyUser(user: AccessUser | null | undefined): boolean {
  if (!user) return false;
  return !hasFullAccess(user) && (user.roleName === "Company" || user.roleName === "Companier");
}

export function canAccessCompanyLicenseOccupancyReport(user: AccessUser | null | undefined): boolean {
  if (!user) return false;
  if (user.status && user.status.trim().toUpperCase() !== "A") return false;
  if (hasFullAccess(user)) return true;
  if (isScopedCompanyUser(user)) {
    return user.companierId != null && user.companierId > 0;
  }
  return canBrowseTable(user, "licenses") && (canBrowseTable(user, "companiers") || hasGrant(user, "browse_reports"));
}

export function resolveOccupancyCompanyId(
  user: AccessUser | null | undefined,
  requestedCompanyId: string | undefined,
): number | null {
  if (!canAccessCompanyLicenseOccupancyReport(user) || !user) return null;
  if (isScopedCompanyUser(user)) {
    return user.companierId != null && user.companierId > 0 ? user.companierId : null;
  }
  const trimmed = (requestedCompanyId ?? "").trim();
  if (!/^[1-9]\d*$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export function normalizeLicenseStatusFilter(raw: string | undefined): "" | "A" | "I" {
  const clean = (raw ?? "").trim().toUpperCase();
  if (clean === "A" || clean === "ACTIVE") return "A";
  if (clean === "I" || clean === "INACTIVE") return "I";
  return "";
}

/** Hide empty 0 / 0 position rows; keep rows with quota > 0 or any assigned candidates. */
export function shouldDisplayOccupancyPosition(quantity: number, assignedCount: number): boolean {
  return quantity > 0 || assignedCount > 0;
}
