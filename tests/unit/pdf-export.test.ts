import { describe, expect, it } from "vitest";
import { formatPdfLabel, formatPdfValue, pdfBuffer, receiptVoucherPdfBuffer, ticketInvoicePdfBuffer } from "@/server/exports";

describe("PDF export formatting and generation", () => {
  it("formats field labels and cleans empty or raw bracket values", () => {
    expect(formatPdfLabel("id")).toBe("ID");
    expect(formatPdfLabel("passport_no")).toBe("Passport NO");
    expect(formatPdfLabel("created_at")).toBe("Created At");
    expect(formatPdfLabel("Pipeline Stage")).toBe("Pipeline Stage");

    expect(formatPdfValue("")).toBe("—");
    expect(formatPdfValue("   ")).toBe("—");
    expect(formatPdfValue("[]")).toBe("—");
    expect(formatPdfValue("{}")).toBe("—");
    expect(formatPdfValue("Active")).toBe("Active");
  });

  it("generates a valid PDF buffer for single-record key-value sections", async () => {
    const buffer = await pdfBuffer("Candidates 42", ["id: 42", "name: Amina", "remarks: []"], {
      subtitle: "Candidates Record Export",
      badge: "ID #42",
      sections: [
        {
          kind: "kv",
          title: "Record Details",
          rows: [
            { label: "id", value: "42" },
            { label: "name", value: "Amina" },
            { label: "remarks", value: "[]" },
          ],
        },
      ],
    });

    expect(buffer.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(buffer.length).toBeGreaterThan(1000);
  });

  it("generates a valid multi-row table PDF buffer", async () => {
    const rows = Array.from({ length: 45 }, (_, index) => [`Stage ${index + 1}`, String(index * 3)]);
    const buffer = await pdfBuffer("Pipeline summary", [], {
      subtitle: "Operations Pipeline & Payment Summary",
      badge: "45 METRICS",
      sections: [{ kind: "table", title: "Pipeline Stages", columns: ["Stage", "Count"], rows }],
    });

    expect(buffer.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(buffer.length).toBeGreaterThan(1500);
  });

  it("generates a dedicated Ticket Invoice PDF matching the invoice layout", async () => {
    const buffer = await ticketInvoicePdfBuffer({
      companyName: "E & A AIR INTERNATIONAL",
      companyAddress: "UTTRA DHAKA",
      companyMobile: "01711606564",
      companyEmail: "euromail1992@gmail.com",
      invoiceNo: "124",
      invoiceDate: "2026-10-19",
      customerId: "2004",
      terms: "",
      billToName: "E.C ILLUMINATE LTD",
      billToAddress: "33 SINASI BEI STREET 8016, PAPHOS",
      billToMobile: "96665383",
      billToEmail: "ecilluminate@gmail.com",
      route: "LCA-CAI",
      airline: "EGYPTAIR",
      pnr: "",
      flightDate: "",
      flightTime: "",
      currency: "EURO",
      currencySymbol: "€",
      lines: [{ sl: 1, description: "ABDELKADER (A37322838)", qty: "1", unitPrice: "235.00", amount: "235.00" }],
      subtotal: "235.00",
      taxRate: "0.00",
      taxAmount: "0.00",
      total: "235.00",
      bank1: {
        accountNo: "2079189150001",
        accountName: "E AND A AIR INTERNATIONAL",
        branchName: "NOWAPARA",
        bankName: "BRAC BANK LTD",
        swiftNo: "BRAKBDDH",
        ibanNo: "060411639 (Routing number)",
      },
      bank2: {
        accountNo: "1301000650319",
        accountName: "E&A AIR INTERNATIONAL",
        branchName: "KHULNA",
        bankName: "MUTUAL TRUST BANK PLC",
        swiftNo: "MTBLBDDHTSM",
        ibanNo: "",
      },
    });

    expect(buffer.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(buffer.length).toBeGreaterThan(1500);
  });

  it("generates a 2-page Receipt Voucher PDF matching moneyrecept.pdf", async () => {
    const buffer = await receiptVoucherPdfBuffer({
      companyName: "E & A AIR INTERNATIONAL",
      companyAddress: "UTTRA DHAKA",
      companyMobile: "01711606564",
      companyEmail: "euromail1992@gmail.com",
      invoiceNo: "129",
      receiptNo: "46",
      receivedFrom: "V & N EMPLOYMENT AGENCY",
      amountFormatted: "€500.00",
      amountWords: "Five Hundred Euro Only",
      paymentMethod: "Cash",
      transactionNo: "",
      receivedFor: "Air Ticket",
      receiptDate: "Nov 27, 2026",
      recipient: "",
    });

    expect(buffer.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    const pdfText = buffer.toString("latin1");
    const pageMatches = pdfText.match(/\/Type\s*\/Page\b/g) ?? [];
    expect(pageMatches.length).toBe(2);
  });
});
