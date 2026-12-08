import { notFound } from "next/navigation";
import { InvoiceDocumentView } from "@/components/print/invoice-document-view";
import { pool } from "@/lib/db";
import { mediaUrl } from "@/lib/media";
import { requireUser } from "@/server/current-user";
import { assertCanRead, resolveResource, visibilitySql } from "@/server/resources";
import { loadTicketInvoiceLines } from "@/server/ticket-invoice-lines";

export const dynamic = "force-dynamic";

function text(value: unknown): string {
  return value == null ? "" : String(value).trim();
}

function money(value: unknown): string {
  const n = Number(value ?? 0);
  return (Number.isFinite(n) ? n : 0).toFixed(2);
}

function currencySymbol(currency: string): string {
  const upper = currency.trim().toUpperCase();
  if (upper === "TAKA" || upper === "BDT" || upper === "TK") return "৳";
  if (upper === "USD") return "$";
  return "€";
}

export default async function PrintTicketInvoicePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId <= 0) notFound();

  const user = await requireUser();
  const resource = resolveResource("ticket_invoices");
  if (!resource) notFound();
  assertCanRead(user, resource);

  const queryParams: unknown[] = [numericId];
  const visibility = visibilitySql(resource, user, queryParams);
  const invRes = await pool.query(
    `SELECT t.*,
            to_char(t.invoice_date, 'YYYY-MM-DD') AS invoice_date_fmt,
            to_char(t.flight_date, 'YYYY-MM-DD') AS flight_date_fmt,
            tc.name AS tc_name,
            tc.address AS tc_address,
            tc.mobile AS tc_mobile,
            tc.email AS tc_email,
            tc.logo AS tc_logo,
            tc.signature AS tc_signature,
            tc.bank_account_name_1 AS tc_bank_account_name_1,
            tc.bank_account_no_1 AS tc_bank_account_no_1,
            tc.bank_name_1 AS tc_bank_name_1,
            tc.bank_branch_name_1 AS tc_bank_branch_name_1,
            tc.bank_swift_no_1 AS tc_bank_swift_no_1,
            tc.bank_iban_no_1 AS tc_bank_iban_no_1,
            tc.bank_account_name_2 AS tc_bank_account_name_2,
            tc.bank_account_no_2 AS tc_bank_account_no_2,
            tc.bank_name_2 AS tc_bank_name_2,
            tc.bank_branch_name_2 AS tc_bank_branch_name_2,
            tc.bank_swift_no_2 AS tc_bank_swift_no_2,
            tc.bank_iban_no_2 AS tc_bank_iban_no_2
     FROM ticket_invoices t
     LEFT JOIN ticket_companies tc ON tc.id = COALESCE(t.ticket_company_id, 1)
     WHERE t.id = $1 AND t.id IN (SELECT id FROM ticket_invoices WHERE ${visibility})
     LIMIT 1`,
    queryParams,
  );
  const inv = invRes.rows[0] as Record<string, unknown> | undefined;
  if (!inv) notFound();

  const allLines = await loadTicketInvoiceLines(numericId);
  const activeLines = allLines.filter(
    (line) => line.name || line.candidateId || Number(line.quantity || 0) > 0 || Number(line.total || 0) > 0,
  );

  const companyName = text(inv.tc_name) || "E & A AIR INTERNATIONAL";
  const companyAddress = text(inv.tc_address) || "UTTRA DHAKA";
  const companyMobile = text(inv.tc_mobile) || "01711606564";
  const companyEmail = text(inv.tc_email) || "euromail1992@gmail.com";
  const logoSrc = mediaUrl(text(inv.tc_logo));
  const signatureSrc = mediaUrl(text(inv.tc_signature));

  const currency = text(inv.currency).toUpperCase() || "EURO";
  const sym = currencySymbol(currency);
  const route = [text(inv.route_from), text(inv.route_to)].filter(Boolean).join("-");

  const bank1 = {
    accountNo: text(inv.bank_account_no_1) || text(inv.tc_bank_account_no_1) || "2079189150001",
    accountName: text(inv.bank_account_name_1) || text(inv.tc_bank_account_name_1) || "E AND A AIR INTERNATIONAL",
    branchName: text(inv.bank_branch_name_1) || text(inv.tc_bank_branch_name_1) || "NOWAPARA",
    bankName: text(inv.bank_name_1) || text(inv.tc_bank_name_1) || "BRAC BANK LTD",
    swiftNo: text(inv.bank_swift_no_1) || text(inv.tc_bank_swift_no_1) || "BRAKBDDH",
    ibanNo: text(inv.bank_iban_no_1) || text(inv.tc_bank_iban_no_1) || "060411639 (Routing number)",
  };
  const bank2 = {
    accountNo: text(inv.bank_account_no_2) || text(inv.tc_bank_account_no_2) || "1301000650319",
    accountName: text(inv.bank_account_name_2) || text(inv.tc_bank_account_name_2) || "E&A AIR INTERNATIONAL",
    branchName: text(inv.bank_branch_name_2) || text(inv.tc_bank_branch_name_2) || "KHULNA",
    bankName: text(inv.bank_name_2) || text(inv.tc_bank_name_2) || "MUTUAL TRUST BANK PLC",
    swiftNo: text(inv.bank_swift_no_2) || text(inv.tc_bank_swift_no_2) || "MTBLBDDHTSM",
    ibanNo: text(inv.bank_iban_no_2) || text(inv.tc_bank_iban_no_2),
  };

  const invoiceNo = text(inv.invoice_no) || String(numericId);
  const safeInvoiceNo = invoiceNo.replace(/[^A-Za-z0-9_-]/g, "") || String(numericId);

  return (
    <InvoiceDocumentView
      title={`Invoice #${invoiceNo}`}
      downloadHref={`/api/exports/pdf?resource=ticket_invoices&id=${numericId}`}
      downloadFilename={`Invoice-${safeInvoiceNo}.pdf`}
      companyName={companyName}
      companyAddress={companyAddress}
      companyMobile={companyMobile}
      companyEmail={companyEmail}
      logoSrc={logoSrc}
      signatureSrc={signatureSrc}
      billToName={text(inv.bill_to_name) || "—"}
      billToAddress={text(inv.bill_to_address)}
      billToMobile={text(inv.bill_to_mobile)}
      billToEmail={text(inv.bill_to_email)}
      invoiceDate={text(inv.invoice_date_fmt)}
      invoiceNo={invoiceNo}
      customerId={text(inv.bill_to_code)}
      terms={text(inv.bill_to_terms)}
      route={route}
      airline={text(inv.airline)}
      pnr={text(inv.ticket_no)}
      flightDate={text(inv.flight_date_fmt)}
      flightTime={text(inv.flight_time)}
      currency={currency}
      currencySymbol={sym}
      lines={activeLines.map((line) => ({
        id: line.id,
        description: [line.name, line.passportNo ? `(${line.passportNo})` : ""].filter(Boolean).join(" ") || "Air Ticket",
        qty: line.quantity || "1",
        unitPrice: money(line.unitPrice),
        amount: money(line.total),
      }))}
      subtotal={money(inv.subtotal)}
      taxRate={money(inv.tax_rate)}
      taxAmount={money(inv.tax_amount)}
      total={money(inv.total)}
      bank1={bank1}
      bank2={bank2}
    />
  );
}
