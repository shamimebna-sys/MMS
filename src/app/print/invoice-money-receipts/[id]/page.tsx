import { notFound } from "next/navigation";
import { ReceiptVoucherView } from "@/components/print/receipt-voucher-view";
import { amountToWords } from "@/lib/amount-words";
import { pool } from "@/lib/db";
import { mediaUrl } from "@/lib/media";
import { canOperateMoneyReceipt } from "@/lib/money-receipts";
import { requireUser } from "@/server/current-user";

export const dynamic = "force-dynamic";

function text(value: unknown): string {
  return value == null ? "" : String(value).trim();
}

function money(value: unknown): string {
  const n = Number(value ?? 0);
  return (Number.isFinite(n) ? n : 0).toFixed(2);
}

export default async function PrintInvoiceMoneyReceiptPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const numericId = Number(id);
  if (!Number.isInteger(numericId) || numericId <= 0) notFound();

  const user = await requireUser();
  if (!canOperateMoneyReceipt(user, "read")) notFound();

  const res = await pool.query(
    `SELECT r.*,
            to_char(r.receipt_date, 'Mon DD, YYYY') AS receipt_date_fmt,
            i.invoice_no AS invoice_no,
            i.service AS invoice_service,
            a.name AS ag_name,
            a.address AS ag_address,
            a.mobile AS ag_mobile,
            a.email AS ag_email,
            a.logo AS ag_logo,
            a.signature AS ag_signature
     FROM invoice_money_receipts r
     LEFT JOIN invoices i ON i.id = r.invoice_id
     LEFT JOIN agenciers a ON a.id = i.agenciers_id
     WHERE r.id = $1
     LIMIT 1`,
    [numericId],
  );
  const receipt = res.rows[0] as Record<string, unknown> | undefined;
  if (!receipt) notFound();

  const companyName = text(receipt.ag_name) || "Hopline ERP";
  const companyAddress = text(receipt.ag_address);
  const companyMobile = text(receipt.ag_mobile);
  const companyEmail = text(receipt.ag_email);
  const logoSrc = mediaUrl(text(receipt.ag_logo));
  const signatureSrc = mediaUrl(text(receipt.ag_signature));

  const amountNum = Number(receipt.amount ?? 0);
  const safeAmt = Number.isFinite(amountNum) ? amountNum : 0;
  const words = amountToWords(safeAmt, "Euro", "Cents");
  const paymentMethod = text(receipt.payment_method) || "Cash";
  const receiptNo = text(receipt.receipt_no) || String(numericId);
  const safeReceiptNo = receiptNo.replace(/[^A-Za-z0-9_-]/g, "") || String(numericId);
  const invoiceNo = text(receipt.invoice_no) || text(receipt.invoice_id) || "—";

  return (
    <ReceiptVoucherView
      title={`Receipt Voucher #${receiptNo}`}
      downloadHref={`/api/exports/pdf?resource=invoice-money-receipts&id=${numericId}`}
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
      amountFormatted={`€${money(safeAmt)}`}
      amountWords={words}
      paymentMethod={paymentMethod}
      transactionNo={text(receipt.transaction_no)}
      receivedFor={text(receipt.received_for) || text(receipt.invoice_service) || "Service"}
      receiptDate={text(receipt.receipt_date_fmt)}
      recipient={text(receipt.recipient)}
    />
  );
}
