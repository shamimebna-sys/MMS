import { hasFullAccess, type AccessUser } from "@/lib/auth/permissions";

export type AgencyInvoicePaymentFilter = "" | "paid" | "unpaid";

export type AgencyInvoiceReportRow = {
  id: number;
  invoiceNo: string;
  issueDate: string;
  agencyId: number | null;
  agencyName: string;
  companyId: number | null;
  companyName: string;
  countryName: string;
  status: "Active" | "Cancel";
  paymentStatus: "Paid" | "Unpaid";
  amount: number;
  paidAmount: number;
  dueAmount: number;
  latestReceiptId: number | null;
};

export type AgencyInvoiceReportSummary = {
  totalInvoices: number;
  activeInvoices: number;
  cancelledInvoices: number;
  totalAmount: number;
  paidCount: number;
  totalPaidAmount: number;
  unpaidCount: number;
  totalUnpaidAmount: number;
};

export function isFullAccessInvoiceReportUser(user: AccessUser | null | undefined): boolean {
  if (!user) return false;
  const status = (user.status ?? "").trim().toUpperCase();
  if (status && status !== "A") return false;
  if (hasFullAccess(user)) return true;
  const role = (user.roleName ?? "").trim().toLowerCase();
  return role === "sadmin" || role === "admin" || role === "owner" || role === "super admin";
}

export function isScopedAgencyInvoiceUser(user: AccessUser | null | undefined): boolean {
  if (!user) return false;
  const status = (user.status ?? "").trim().toUpperCase();
  if (status && status !== "A") return false;
  const role = (user.roleName ?? "").trim().toLowerCase();
  if (role !== "agency" && role !== "agencier") return false;
  return user.agencierId != null && Number.isInteger(user.agencierId) && user.agencierId > 0;
}

/**
 * Active owner/admin/sadmin have full access across all agencies;
 * active Agency/Agencier users with a linked agencierId see only their own agency.
 */
export function canAccessAgencyInvoiceReport(user: AccessUser | null | undefined): boolean {
  return isFullAccessInvoiceReportUser(user) || isScopedAgencyInvoiceUser(user);
}

export function resolveEffectiveInvoiceAgencyId(
  user: AccessUser | null | undefined,
  requestedAgencyId: string | undefined,
): string {
  if (isScopedAgencyInvoiceUser(user) && user?.agencierId != null) {
    return String(user.agencierId);
  }
  if (!isFullAccessInvoiceReportUser(user)) return "";
  const raw = (requestedAgencyId ?? "").trim();
  return /^[1-9]\d*$/.test(raw) ? raw : "";
}

export function normalizePaymentFilter(raw: string | undefined): AgencyInvoicePaymentFilter {
  const cleaned = (raw ?? "").trim().toLowerCase();
  if (cleaned === "paid") return "paid";
  if (cleaned === "unpaid") return "unpaid";
  return "";
}

export function normalizeInvoiceStatusLabel(raw: string | null | undefined): "Active" | "Cancel" {
  const code = (raw ?? "").trim().toUpperCase();
  if (
    code === "I" ||
    code === "INACTIVE" ||
    code === "C" ||
    code === "CANCEL" ||
    code === "CANCELLED" ||
    code === "CANCELED"
  ) {
    return "Cancel";
  }
  return "Active";
}

/**
 * An invoice is Paid when at least one money receipt exists in `invoice_money_receipts`
 * covering the invoice total (or any receipt when invoice total is 0).
 */
export function resolveInvoicePaymentStatus(
  invoiceAmount: number,
  paidAmount: number,
  receiptCount: number,
): "Paid" | "Unpaid" {
  if (receiptCount <= 0) return "Unpaid";
  if (invoiceAmount <= 0) return "Paid";
  return paidAmount >= invoiceAmount - 0.005 ? "Paid" : "Unpaid";
}

export function computeAgencyInvoiceSummary(rows: readonly AgencyInvoiceReportRow[]): AgencyInvoiceReportSummary {
  let activeInvoices = 0;
  let cancelledInvoices = 0;
  let totalAmount = 0;
  let paidCount = 0;
  let totalPaidAmount = 0;
  let unpaidCount = 0;
  let totalUnpaidAmount = 0;

  for (const row of rows) {
    if (row.status === "Cancel") {
      cancelledInvoices += 1;
      continue;
    }
    activeInvoices += 1;
    totalAmount += row.amount;
    if (row.paymentStatus === "Paid") {
      paidCount += 1;
      totalPaidAmount += row.paidAmount > 0 ? row.paidAmount : row.amount;
    } else {
      unpaidCount += 1;
      totalPaidAmount += row.paidAmount;
      totalUnpaidAmount += row.dueAmount;
    }
  }

  return {
    totalInvoices: rows.length,
    activeInvoices,
    cancelledInvoices,
    totalAmount,
    paidCount,
    totalPaidAmount,
    unpaidCount,
    totalUnpaidAmount,
  };
}
