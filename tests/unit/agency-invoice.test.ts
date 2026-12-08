import { describe, expect, it } from "vitest";
import {
  AGENCY_INVOICE_SERVICE_OPTIONS,
  AGENCY_INVOICE_STANDARD_LINES,
  AGENCY_INVOICE_STATUS_OPTIONS,
  calculateAgencyInvoiceLine,
  calculateAgencyInvoiceTotals,
  isAgencyUser,
} from "@/lib/agency-invoice";

describe("agency invoice standard lines and role scoping", () => {
  it("defines the exact 16 standard line items with 0% VAT on rows 1-14 and 19% VAT on rows 15-16", () => {
    expect(AGENCY_INVOICE_STANDARD_LINES).toHaveLength(16);
    expect(AGENCY_INVOICE_STANDARD_LINES.map((row) => row.description)).toEqual([
      "Contract Stamps",
      "Ministry Stamps",
      "Migration Fee",
      "Consulate/Embassy",
      "DHL Fee/Courier Services Fee",
      "Medical Exams",
      "Doctor Stamps",
      "Hospital Health Certificate",
      "Transfer (Airport)",
      "New License Application Fee",
      "Medical Insurance & Employer's Liability Insurance",
      "ARC Immigration Registration",
      "Ergani & Social Security Registration",
      "Air Ticket",
      "Other Services Fee (VAT 19%)",
      "Office Administration Fee/Our Services Fee (VAT 19%)",
    ]);
    for (let i = 0; i < 14; i += 1) {
      expect(AGENCY_INVOICE_STANDARD_LINES[i]?.vatRate).toBe(0);
    }
    expect(AGENCY_INVOICE_STANDARD_LINES[14]?.vatRate).toBe(19);
    expect(AGENCY_INVOICE_STANDARD_LINES[15]?.vatRate).toBe(19);
    expect(AGENCY_INVOICE_SERVICE_OPTIONS[0]).toBe("New");
    expect(AGENCY_INVOICE_STATUS_OPTIONS[0]).toEqual({ value: "A", label: "Active" });
  });

  it("scopes the dedicated form strictly to Agency / Agencier users and leaves Admin / Super Admin untouched", () => {
    expect(isAgencyUser({ roleName: "Agency", agencierId: 1 })).toBe(true);
    expect(isAgencyUser({ roleName: "Agencier", agencierId: 3 })).toBe(true);
    expect(isAgencyUser({ roleName: "Agency", agencierId: null })).toBe(false);
    expect(isAgencyUser({ roleName: "admin", agencierId: null })).toBe(false);
    expect(isAgencyUser({ roleName: "sadmin", agencierId: null })).toBe(false);
    expect(isAgencyUser({ roleName: "Agent", agencierId: null })).toBe(false);
  });

  it("calculates line subtotals, 0% and 19% VAT amounts, and grand totals accurately", () => {
    expect(calculateAgencyInvoiceLine({ quantity: "2", unitPrice: "150.50", vatRate: 0 })).toEqual({
      quantity: 2,
      unitPrice: 150.5,
      vatRate: 0,
      subTotal: 301,
      vatAmount: 0,
      lineTotal: 301,
    });

    expect(calculateAgencyInvoiceLine({ quantity: "1", unitPrice: "200", vatRate: 19 })).toEqual({
      quantity: 1,
      unitPrice: 200,
      vatRate: 19,
      subTotal: 200,
      vatAmount: 38,
      lineTotal: 238,
    });

    expect(
      calculateAgencyInvoiceTotals([
        { quantity: "2", unitPrice: "150.50", vatRate: 0 },
        { quantity: "1", unitPrice: "200", vatRate: 19 },
        { quantity: "1", unitPrice: "100", vatRate: 19 },
        { quantity: "", unitPrice: "", vatRate: 0 },
      ]),
    ).toEqual({
      subTotal: 601,
      vatAmount: 57,
      grandTotal: 658,
    });
  });
});
