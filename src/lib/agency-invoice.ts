import type { AccessUser } from "@/lib/auth/permissions";

export type AgencyInvoiceStandardItem = {
  description: string;
  vatRate: number;
};

export const AGENCY_INVOICE_STANDARD_LINES: readonly AgencyInvoiceStandardItem[] = [
  { description: "Contract Stamps", vatRate: 0 },
  { description: "Ministry Stamps", vatRate: 0 },
  { description: "Migration Fee", vatRate: 0 },
  { description: "Consulate/Embassy", vatRate: 0 },
  { description: "DHL Fee/Courier Services Fee", vatRate: 0 },
  { description: "Medical Exams", vatRate: 0 },
  { description: "Doctor Stamps", vatRate: 0 },
  { description: "Hospital Health Certificate", vatRate: 0 },
  { description: "Transfer (Airport)", vatRate: 0 },
  { description: "New License Application Fee", vatRate: 0 },
  { description: "Medical Insurance & Employer's Liability Insurance", vatRate: 0 },
  { description: "ARC Immigration Registration", vatRate: 0 },
  { description: "Ergani & Social Security Registration", vatRate: 0 },
  { description: "Air Ticket", vatRate: 0 },
  { description: "Other Services Fee (VAT 19%)", vatRate: 19 },
  { description: "Office Administration Fee/Our Services Fee (VAT 19%)", vatRate: 19 },
] as const;

export const AGENCY_INVOICE_SERVICE_OPTIONS = [
  "New",
  "Renewal",
  "Transfer",
  "Replacement",
  "Others",
] as const;

export const AGENCY_INVOICE_STATUS_OPTIONS = [
  { value: "A", label: "Active" },
  { value: "I", label: "Inactive" },
  { value: "P", label: "Pending" },
] as const;

export function isAgencyUser(user: Pick<AccessUser, "roleName" | "agencierId">): boolean {
  return (user.roleName === "Agency" || user.roleName === "Agencier") && user.agencierId != null;
}

function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function parseNonNegative(raw: string | number | null | undefined): number {
  if (raw == null || raw === "") return 0;
  const parsed = typeof raw === "number" ? raw : Number(String(raw).trim());
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return parsed;
}

export function calculateAgencyInvoiceLine(input: {
  quantity: string | number;
  unitPrice: string | number;
  vatRate: string | number;
}): {
  quantity: number;
  unitPrice: number;
  vatRate: number;
  subTotal: number;
  vatAmount: number;
  lineTotal: number;
} {
  const quantity = Math.floor(parseNonNegative(input.quantity));
  const unitPrice = round2(parseNonNegative(input.unitPrice));
  const vatRate = round2(parseNonNegative(input.vatRate));
  const subTotal = round2(quantity * unitPrice);
  const vatAmount = round2((subTotal * vatRate) / 100);
  const lineTotal = round2(subTotal + vatAmount);
  return { quantity, unitPrice, vatRate, subTotal, vatAmount, lineTotal };
}

export function calculateAgencyInvoiceTotals(
  rows: Array<{ quantity: string | number; unitPrice: string | number; vatRate: string | number }>,
): {
  subTotal: number;
  vatAmount: number;
  grandTotal: number;
} {
  let subTotal = 0;
  let vatAmount = 0;
  let grandTotal = 0;
  for (const row of rows) {
    const calc = calculateAgencyInvoiceLine(row);
    subTotal = round2(subTotal + calc.subTotal);
    vatAmount = round2(vatAmount + calc.vatAmount);
    grandTotal = round2(grandTotal + calc.lineTotal);
  }
  return { subTotal, vatAmount, grandTotal };
}
