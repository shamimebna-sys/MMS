import { notFound } from "next/navigation";
import { InvoiceDocumentView } from "@/components/print/invoice-document-view";
import { pool } from "@/lib/db";
import { mediaUrl } from "@/lib/media";
import { requireUser } from "@/server/current-user";
import { loadInvoiceLines } from "@/server/invoice-lines";
import { assertCanRead, resolveResource, visibilitySql } from "@/server/resources";

export const dynamic = "force-dynamic";

function text(value: unknown): string {
  return value == null ? "" : String(value).trim();
}

function money(value: unknown): string {
  const n = Number(value ?? 0);
  return (Number.isFinite(n) ? n : 0).toFixed(2);
}

export default async function PrintInvoicePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId <= 0) notFound();

  const user = await requireUser();
  const resource = resolveResource("invoices");
  if (!resource) notFound();
  assertCanRead(user, resource);

  const queryParams: unknown[] = [numericId];
  const visibility = visibilitySql(resource, user, queryParams);
  const invRes = await pool.query(
    `SELECT i.*,
            to_char(i.issue_date, 'YYYY-MM-DD') AS issue_date_fmt,
            a.name AS ag_name,
            a.address AS ag_address,
            a.mobile AS ag_mobile,
            a.email AS ag_email,
            a.logo AS ag_logo,
            a.signature AS ag_signature,
            a.bank_account_name AS ag_bank_account_name,
            a.bank_account_no AS ag_bank_account_no,
            a.bank_name AS ag_bank_name,
            a.bank_branch_name AS ag_bank_branch_name,
            a.bank_swift_no AS ag_bank_swift_no,
            a.bank_iban_no AS ag_bank_iban_no,
            c.code AS comp_code,
            c.name AS comp_name,
            c.address AS comp_address,
            c.mobile AS comp_mobile,
            c.email AS comp_email
     FROM invoices i
     LEFT JOIN agenciers a ON a.id = i.agenciers_id
     LEFT JOIN companiers c ON c.id = i.companier_id
     WHERE i.id = $1 AND i.id IN (SELECT id FROM invoices WHERE ${visibility})
     LIMIT 1`,
    queryParams,
  );
  const inv = invRes.rows[0] as Record<string, unknown> | undefined;
  if (!inv) notFound();

  const lines = await loadInvoiceLines(numericId);
  const subtotalNum = lines.reduce((sum, l) => sum + (Number(l.subTotal || 0) || 0), 0);
  const taxNum = lines.reduce((sum, l) => sum + (Number(l.vatAmount || 0) || 0), 0);
  const totalNum = lines.reduce((sum, l) => sum + (Number(l.total || 0) || 0), 0);
  const firstVatRate = lines.find((l) => Number(l.vatRate || 0) > 0)?.vatRate ?? "0";

  const companyName = text(inv.ag_name) || "Hopline ERP";
  const companyAddress = text(inv.ag_address);
  const companyMobile = text(inv.ag_mobile);
  const companyEmail = text(inv.ag_email);
  const logoSrc = mediaUrl(text(inv.ag_logo));
  const signatureSrc = mediaUrl(text(inv.ag_signature));

  const invoiceNo = text(inv.invoice_no) || String(numericId);
  const safeInvoiceNo = invoiceNo.replace(/[^A-Za-z0-9_-]/g, "") || String(numericId);

  const bank1 = {
    accountNo: text(inv.bank_account_no) || text(inv.ag_bank_account_no),
    accountName: text(inv.bank_account_name) || text(inv.ag_bank_account_name),
    branchName: text(inv.bank_branch_name) || text(inv.ag_bank_branch_name),
    bankName: text(inv.bank_name) || text(inv.ag_bank_name),
    swiftNo: text(inv.bank_swift_no) || text(inv.ag_bank_swift_no),
    ibanNo: text(inv.bank_iban_no) || text(inv.ag_bank_iban_no),
  };

  return (
    <InvoiceDocumentView
      title={`Invoice #${invoiceNo}`}
      downloadHref={`/api/exports/pdf?resource=invoices&id=${numericId}`}
      downloadFilename={`Invoice-${safeInvoiceNo}.pdf`}
      companyName={companyName}
      companyAddress={companyAddress}
      companyMobile={companyMobile}
      companyEmail={companyEmail}
      logoSrc={logoSrc}
      signatureSrc={signatureSrc}
      billToName={text(inv.comp_name) || text(inv.owner_name) || "—"}
      billToAddress={text(inv.comp_address)}
      billToMobile={text(inv.comp_mobile)}
      billToEmail={text(inv.comp_email)}
      invoiceDate={text(inv.issue_date_fmt)}
      invoiceNo={invoiceNo}
      customerId={text(inv.comp_code)}
      terms={text(inv.service)}
      route=""
      airline=""
      pnr=""
      flightDate=""
      flightTime=""
      currency="EURO"
      currencySymbol="€"
      lines={lines.map((line) => ({
        id: line.id,
        description: line.description || text(inv.service) || "Service",
        qty: line.quantity || "1",
        unitPrice: money(line.unitPrice),
        amount: money(line.total || line.subTotal),
      }))}
      subtotal={money(subtotalNum || totalNum)}
      taxRate={money(firstVatRate)}
      taxAmount={money(taxNum)}
      total={money(totalNum || subtotalNum + taxNum)}
      bank1={bank1}
      bank2={null}
    />
  );
}
