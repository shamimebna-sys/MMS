import { PdfViewerShell } from "@/components/print/pdf-viewer-shell";

export type InvoiceDocumentBank = {
  accountNo: string;
  accountName: string;
  branchName: string;
  bankName: string;
  swiftNo: string;
  ibanNo: string;
};

export type InvoiceDocumentLine = {
  id: number | string;
  description: string;
  qty: string;
  unitPrice: string;
  amount: string;
};

export type InvoiceDocumentProps = {
  title: string;
  downloadHref: string;
  downloadFilename: string;
  companyName: string;
  companyAddress: string;
  companyMobile: string;
  companyEmail: string;
  logoSrc: string | null;
  signatureSrc: string | null;
  billToName: string;
  billToAddress: string;
  billToMobile: string;
  billToEmail: string;
  invoiceDate: string;
  invoiceNo: string;
  customerId: string;
  terms: string;
  route: string;
  airline: string;
  pnr: string;
  flightDate: string;
  flightTime: string;
  currency: string;
  currencySymbol: string;
  lines: InvoiceDocumentLine[];
  subtotal: string;
  taxRate: string;
  taxAmount: string;
  total: string;
  bank1: InvoiceDocumentBank;
  bank2?: InvoiceDocumentBank | null;
};

export function InvoiceDocumentView({
  title,
  downloadHref,
  downloadFilename,
  companyName,
  companyAddress,
  companyMobile,
  companyEmail,
  logoSrc,
  signatureSrc,
  billToName,
  billToAddress,
  billToMobile,
  billToEmail,
  invoiceDate,
  invoiceNo,
  customerId,
  terms,
  route,
  airline,
  pnr,
  flightDate,
  flightTime,
  currency,
  currencySymbol: sym,
  lines,
  subtotal,
  taxRate,
  taxAmount,
  total,
  bank1,
  bank2,
}: InvoiceDocumentProps) {
  const showFlightStrip = Boolean(route || airline || pnr || flightDate || flightTime);

  return (
    <PdfViewerShell title={title} downloadHref={downloadHref} downloadFilename={downloadFilename}>
      <main className="print-invoice-sheet mx-auto max-w-[820px] bg-white px-10 py-8 text-black shadow-xl print:my-0 print:max-w-none print:px-4 print:py-2 print:shadow-none">
        {/* Top Row: Logo | Company Name | INVOICE */}
        <table className="w-full border-collapse">
          <tbody>
            <tr>
              <td className="w-[105px] align-middle">
                {logoSrc ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={logoSrc} alt={companyName} className="h-[72px] w-auto object-contain" />
                ) : null}
              </td>
              <td className="pl-2 align-middle">
                <h1 className="text-[22px] font-bold tracking-wide" style={{ color: "#0d4a7b" }}>
                  {companyName}
                </h1>
              </td>
              <td className="text-right align-middle whitespace-nowrap">
                <p className="text-[34px] font-normal leading-none tracking-wide" style={{ color: "#0d4a7b" }}>
                  INVOICE
                </p>
              </td>
            </tr>
          </tbody>
        </table>

        {/* Company Address & Contact */}
        <div className="mt-5 text-[12px] font-bold leading-[1.45] text-black">
          <p>{companyAddress}</p>
          <p>Mobile: {companyMobile}</p>
          <p>Email: {companyEmail}</p>
        </div>

        {/* BILL TO (Left) & DATE / INVOICE / CUSTOMER ID / TERMS (Right) */}
        <table className="mt-6 w-full table-fixed border-collapse break-inside-avoid">
          <tbody>
            <tr>
              <td className="w-[38%] align-top">
                <div
                  className="px-1.5 py-0.5 text-[11.5px] font-bold uppercase tracking-wide"
                  style={{ backgroundColor: "#162144", color: "#ffffff", WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}
                >
                  BILL TO
                </div>
                <div className="mt-1.5 text-[12px] leading-[1.4] text-black">
                  <p>{billToName || "—"}</p>
                  {billToAddress ? <p>{billToAddress}</p> : null}
                  {billToMobile ? <p>{billToMobile}</p> : null}
                  {billToEmail ? <p>{billToEmail}</p> : null}
                </div>
              </td>
              <td className="w-[32%]" />
              <td className="w-[30%] align-top pt-4 text-[12px] leading-[1.6] text-black">
                <p>
                  <span className="font-bold">DATE:</span> {invoiceDate}
                </p>
                <p className="mt-1">
                  <span className="font-bold">INVOICE:</span> {invoiceNo}
                </p>
                <p className="mt-1">
                  <span className="font-bold">CUSTOMER ID:</span> {customerId}
                </p>
                <p className="mt-1">
                  <span className="font-bold">TERMS:</span> {terms}
                </p>
              </td>
            </tr>
          </tbody>
        </table>

        {/* Flight & Route 3-Column Strip */}
        {showFlightStrip ? (
          <table className="mt-5 w-full table-fixed border-collapse text-[12px] text-black break-inside-avoid">
            <tbody>
              <tr>
                <td className="w-[36%] py-1 font-bold">Route: {route}</td>
                <td className="w-[42%] py-1 font-bold">Airlines Name: {airline}</td>
                <td className="w-[22%] py-1 font-bold">PNR: {pnr}</td>
              </tr>
              <tr>
                <td className="py-1 font-bold">Flight Date: {flightDate}</td>
                <td className="py-1 font-bold">Flight Time: {flightTime}</td>
                <td className="py-1 font-bold">Currency: {currency}</td>
              </tr>
            </tbody>
          </table>
        ) : null}

        {/* Line Items Table */}
        <table className="mt-2.5 w-full border-collapse text-[12px] text-black">
          <thead>
            <tr style={{ backgroundColor: "#162144", color: "#ffffff", WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}>
              <th className="w-[10%] px-2 py-1 text-left font-bold whitespace-nowrap" style={{ border: "1px solid #162144", backgroundColor: "#162144", color: "#ffffff" }}>
                SL No.
              </th>
              <th className="px-2 py-1 text-left font-bold" style={{ border: "1px solid #162144", backgroundColor: "#162144", color: "#ffffff" }}>
                DESCRIPTION
              </th>
              <th className="w-[10%] px-2 py-1 text-right font-bold whitespace-nowrap" style={{ border: "1px solid #162144", backgroundColor: "#162144", color: "#ffffff" }}>
                QTY
              </th>
              <th className="w-[20%] px-2 py-1 text-right font-bold whitespace-nowrap" style={{ border: "1px solid #162144", backgroundColor: "#162144", color: "#ffffff" }}>
                UNIT PRICE ({sym})
              </th>
              <th className="w-[16%] px-2 py-1 text-right font-bold whitespace-nowrap" style={{ border: "1px solid #162144", backgroundColor: "#162144", color: "#ffffff" }}>
                AMOUNT ({sym})
              </th>
            </tr>
          </thead>
          <tbody>
            {lines.length === 0 ? (
              <tr>
                <td colSpan={5} className="border border-black px-2 py-3 text-center">
                  No line items recorded.
                </td>
              </tr>
            ) : (
              lines.map((line, index) => (
                <tr key={line.id} className="break-inside-avoid bg-white">
                  <td className="border border-black px-2 py-1 whitespace-nowrap">{index + 1}.</td>
                  <td className="border border-black px-2 py-1">{line.description || "Service"}</td>
                  <td className="border border-black px-2 py-1 text-right whitespace-nowrap">{line.qty || "1"}</td>
                  <td className="border border-black px-2 py-1 text-right whitespace-nowrap">{line.unitPrice}</td>
                  <td className="border border-black px-2 py-1 text-right whitespace-nowrap">{line.amount}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        {/* Bottom 3-Column Section: Payment Methods 1 | Payment Methods 2 | Totals */}
        <table className="mt-7 w-full table-fixed border-collapse break-inside-avoid">
          <tbody>
            <tr>
              <td className="w-[34%] pr-3 align-top text-[11.5px] leading-[1.4] text-black">
                <p className="text-[13.5px] font-bold">Payment Methods: 1</p>
                <p className="mt-1">Account Number: {bank1.accountNo}</p>
                <p>Account Name: {bank1.accountName}</p>
                <p>Branch Name: {bank1.branchName}</p>
                <p>Bank Name: {bank1.bankName}</p>
                <p>Swift No: {bank1.swiftNo}</p>
                <p>IBAN No: {bank1.ibanNo}</p>
              </td>
              <td className="w-[33%] pr-3 align-top text-[11.5px] leading-[1.4] text-black">
                {bank2 ? (
                  <>
                    <p className="text-[13.5px] font-bold">Payment Methods 2:</p>
                    <p className="mt-1">Account Number: {bank2.accountNo}</p>
                    <p>Account Name: {bank2.accountName}</p>
                    <p>Branch Name: {bank2.branchName}</p>
                    <p>Bank Name: {bank2.bankName}</p>
                    <p>Swift No: {bank2.swiftNo}</p>
                    <p>IBAN No: {bank2.ibanNo}</p>
                  </>
                ) : null}
              </td>
              <td className="w-[33%] pl-2 align-top text-[12px] text-black">
                <table className="mt-4 w-full border-collapse">
                  <tbody>
                    <tr>
                      <td className="py-1 text-left">SUBTOTAL</td>
                      <td className="py-1 text-right whitespace-nowrap">
                        {sym} {subtotal}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-1 text-left">TAX RATE</td>
                      <td className="py-1 text-right whitespace-nowrap">{taxRate}%</td>
                    </tr>
                    <tr>
                      <td className="py-1 text-left">TAX</td>
                      <td className="py-1 text-right whitespace-nowrap">
                        {sym} {taxAmount}
                      </td>
                    </tr>
                  </tbody>
                </table>
                <div
                  className="mt-1 flex items-center justify-between px-2 py-1 text-[19px] font-bold"
                  style={{ backgroundColor: "#162144", color: "#ffffff", WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}
                >
                  <span>TOTAL</span>
                  <span className="whitespace-nowrap">
                    {sym} {total}
                  </span>
                </div>
              </td>
            </tr>
          </tbody>
        </table>

        {/* Authorised Signature */}
        <div className="mt-6 break-inside-avoid">
          {signatureSrc ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={signatureSrc} alt="Authorised Signature" className="h-[82px] w-auto object-contain" />
          ) : (
            <div className="h-[60px]" />
          )}
          <div className="w-[155px] border-t border-black pt-1 text-[12px] text-black">Authorised Signature</div>
        </div>

        {/* Centered Closing Footer */}
        <footer className="mt-9 text-center text-[12.5px] leading-[1.6] text-black break-inside-avoid">
          <p>Thank you for your business</p>
          <p className="mt-2.5">If you have any questions about this invoice, please contact</p>
          <p className="mt-2.5 font-bold">
            {companyName} at {companyMobile} or {companyEmail}
          </p>
        </footer>
      </main>
    </PdfViewerShell>
  );
}
