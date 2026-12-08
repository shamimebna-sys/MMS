import { PdfViewerShell } from "@/components/print/pdf-viewer-shell";

function matchesPaymentMethod(stored: string, target: "cash" | "bank" | "cheque"): boolean {
  const lower = stored.trim().toLowerCase();
  if (target === "cash") return lower === "cash";
  if (target === "bank") return lower.includes("bank") || lower.includes("online") || lower.includes("transfer");
  return lower.includes("cheque") || lower.includes("check");
}

export type ReceiptVoucherProps = {
  title: string;
  downloadHref: string;
  downloadFilename: string;
  companyName: string;
  companyAddress: string;
  companyMobile: string;
  companyEmail: string;
  logoSrc: string | null;
  signatureSrc: string | null;
  invoiceNo: string;
  receiptNo: string;
  receivedFrom: string;
  amountFormatted: string;
  amountWords: string;
  paymentMethod: string;
  transactionNo: string;
  receivedFor: string;
  receiptDate: string;
  recipient: string;
};

export function ReceiptVoucherView({
  title,
  downloadHref,
  downloadFilename,
  companyName,
  companyAddress,
  companyMobile,
  companyEmail,
  logoSrc,
  signatureSrc,
  invoiceNo,
  receiptNo,
  receivedFrom,
  amountFormatted,
  amountWords,
  paymentMethod,
  transactionNo,
  receivedFor,
  receiptDate,
  recipient,
}: ReceiptVoucherProps) {
  return (
    <PdfViewerShell
      title={title}
      downloadHref={downloadHref}
      downloadFilename={downloadFilename}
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
            {/* Top Header */}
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

            {/* Title Row */}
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

            {/* Bilingual Voucher Rows */}
            <table className="mt-6 w-full border-collapse text-[13px] text-black">
              <tbody>
                <tr>
                  <td className="w-[165px] py-3 pr-3 align-bottom font-bold leading-[1.35]">
                    <div>Έλαβα από</div>
                    <div>Received from</div>
                  </td>
                  <td colSpan={3} className="border-b border-dotted border-slate-600 pb-2 pt-4 align-bottom text-[13.5px]">
                    {receivedFrom}
                  </td>
                </tr>

                <tr>
                  <td className="py-3 pr-3 align-bottom font-bold leading-[1.35]">
                    <div>Το ποσό των Ευρώ</div>
                    <div>The sum of Euro</div>
                  </td>
                  <td colSpan={3} className="border-b border-dotted border-slate-600 pb-2 pt-4 align-bottom text-[13.5px]">
                    {amountFormatted} ({amountWords}.)
                  </td>
                </tr>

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
                    {transactionNo}
                  </td>
                </tr>

                <tr>
                  <td className="py-3 pr-3 align-bottom font-bold leading-[1.35]">
                    <div>Για</div>
                    <div>For</div>
                  </td>
                  <td colSpan={3} className="border-b border-dotted border-slate-600 pb-2 pt-4 align-bottom text-[13.5px]">
                    {receivedFor}
                  </td>
                </tr>

                <tr>
                  <td className="py-3 pr-3 align-bottom font-bold leading-[1.35]">
                    <div>Ημερομηνία</div>
                    <div>Date</div>
                  </td>
                  <td className="border-b border-dotted border-slate-600 pb-2 pt-4 align-bottom text-[13.5px]">
                    {receiptDate}
                  </td>
                  <td className="py-3 pl-5 pr-3 align-bottom font-bold leading-[1.35]">
                    <div>Ο λήπτης</div>
                    <div>The Recipient</div>
                  </td>
                  <td className="border-b border-dotted border-slate-600 pb-2 pt-4 align-bottom text-[13.5px]">
                    {recipient}
                  </td>
                </tr>
              </tbody>
            </table>

            {/* Authorised Signature */}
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
