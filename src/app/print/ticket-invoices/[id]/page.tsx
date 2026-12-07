import { notFound } from "next/navigation";
import { PdfViewerShell } from "@/components/print/pdf-viewer-shell";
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
    <PdfViewerShell
      title={`Invoice #${invoiceNo}`}
      downloadHref={`/api/exports/pdf?resource=ticket_invoices&id=${numericId}`}
      downloadFilename={`Invoice-${safeInvoiceNo}.pdf`}
    >
      <main className="print-invoice-sheet mx-auto max-w-[820px] bg-white px-10 py-8 text-black shadow-xl print:my-0 print:max-w-none print:px-4 print:py-2 print:shadow-none">
        {/* Top Row: Logo | E & A AIR INTERNATIONAL | INVOICE (clean white background, no extra bar) */}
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
                  <p>{text(inv.bill_to_name) || "—"}</p>
                  {text(inv.bill_to_address) ? <p>{text(inv.bill_to_address)}</p> : null}
                  {text(inv.bill_to_mobile) ? <p>{text(inv.bill_to_mobile)}</p> : null}
                  {text(inv.bill_to_email) ? <p>{text(inv.bill_to_email)}</p> : null}
                </div>
              </td>
              <td className="w-[32%]" />
              <td className="w-[30%] align-top pt-4 text-[12px] leading-[1.6] text-black">
                <p>
                  <span className="font-bold">DATE:</span> {text(inv.invoice_date_fmt)}
                </p>
                <p className="mt-1">
                  <span className="font-bold">INVOICE:</span> {text(inv.invoice_no) || numericId}
                </p>
                <p className="mt-1">
                  <span className="font-bold">CUSTOMER ID:</span> {text(inv.bill_to_code)}
                </p>
                <p className="mt-1">
                  <span className="font-bold">TERMS:</span> {text(inv.bill_to_terms)}
                </p>
              </td>
            </tr>
          </tbody>
        </table>

        {/* Flight & Route 3-Column Strip */}
        <table className="mt-5 w-full table-fixed border-collapse text-[12px] text-black break-inside-avoid">
          <tbody>
            <tr>
              <td className="w-[36%] py-1 font-bold">Route: {route}</td>
              <td className="w-[42%] py-1 font-bold">Airlines Name: {text(inv.airline)}</td>
              <td className="w-[22%] py-1 font-bold">PNR: {text(inv.ticket_no)}</td>
            </tr>
            <tr>
              <td className="py-1 font-bold">Flight Date: {text(inv.flight_date_fmt)}</td>
              <td className="py-1 font-bold">Flight Time: {text(inv.flight_time)}</td>
              <td className="py-1 font-bold">Currency: {currency}</td>
            </tr>
          </tbody>
        </table>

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
            {activeLines.length === 0 ? (
              <tr>
                <td colSpan={5} className="border border-black px-2 py-3 text-center">
                  No line items recorded.
                </td>
              </tr>
            ) : (
              activeLines.map((line, index) => {
                const desc = [line.name, line.passportNo ? `(${line.passportNo})` : ""].filter(Boolean).join(" ");
                return (
                  <tr key={line.id} className="break-inside-avoid bg-white">
                    <td className="border border-black px-2 py-1 whitespace-nowrap">{index + 1}.</td>
                    <td className="border border-black px-2 py-1">{desc || "Air Ticket"}</td>
                    <td className="border border-black px-2 py-1 text-right whitespace-nowrap">{line.quantity || "1"}</td>
                    <td className="border border-black px-2 py-1 text-right whitespace-nowrap">{money(line.unitPrice)}</td>
                    <td className="border border-black px-2 py-1 text-right whitespace-nowrap">{money(line.total)}</td>
                  </tr>
                );
              })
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
                <p className="text-[13.5px] font-bold">Payment Methods 2:</p>
                <p className="mt-1">Account Number: {bank2.accountNo}</p>
                <p>Account Name: {bank2.accountName}</p>
                <p>Branch Name: {bank2.branchName}</p>
                <p>Bank Name: {bank2.bankName}</p>
                <p>Swift No: {bank2.swiftNo}</p>
                <p>IBAN No: {bank2.ibanNo}</p>
              </td>
              <td className="w-[33%] pl-2 align-top text-[12px] text-black">
                <table className="mt-4 w-full border-collapse">
                  <tbody>
                    <tr>
                      <td className="py-1 text-left">SUBTOTAL</td>
                      <td className="py-1 text-right whitespace-nowrap">
                        {sym} {money(inv.subtotal)}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-1 text-left">TAX RATE</td>
                      <td className="py-1 text-right whitespace-nowrap">{money(inv.tax_rate)}%</td>
                    </tr>
                    <tr>
                      <td className="py-1 text-left">TAX</td>
                      <td className="py-1 text-right whitespace-nowrap">
                        {sym} {money(inv.tax_amount)}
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
                    {sym} {money(inv.total)}
                  </span>
                </div>
              </td>
            </tr>
          </tbody>
        </table>

        {/* Authorised Signature (left-aligned under Payment Methods 1) */}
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
