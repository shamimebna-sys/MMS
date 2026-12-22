import { describe, expect, it } from "vitest";
import type { AccessUser } from "@/lib/auth/permissions";
import {
  canAccessCompanyLicenseOccupancyReport,
  normalizeLicenseStatusFilter,
  resolveOccupancyCompanyId,
  shouldDisplayOccupancyPosition,
} from "@/lib/company-license-occupancy";

function makeUser(overrides: Partial<AccessUser>): AccessUser {
  return {
    id: 1,
    name: "Test",
    roleName: "owner",
    permissions: [],
    agentId: null,
    subAgentId: null,
    candidateId: null,
    agencierId: null,
    companierId: null,
    status: "A",
    ...overrides,
  };
}

describe("company license occupancy report scoping", () => {
  it("grants access to full-access roles, linked Company users, and licensed-report roles", () => {
    expect(canAccessCompanyLicenseOccupancyReport(makeUser({ roleName: "owner" }))).toBe(true);
    expect(canAccessCompanyLicenseOccupancyReport(makeUser({ roleName: "admin" }))).toBe(true);
    expect(canAccessCompanyLicenseOccupancyReport(makeUser({ roleName: "sadmin" }))).toBe(true);
    expect(canAccessCompanyLicenseOccupancyReport(makeUser({ roleName: "Company", companierId: 7 }))).toBe(true);
    expect(canAccessCompanyLicenseOccupancyReport(makeUser({ roleName: "Company", companierId: null }))).toBe(false);
    expect(canAccessCompanyLicenseOccupancyReport(makeUser({ roleName: "Agent", agentId: 3 }))).toBe(false);
    expect(canAccessCompanyLicenseOccupancyReport(makeUser({ roleName: "Candidate", candidateId: 5 }))).toBe(false);
    expect(canAccessCompanyLicenseOccupancyReport(makeUser({ roleName: "owner", status: "I" }))).toBe(false);
    expect(canAccessCompanyLicenseOccupancyReport(null)).toBe(false);
  });

  it("locks Company accounts to their own companierId and allows full-access filtering", () => {
    const companyUser = makeUser({ roleName: "Company", companierId: 22 });
    const ownerUser = makeUser({ roleName: "owner" });

    expect(resolveOccupancyCompanyId(companyUser, "999")).toBe(22);
    expect(resolveOccupancyCompanyId(companyUser, undefined)).toBe(22);
    expect(resolveOccupancyCompanyId(ownerUser, "45")).toBe(45);
    expect(resolveOccupancyCompanyId(ownerUser, "")).toBeNull();
    expect(resolveOccupancyCompanyId(ownerUser, "abc")).toBeNull();
  });

  it("normalizes license status filters", () => {
    expect(normalizeLicenseStatusFilter("A")).toBe("A");
    expect(normalizeLicenseStatusFilter("active")).toBe("A");
    expect(normalizeLicenseStatusFilter("I")).toBe("I");
    expect(normalizeLicenseStatusFilter("inactive")).toBe("I");
    expect(normalizeLicenseStatusFilter("other")).toBe("");
  });

  it("hides 0 / 0 positions while keeping positive quota or occupied positions", () => {
    expect(shouldDisplayOccupancyPosition(0, 0)).toBe(false);
    expect(shouldDisplayOccupancyPosition(-1, 0)).toBe(false);
    expect(shouldDisplayOccupancyPosition(2, 0)).toBe(true);
    expect(shouldDisplayOccupancyPosition(0, 1)).toBe(true);
    expect(shouldDisplayOccupancyPosition(3, 2)).toBe(true);
  });
});
