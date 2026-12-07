import { notFound } from "next/navigation";
import { PdfViewerShell } from "@/components/print/pdf-viewer-shell";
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

function matchesPaymentMethod(stored: string, target: "cash" | "bank" | "cheque"): boolean {
  const lower = stored.trim().toLowerCase();
  if (target === "cash") return lower === "cash";
  if (target === "bank") return lower.includes("bank") || lower.includes("online") || lower.includes("transfer");
  return lower.includes("cheque") || lower.includes("check");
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
    <PdfViewerShell
      title={`Receipt Voucher #${receiptNo}`}
      downloadHref={`/api/exports/pdf?resource=ticket_invoice_money_receipts&id=${numericId}`}
      downloadFilename={`Receipt-${safeReceiptNo}.pdf`}
      pageCount={2}
    >
      <style>{`@page { size: A4 landscape; margin: 10mm 12mm; } @media print { html, body { width: 100%; margin: 0; padding: 0; background: #ffffff !important; } }`}</style>
      <div className="space-y-8 print:space-y-0">
        {[1, 2].map((pageNumber) => (
          <section
            key={pageNumber}
            className={`print-receipt-sheet mx-auto max-w-[980px] bg-white px-12 py-10 text-black shadow-xl print:my-0 print:max-w-none print:shadow-none ${
              pageNumber === 1 ? "print-page-break-after" : ""
            }`}
          >
        {/* Top Header: Logo | E & A AIR INTERNATIONAL | Vertical Divider + Contact Details */}
        <table className="w-full border-collapse">
          <tbody>
            <tr>
              <td className="w-[105px] align-middle">
                {logoSrc ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={logoSrc} alt={companyName} className="h-[74px] w-auto object-contain" />
                ) : null}
              </td>
              <td className="pl-6 align-middle">
                <h1 className="text-[24px] font-extrabold tracking-wide" style={{ color: "#14193c" }}>
                  {companyName}
                </h1>
              </td>
              <td className="w-[270px] border-l border-slate-500 pl-5 align-middle text-[13px] leading-[1.45] text-black">
                <p>{companyAddress}</p>
                <p>Mobile: {companyMobile}</p>
                <p>Email: {companyEmail}</p>
              </td>
            </tr>
          </tbody>
        </table>

        {/* Title Row: ΑΠΟΔΕΙΞΗ ΕΙΣΠΡΑΞΗΣ / RECEIPT VOUCHER | Invoice No & Recipient No */}
        <table className="mt-8 w-full border-collapse">
          <tbody>
            <tr>
              <td className="align-bottom">
                <h2 className="text-[18px] font-extrabold tracking-wide text-black">
                  ΑΠΟΔΕΙΞΗ ΕΙΣΠΡΑΞΗΣ / RECEIPT VOUCHER
                </h2>
              </td>
              <td className="text-right align-bottom text-[14px] text-black whitespace-nowrap">
                <span className="font-bold">Invoice No:</span> {invoiceNo}
                <span className="ml-5 font-bold">Recipient No:</span> {receiptNo}
              </td>
            </tr>
          </tbody>
        </table>

        {/* Bilingual Voucher Rows with Dotted Underlines */}
        <table className="mt-6 w-full border-collapse text-[13px] text-black">
          <tbody>
            {/* Row 1: Received from */}
            <tr>
              <td className="w-[165px] py-3 pr-3 align-bottom font-bold leading-[1.35]">
                <div>Έλαβα από</div>
                <div>Received from</div>
              </td>
              <td colSpan={3} className="border-b border-dotted border-slate-600 pb-2 pt-4 align-bottom text-[13.5px]">
                {text(receipt.received_from) || ""}
              </td>
            </tr>

            {/* Row 2: The sum of Euro */}
            <tr>
              <td className="py-3 pr-3 align-bottom font-bold leading-[1.35]">
                <div>Το ποσό των Ευρώ</div>
                <div>The sum of Euro</div>
              </td>
              <td colSpan={3} className="border-b border-dotted border-slate-600 pb-2 pt-4 align-bottom text-[13.5px]">
                {sym}
                {money(receipt.amount)} ({words}.)
              </td>
            </tr>

            {/* Row 3: Payment Method + A/C No. Or Transaction No. */}
            <tr>
              <td className="py-3 pr-3 align-bottom font-bold leading-[1.35]">
                <div>Τρόπος Πληρωμής</div>
                <div>Payment Method</div>
              </td>
              <td className="w-[34%] border-b border-dotted border-slate-600 pb-2 pt-4 align-bottom">
                <div className="flex flex-wrap items-center gap-3.5 text-[13px] print:flex-nowrap print:whitespace-nowrap">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="inline-flex h-4 w-4 items-center justify-center border border-slate-500 text-[11px] font-bold leading-none">
                      {matchesPaymentMethod(paymentMethod, "cash") ? "✓" : ""}
                    </span>
                    Cash
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="inline-flex h-4 w-4 items-center justify-center border border-slate-500 text-[11px] font-bold leading-none">
                      {matchesPaymentMethod(paymentMethod, "bank") ? "✓" : ""}
                    </span>
                    Online Bank Transfer
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="inline-flex h-4 w-4 items-center justify-center border border-slate-500 text-[11px] font-bold leading-none">
                      {matchesPaymentMethod(paymentMethod, "cheque") ? "✓" : ""}
                    </span>
                    Cheque
                  </span>
                </div>
              </td>
              <td className="w-[26%] py-3 pl-5 pr-3 align-bottom font-bold leading-[1.35]">
                <div>Αρ. Λογαριασμού ή Αρ. Συναλλαγής</div>
                <div>A/C No. Or Transaction No.</div>
              </td>
              <td className="border-b border-dotted border-slate-600 pb-2 pt-4 align-bottom text-[13.5px]">
                {text(receipt.transaction_no)}
              </td>
            </tr>

            {/* Row 4: For */}
            <tr>
              <td className="py-3 pr-3 align-bottom font-bold leading-[1.35]">
                <div>Για</div>
                <div>For</div>
              </td>
              <td colSpan={3} className="border-b border-dotted border-slate-600 pb-2 pt-4 align-bottom text-[13.5px]">
                {text(receipt.received_for) || "Air Ticket"}
              </td>
            </tr>

            {/* Row 5: Date + The Recipient */}
            <tr>
              <td className="py-3 pr-3 align-bottom font-bold leading-[1.35]">
                <div>Ημερομηνία</div>
                <div>Date</div>
              </td>
              <td className="border-b border-dotted border-slate-600 pb-2 pt-4 align-bottom text-[13.5px]">
                {text(receipt.receipt_date_fmt) || ""}
              </td>
              <td className="py-3 pl-5 pr-3 align-bottom font-bold leading-[1.35]">
                <div>Ο λήπτης</div>
                <div>The Recipient</div>
              </td>
              <td className="border-b border-dotted border-slate-600 pb-2 pt-4 align-bottom text-[13.5px]">
                {text(receipt.recipient)}
              </td>
            </tr>
          </tbody>
        </table>

        {/* Authorised Signature (left-aligned under Date) */}
        <div className="mt-7 break-inside-avoid">
          {signatureSrc ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={signatureSrc} alt="Authorised Signature" className="h-[80px] w-auto object-contain" />
          ) : (
            <div className="h-[60px]" />
          )}
          <div className="w-[155px] border-t border-black pt-1 text-[13px] text-black">Authorised Signature</div>
        </div>

            {/* Centered Closing Footer */}
            <footer className="mt-12 text-center break-inside-avoid">
              <p className="text-[13px] font-bold tracking-wide" style={{ color: "#0d4a7b" }}>
                THANK YOU FOR YOUR BUSINESS
              </p>
            </footer>
          </section>
        ))}
      </div>
    </PdfViewerShell>
  );
}
