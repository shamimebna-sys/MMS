import {
  canAccessAgencyInvoiceReport,
  computeAgencyInvoiceSummary,
  isFullAccessInvoiceReportUser,
  normalizeInvoiceStatusLabel,
  normalizePaymentFilter,
  resolveEffectiveInvoiceAgencyId,
  resolveInvoicePaymentStatus,
  type AgencyInvoicePaymentFilter,
  type AgencyInvoiceReportRow,
  type AgencyInvoiceReportSummary,
} from "@/lib/agency-invoice-report";
import type { AccessUser } from "@/lib/auth/permissions";
import { pool } from "@/lib/db";

function text(value: unknown): string {
  return value == null ? "" : String(value).trim();
}

function money(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
}

export type AgencyInvoiceOption = {
  id: string;
  label: string;
};

export type AgencyInvoiceReportData = {
  scopedAgency: boolean;
  agencyOptions: AgencyInvoiceOption[];
  selectedAgencyId: string;
  selectedPayment: AgencyInvoicePaymentFilter;
  q: string;
  summary: AgencyInvoiceReportSummary;
  rows: AgencyInvoiceReportRow[];
};

export async function loadAgencyInvoiceReport(
  user: AccessUser,
  filters: { agency?: string; payment?: string; q?: string },
): Promise<AgencyInvoiceReportData> {
  if (!canAccessAgencyInvoiceReport(user)) {
    throw new Error("You do not have access to this report.");
  }

  const scopedAgency = !isFullAccessInvoiceReportUser(user);
  const selectedAgencyId = resolveEffectiveInvoiceAgencyId(user, filters.agency);
  const selectedPayment = normalizePaymentFilter(filters.payment);
  const q = (filters.q ?? "").trim();

  const agencyOptionsParams: unknown[] = [];
  let agencyOptionsWhere = "deleted_at IS NULL";
  if (scopedAgency && selectedAgencyId) {
    agencyOptionsParams.push(Number(selectedAgencyId));
    agencyOptionsWhere += ` AND id = $${agencyOptionsParams.length}`;
  }

  const agenciesRes = await pool.query<{ id: number; code: string | null; name: string | null }>(
    `SELECT id, code, name
     FROM agenciers
     WHERE ${agencyOptionsWhere}
     ORDER BY name ASC NULLS LAST, id ASC
     LIMIT 500`,
    agencyOptionsParams,
  );

  const agencyOptions: AgencyInvoiceOption[] = agenciesRes.rows.map((r) => {
    const code = text(r.code);
    const name = text(r.name) || `Agency #${r.id}`;
    return { id: String(r.id), label: code ? `(${code}) ${name}` : name };
  });

  const params: unknown[] = [];
  const where: string[] = ["1=1"];
  if (selectedAgencyId) {
    params.push(Number(selectedAgencyId));
    where.push(`i.agenciers_id = $${params.length}`);
  }
  if (q) {
    params.push(`%${q}%`);
    const p = `$${params.length}`;
    where.push(`(
      COALESCE(i.invoice_no, '') ILIKE ${p}
      OR COALESCE(i.owner_name, '') ILIKE ${p}
      OR COALESCE(ag.name, '') ILIKE ${p}
      OR COALESCE(ag.code, '') ILIKE ${p}
      OR COALESCE(comp.name, '') ILIKE ${p}
      OR EXISTS (
        SELECT 1
        FROM unnest(string_to_array(COALESCE(NULLIF(btrim(i.country_ids), ''), NULLIF(i.country_id::text, '')), ',')) AS ord(val)
        JOIN countries c2 ON c2.id::text = btrim(ord.val)
        WHERE COALESCE(c2.name, '') ILIKE ${p}
      )
    )`);
  }

  const invRes = await pool.query<{
    id: number;
    invoice_no: string | null;
    issue_date: string | null;
    agenciers_id: number | null;
    agency_code: string | null;
    agency_name: string | null;
    companier_id: number | null;
    company_name: string | null;
    country_name: string | null;
    status: string | null;
    amount: number | null;
    paid_amount: number | null;
    receipt_count: number | null;
    latest_receipt_id: number | null;
  }>(
    `SELECT i.id,
            i.invoice_no,
            COALESCE(to_char(i.issue_date, 'YYYY-MM-DD'), '') AS issue_date,
            i.agenciers_id,
            ag.code AS agency_code,
            ag.name AS agency_name,
            i.companier_id,
            comp.name AS company_name,
            COALESCE(
              NULLIF((
                SELECT string_agg(COALESCE(NULLIF(btrim(c2.name), ''), '#' || c2.id::text), ', ' ORDER BY ord.pos)
                FROM unnest(string_to_array(COALESCE(NULLIF(btrim(i.country_ids), ''), NULLIF(i.country_id::text, '')), ',')) WITH ORDINALITY AS ord(val, pos)
                JOIN countries c2 ON c2.id::text = btrim(ord.val)
                WHERE btrim(ord.val) <> ''
              ), ''),
              ''
            ) AS country_name,
            i.status,
            COALESCE((
              SELECT SUM(COALESCE(il.total_amount, 0))::float8
              FROM invoice_lines il
              WHERE il.invoice_id = i.id
            ), 0) AS amount,
            COALESCE((
              SELECT SUM(COALESCE(imr.amount, 0))::float8
              FROM invoice_money_receipts imr
              WHERE imr.invoice_id = i.id
            ), 0) AS paid_amount,
            COALESCE((
              SELECT COUNT(*)::int
              FROM invoice_money_receipts imr
              WHERE imr.invoice_id = i.id
            ), 0) AS receipt_count,
            (
              SELECT MAX(imr.id)
              FROM invoice_money_receipts imr
              WHERE imr.invoice_id = i.id
            ) AS latest_receipt_id
     FROM invoices i
     LEFT JOIN agenciers ag ON ag.id = i.agenciers_id
     LEFT JOIN companiers comp ON comp.id = i.companier_id
     WHERE ${where.join(" AND ")}
     ORDER BY COALESCE(i.issue_date, i.created_at::date) DESC NULLS LAST, i.id DESC
     LIMIT 1000`,
    params,
  );

  const mapped: AgencyInvoiceReportRow[] = invRes.rows.map((row) => {
    const amount = money(row.amount);
    const paidAmount = money(row.paid_amount);
    const receiptCount = Number(row.receipt_count ?? 0);
    const status = normalizeInvoiceStatusLabel(row.status);
    const paymentStatus = resolveInvoicePaymentStatus(amount, paidAmount, receiptCount);
    const dueAmount = status === "Cancel" ? 0 : Math.max(0, amount - paidAmount);
    const agencyCode = text(row.agency_code);
    const agencyNameRaw = text(row.agency_name);
    const agencyName = agencyCode && agencyNameRaw ? `(${agencyCode}) ${agencyNameRaw}` : agencyNameRaw || "—";

    return {
      id: Number(row.id),
      invoiceNo: text(row.invoice_no) || `#${row.id}`,
      issueDate: text(row.issue_date) || "—",
      agencyId: row.agenciers_id != null ? Number(row.agenciers_id) : null,
      agencyName,
      companyId: row.companier_id != null ? Number(row.companier_id) : null,
      companyName: text(row.company_name) || "—",
      countryName: text(row.country_name) || "—",
      status,
      paymentStatus,
      amount,
      paidAmount,
      dueAmount,
      latestReceiptId: row.latest_receipt_id != null ? Number(row.latest_receipt_id) : null,
    };
  });

  const rows =
    selectedPayment === "paid"
      ? mapped.filter((row) => row.paymentStatus === "Paid")
      : selectedPayment === "unpaid"
        ? mapped.filter((row) => row.paymentStatus === "Unpaid")
        : mapped;

  return {
    scopedAgency,
    agencyOptions,
    selectedAgencyId,
    selectedPayment,
    q,
    summary: computeAgencyInvoiceSummary(rows),
    rows,
  };
}
