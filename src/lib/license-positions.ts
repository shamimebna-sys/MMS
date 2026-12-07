/**
 * Legacy `license_positions` rows. There is no Voyager data type and no
 * browse/read/edit/add/delete permission key. Access is the parent license.
 * This module only presents rows the caller already loaded.
 * Position text is `positions.title`. Quantity stays the stored value, including blank.
 */

export type StoredLicensePosition = {
  id: number;
  positionId: string;
  title: string;
  quantity: string;
  createdAt: string;
  updatedAt: string;
};

export type LicensePositionView = {
  id: number;
  positionId: string;
  title: string;
  quantity: string;
  createdAt: string;
  updatedAt: string;
  exportText: string;
};

function blank(value: string): string {
  return value.trim() || "blank";
}

export function presentLicensePosition(row: StoredLicensePosition): LicensePositionView {
  const positionId = row.positionId.trim();
  const title = row.title.trim();
  const quantity = row.quantity.trim();
  const createdAt = row.createdAt.trim();
  const updatedAt = row.updatedAt.trim();
  const exportText = [
    `id ${row.id}`,
    `position ${blank(positionId)}`,
    `title ${blank(title)}`,
    `quantity ${blank(quantity)}`,
    `created ${blank(createdAt)}`,
    `updated ${blank(updatedAt)}`,
  ].join(" | ");
  return { id: row.id, positionId, title, quantity, createdAt, updatedAt, exportText };
}

export function licensePositionExportLines(rows: StoredLicensePosition[]): string[] {
  if (!rows.length) return ["Positions: none stored"];
  return ["Positions", ...rows.map((row) => presentLicensePosition(row).exportText)];
}

export type LicensePositionAssignment = {
  positionId: number;
  quantity: number;
};

export function parseLicensePositionsPayload(raw: string | undefined): LicensePositionAssignment[] {
  const text = (raw ?? "").trim();
  if (!text) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("Invalid positions payload.");
  }
  if (!Array.isArray(parsed)) throw new Error("Invalid positions payload.");
  const seen = new Set<number>();
  const result: LicensePositionAssignment[] = [];
  for (const item of parsed) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const rawPos = String(record.positionId ?? "").trim();
    const rawQty = String(record.quantity ?? "").trim();
    if (!rawPos && !rawQty) continue;
    if (!/^\d+$/.test(rawPos)) throw new Error("Select a valid position for every position row.");
    const positionId = Number(rawPos);
    if (!Number.isSafeInteger(positionId) || positionId <= 0) {
      throw new Error("Select a valid position for every position row.");
    }
    if (!/^\d+$/.test(rawQty)) throw new Error("Quantity must be a positive whole number.");
    const quantity = Number(rawQty);
    if (!Number.isSafeInteger(quantity) || quantity <= 0) {
      throw new Error("Quantity must be greater than 0.");
    }
    if (seen.has(positionId)) {
      throw new Error("Duplicate position selected. Each position can only be added once per license.");
    }
    seen.add(positionId);
    result.push({ positionId, quantity });
  }
  return result;
}

export function normalizeCompanyEntityType(raw: string | null | undefined): "Company" | "Individual" {
  return (raw ?? "").trim().toLowerCase() === "individual" ? "Individual" : "Company";
}

export function evaluateLicensePositionQuota(input: {
  positionTitle: string;
  totalQuota: number;
  assignedCount: number;
  companyHasLicensedPositions: boolean;
}): string | null {
  const title = input.positionTitle.trim() || "this position";
  if (input.totalQuota > 0) {
    if (input.assignedCount >= input.totalQuota) {
      return `Position quota reached for "${title}": ${input.assignedCount} of ${input.totalQuota} slot(s) are already assigned under this company's active license(s).`;
    }
    return null;
  }
  if (input.companyHasLicensedPositions) {
    return `"${title}" is not included in any active license for this company (0 available slots).`;
  }
  return null;
}
