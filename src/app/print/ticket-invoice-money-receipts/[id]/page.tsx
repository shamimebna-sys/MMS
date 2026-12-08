import { notFound } from "next/navigation";
import { ReceiptVoucherView } from "@/components/print/receipt-voucher-view";
import { amountToWords } from "@/lib/amount-words";
import { pool } from "@/lib/db";
import { mediaUrl } from "@/lib/media";
import { canOperateTicketInvoiceMoneyReceipt } from "@/lib/ticket-invoice-money-receipts";
import { requireUser } from "@/server/current-user";

export const dynamic = "force-dynamic";

function text(value: unknown): string {
  return value == null ? "" : String(value).trim();
}

function money(value: unknown): string {
  const n = Number(value ?? 0);
  return (Number.isFinite(n) ? n : 0).toFixed(2);
}

export default async function PrintTicketInvoiceReceiptPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId <= 0) notFound();

  const user = await requireUser();
  if (!canOperateTicketInvoiceMoneyReceipt(user, "read")) notFound();

  const res = await pool.query(
    `SELECT r.*,
            to_char(r.receipt_date, 'Mon DD, YYYY') AS receipt_date_fmt,
            t.invoice_no AS invoice_no,
            COALESCE(t.currency, 'EURO') AS currency,
            tc.name AS tc_name,
            tc.address AS tc_address,
            tc.mobile AS tc_mobile,
            tc.email AS tc_email,
            tc.logo AS tc_logo,
            tc.signature AS tc_signature
     FROM ticket_invoice_money_receipts r
     LEFT JOIN ticket_invoices t ON t.id = r.ticket_invoice_id
     LEFT JOIN ticket_companies tc ON tc.id = COALESCE(t.ticket_company_id, 1)
     WHERE r.id = $1
     LIMIT 1`,
    [numericId],
  );
  const receipt = res.rows[0] as Record<string, unknown> | undefined;
  if (!receipt) notFound();

  const companyName = text(receipt.tc_name) || "E & A AIR INTERNATIONAL";
  const companyAddress = text(receipt.tc_address) || "UTTRA DHAKA";
  const companyMobile = text(receipt.tc_mobile) || "01711606564";
  const companyEmail = text(receipt.tc_email) || "euromail1992@gmail.com";
  const logoSrc = mediaUrl(text(receipt.tc_logo));
  const signatureSrc = mediaUrl(text(receipt.tc_signature));

  const amountNum = Number(receipt.amount ?? 0);
  const currency = text(receipt.currency).toUpperCase() || "EURO";
  const isTaka = currency === "TAKA" || currency === "BDT" || currency === "TK";
  const sym = isTaka ? "৳" : "€";
  const words = amountToWords(amountNum, isTaka ? "Taka" : "Euro", isTaka ? "Paisa" : "Cents");
  const paymentMethod = text(receipt.payment_method) || "Cash";
  const receiptNo = text(receipt.receipt_no) || String(numericId);
  const safeReceiptNo = receiptNo.replace(/[^A-Za-z0-9_-]/g, "") || String(numericId);
  const invoiceNo = text(receipt.invoice_no) || text(receipt.ticket_invoice_id) || "—";

  return (
    <ReceiptVoucherView
      title={`Receipt Voucher #${receiptNo}`}
      downloadHref={`/api/exports/pdf?resource=ticket_invoice_money_receipts&id=${numericId}`}
      downloadFilename={`Receipt-${safeReceiptNo}.pdf`}
      companyName={companyName}
      companyAddress={companyAddress}
      companyMobile={companyMobile}
      companyEmail={companyEmail}
      logoSrc={logoSrc}
      signatureSrc={signatureSrc}
      invoiceNo={invoiceNo}
      receiptNo={receiptNo}
      receivedFrom={text(receipt.received_from)}
      amountFormatted={`${sym}${money(receipt.amount)}`}
      amountWords={words}
      paymentMethod={paymentMethod}
      transactionNo={text(receipt.transaction_no)}
      receivedFor={text(receipt.received_for) || "Air Ticket"}
      receiptDate={text(receipt.receipt_date_fmt)}
      recipient={text(receipt.recipient)}
    />
  );
}
