import { describe, expect, it } from "vitest";
import {
  evaluateLicensePositionQuota,
  licensePositionExportLines,
  normalizeCompanyEntityType,
  parseLicensePositionsPayload,
  presentLicensePosition,
  type StoredLicensePosition,
} from "@/lib/license-positions";

const cook: StoredLicensePosition = {
  id: 87,
  positionId: "17",
  title: "Cook",
  quantity: "4",
  createdAt: "",
  updatedAt: "",
};

const blankQuantity: StoredLicensePosition = {
  id: 86,
  positionId: "10",
  title: "Waiter",
  quantity: "",
  createdAt: "",
  updatedAt: "",
};

const missingPosition: StoredLicensePosition = {
  id: 90,
  positionId: "999001",
  title: "",
  quantity: "0",
  createdAt: "",
  updatedAt: "",
};

describe("stored license positions", () => {
  it("shows the stored position title and quantity", () => {
    const view = presentLicensePosition(cook);
    expect(view.title).toBe("Cook");
    expect(view.positionId).toBe("17");
    expect(view.quantity).toBe("4");
    expect(view.exportText).toContain("title Cook");
    expect(view.exportText).toContain("quantity 4");
  });

  it("keeps a blank quantity blank", () => {
    const view = presentLicensePosition(blankQuantity);
    expect(view.quantity).toBe("");
    expect(view.exportText).toContain("quantity blank");
    expect(view.exportText).not.toContain("quantity 0");
  });

  it("keeps a stored zero quantity", () => {
    const view = presentLicensePosition(missingPosition);
    expect(view.quantity).toBe("0");
    expect(view.exportText).toContain("quantity 0");
  });

  it("keeps the row when the position record is missing", () => {
    const view = presentLicensePosition(missingPosition);
    expect(view.id).toBe(90);
    expect(view.positionId).toBe("999001");
    expect(view.title).toBe("");
    expect(view.exportText).toContain("position 999001");
    expect(view.exportText).toContain("title blank");
  });

  it("leaves null timestamps blank and does not merge rows", () => {
    const view = presentLicensePosition(cook);
    expect(view.createdAt).toBe("");
    expect(view.updatedAt).toBe("");
    expect(licensePositionExportLines([cook, blankQuantity])).toEqual([
      "Positions",
      "id 87 | position 17 | title Cook | quantity 4 | created blank | updated blank",
      "id 86 | position 10 | title Waiter | quantity blank | created blank | updated blank",
    ]);
    expect(licensePositionExportLines([])).toEqual(["Positions: none stored"]);
  });

  it("parses valid license positions and rejects duplicates or non-positive quantities", () => {
    expect(
      parseLicensePositionsPayload(
        JSON.stringify([
          { positionId: "2", quantity: "5" },
          { positionId: "17", quantity: "3" },
        ]),
      ),
    ).toEqual([
      { positionId: 2, quantity: 5 },
      { positionId: 17, quantity: 3 },
    ]);

    expect(parseLicensePositionsPayload("[]")).toEqual([]);
    expect(() =>
      parseLicensePositionsPayload(
        JSON.stringify([
          { positionId: "2", quantity: "1" },
          { positionId: "2", quantity: "4" },
        ]),
      ),
    ).toThrow(/Duplicate position/i);
    expect(() =>
      parseLicensePositionsPayload(JSON.stringify([{ positionId: "2", quantity: "0" }])),
    ).toThrow(/greater than 0/i);
    expect(() =>
      parseLicensePositionsPayload(JSON.stringify([{ positionId: "", quantity: "2" }])),
    ).toThrow(/valid position/i);
  });

  it("enforces license position quota caps and normalizes company entity type", () => {
    expect(normalizeCompanyEntityType("Individual")).toBe("Individual");
    expect(normalizeCompanyEntityType("individual")).toBe("Individual");
    expect(normalizeCompanyEntityType("Company")).toBe("Company");
    expect(normalizeCompanyEntityType(null)).toBe("Company");

    // Cashier qty 2: assigning 1st (assigned=0) and 2nd (assigned=1) succeeds; 3rd (assigned=2) is blocked
    expect(
      evaluateLicensePositionQuota({
        positionTitle: "Cashier",
        totalQuota: 2,
        assignedCount: 0,
        companyHasLicensedPositions: true,
      }),
    ).toBeNull();
    expect(
      evaluateLicensePositionQuota({
        positionTitle: "Cashier",
        totalQuota: 2,
        assignedCount: 1,
        companyHasLicensedPositions: true,
      }),
    ).toBeNull();
    expect(
      evaluateLicensePositionQuota({
        positionTitle: "Cashier",
        totalQuota: 2,
        assignedCount: 2,
        companyHasLicensedPositions: true,
      }),
    ).toMatch(/Position quota reached for "Cashier": 2 of 2/);

    // Position not on any active license when company has licensed positions configured
    expect(
      evaluateLicensePositionQuota({
        positionTitle: "Driver",
        totalQuota: 0,
        assignedCount: 0,
        companyHasLicensedPositions: true,
      }),
    ).toMatch(/not included in any active license/i);

    // Legacy company without any license positions configured remains unblocked
    expect(
      evaluateLicensePositionQuota({
        positionTitle: "Driver",
        totalQuota: 0,
        assignedCount: 0,
        companyHasLicensedPositions: false,
      }),
    ).toBeNull();
  });
});
