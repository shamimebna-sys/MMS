import fs from "node:fs";
import path from "node:path";
import * as XLSX from "xlsx";
import { sanitizeSpreadsheetCell } from "@/lib/excel";
import { displayValue } from "@/lib/utils";
import type { ResourceDef } from "@/server/resources";

type PdfFontSet = {
  normal: string;
  bold: string;
  italics: string;
  bolditalics: string;
};

type PdfFactory = {
  setFonts: (fonts: Record<string, PdfFontSet>) => void;
  setLocalAccessPolicy: (callback: (filePath: string) => boolean) => void;
  setUrlAccessPolicy: (callback: (url: string) => boolean) => void;
  createPdf: (definition: Record<string, unknown>) => { getBuffer: () => Promise<Buffer> };
};

export type PdfSection =
  | { kind: "kv"; title?: string; rows: Array<{ label: string; value: string }> }
  | { kind: "table"; title?: string; columns: string[]; rows: string[][] };

export type PdfOptions = {
  subtitle?: string;
  badge?: string;
  generatedAt?: Date;
  sections?: PdfSection[];
};

export function workbookBuffer(resource: ResourceDef, rows: Array<Record<string, unknown>>): Buffer {
  const header = resource.columns.map((column) => sanitizeSpreadsheetCell(column));
  const body = rows.map((row) => resource.columns.map((column) => sanitizeSpreadsheetCell(displayValue(row[column]))));
  const sheet = XLSX.utils.aoa_to_sheet([header, ...body]);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Export");
  return XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

function fontPath(): string {
  const candidates = [
    process.env.PDF_FONT_PATH,
    path.join(/*turbopackIgnore: true*/ process.cwd(), "assets", "fonts", "Roboto-Regular.ttf"),
    path.join(/*turbopackIgnore: true*/ process.cwd(), "node_modules", "pdfmake", "fonts", "Roboto", "Roboto-Regular.ttf"),
    path.join(/*turbopackIgnore: true*/ process.cwd(), "node_modules", "pdfmake", "build", "fonts", "Roboto", "Roboto-Regular.ttf"),
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    "/usr/share/fonts/truetype/roboto/Roboto-Regular.ttf",
    process.platform === "win32" ? "C:\\Windows\\Fonts\\arial.ttf" : undefined,
  ].filter((value): value is string => Boolean(value));
  const found = candidates.map((value) => path.resolve(value)).find((value) => fs.existsSync(value));
  if (!found) {
    throw new Error(
      "PDF font file is missing. Set PDF_FONT_PATH to a readable .ttf font file or ensure pdfmake's bundled Roboto-Regular.ttf is installed.",
    );
  }
  return found;
}

function fontBundle(): { fonts: PdfFontSet; allowed: Set<string> } {
  const regular = path.resolve(fontPath());
  const dir = path.dirname(regular);
  const pick = (name: string) => {
    const candidate = path.resolve(path.join(/*turbopackIgnore: true*/ dir, name));
    return fs.existsSync(candidate) ? candidate : regular;
  };
  const fonts: PdfFontSet = {
    normal: regular,
    bold: pick("Roboto-Medium.ttf"),
    italics: pick("Roboto-Italic.ttf"),
    bolditalics: pick("Roboto-MediumItalic.ttf"),
  };
  return {
    fonts,
    allowed: new Set([fonts.normal, fonts.bold, fonts.italics, fonts.bolditalics]),
  };
}

export function formatPdfLabel(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "Field";
  if (trimmed.toLowerCase() === "id") return "ID";
  if (!trimmed.includes("_") && /[A-Z]/.test(trimmed)) return trimmed;
  return trimmed
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((word) => {
      const upper = word.toUpperCase();
      if (upper === "ID" || upper === "NO" || upper === "MP" || upper === "ARC" || upper === "CV" || upper === "BDT") {
        return upper;
      }
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(" ");
}

export function formatPdfValue(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "[]" || trimmed === "{}") return "—";
  return trimmed;
}

function formatGeneratedTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function kvSectionBlock(section: Extract<PdfSection, { kind: "kv" }>): Array<Record<string, unknown>> {
  const nodes: Array<Record<string, unknown>> = [];
  if (section.title) {
    nodes.push({
      text: section.title,
      fontSize: 11,
      bold: true,
      color: "#0F172A",
      margin: [0, 10, 0, 6],
    });
  }
  if (section.rows.length === 0) {
    nodes.push({ text: "No fields available.", fontSize: 9.5, color: "#64748B", italics: true, margin: [0, 2, 0, 8] });
    return nodes;
  }
  const body = section.rows.map((row, index) => {
    const val = formatPdfValue(row.value);
    const muted = val === "—";
    return [
      {
        text: formatPdfLabel(row.label),
        fontSize: 9.5,
        bold: true,
        color: "#334155",
        fillColor: "#F1F5F9",
      },
      {
        text: val,
        fontSize: 9.5,
        color: muted ? "#94A3B8" : "#0F172A",
        fillColor: index % 2 === 1 ? "#FAFBFC" : "#FFFFFF",
      },
    ];
  });
  nodes.push({
    margin: [0, 0, 0, 10],
    table: {
      widths: [165, "*"],
      dontBreakRows: true,
      body,
    },
    layout: {
      hLineWidth: () => 0.6,
      vLineWidth: () => 0.6,
      hLineColor: () => "#E2E8F0",
      vLineColor: () => "#E2E8F0",
      paddingTop: () => 6,
      paddingBottom: () => 6,
      paddingLeft: () => 8,
      paddingRight: () => 8,
    },
  });
  return nodes;
}

function tableSectionBlock(section: Extract<PdfSection, { kind: "table" }>): Array<Record<string, unknown>> {
  const nodes: Array<Record<string, unknown>> = [];
  if (section.title) {
    nodes.push({
      columns: [
        { text: section.title, fontSize: 11, bold: true, color: "#0F172A" },
        { text: `${section.rows.length} ${section.rows.length === 1 ? "row" : "rows"}`, fontSize: 8.5, color: "#64748B", alignment: "right" },
      ],
      margin: [0, 10, 0, 6],
    });
  }
  if (section.rows.length === 0) {
    nodes.push({ text: "No records to display.", fontSize: 9.5, color: "#64748B", italics: true, margin: [0, 2, 0, 8] });
    return nodes;
  }
  const widths = section.columns.map((_, idx) => (idx === 0 ? "*" : section.columns.length <= 2 ? "auto" : "*"));
  const headerRow = section.columns.map((col) => ({
    text: col,
    fontSize: 9,
    bold: true,
    color: "#FFFFFF",
    fillColor: "#0F172A",
  }));
  const dataRows = section.rows.map((row, rowIndex) =>
    row.map((cell) => {
      const val = formatPdfValue(cell);
      const muted = val === "—";
      return {
        text: val,
        fontSize: 9,
        color: muted ? "#94A3B8" : "#0F172A",
        fillColor: rowIndex % 2 === 1 ? "#F8FAFC" : "#FFFFFF",
      };
    }),
  );
  nodes.push({
    margin: [0, 0, 0, 10],
    table: {
      headerRows: 1,
      dontBreakRows: true,
      widths,
      body: [headerRow, ...dataRows],
    },
    layout: {
      hLineWidth: (i: number) => (i === 0 || i === 1 ? 0 : 0.5),
      vLineWidth: () => 0.5,
      hLineColor: () => "#E2E8F0",
      vLineColor: (i: number, node: { table?: { body?: unknown[][] } }) => (i === 0 || i === (node.table?.body?.[0]?.length ?? 0) ? "#0F172A" : "#E2E8F0"),
      paddingTop: () => 6,
      paddingBottom: () => 6,
      paddingLeft: () => 8,
      paddingRight: () => 8,
    },
  });
  return nodes;
}

function sectionsFromLines(lines: string[]): PdfSection[] {
  const kvRows: Array<{ label: string; value: string }> = [];
  for (const line of lines) {
    const colon = line.indexOf(":");
    if (colon > 0) {
      kvRows.push({ label: line.slice(0, colon).trim(), value: line.slice(colon + 1).trim() });
    } else if (line.trim()) {
      kvRows.push({ label: "Note", value: line.trim() });
    }
  }
  return kvRows.length ? [{ kind: "kv", title: "Details", rows: kvRows }] : [];
}

export type TicketInvoicePdfInput = {
  companyName: string;
  companyAddress: string;
  companyMobile: string;
  companyEmail: string;
  logoDataUrl?: string | null;
  signatureDataUrl?: string | null;
  invoiceNo: string;
  invoiceDate: string;
  customerId: string;
  terms: string;
  billToName: string;
  billToAddress: string;
  billToMobile: string;
  billToEmail: string;
  route: string;
  airline: string;
  pnr: string;
  flightDate: string;
  flightTime: string;
  currency: string;
  currencySymbol: string;
  lines: Array<{ sl: number; description: string; qty: string; unitPrice: string; amount: string }>;
  subtotal: string;
  taxRate: string;
  taxAmount: string;
  total: string;
  bank1: {
    accountNo: string;
    accountName: string;
    branchName: string;
    bankName: string;
    swiftNo: string;
    ibanNo: string;
  };
  bank2: {
    accountNo: string;
    accountName: string;
    branchName: string;
    bankName: string;
    swiftNo: string;
    ibanNo: string;
  };
};

export async function ticketInvoicePdfBuffer(input: TicketInvoicePdfInput): Promise<Buffer> {
  const { fonts, allowed } = fontBundle();
  const pdfMake = (await import("pdfmake")).default as unknown as PdfFactory;
  pdfMake.setFonts({ Roboto: fonts });
  pdfMake.setLocalAccessPolicy((candidate) => allowed.has(path.resolve(candidate)));
  pdfMake.setUrlAccessPolicy(() => false);

  const NAVY = "#162144";
  const TITLE_BLUE = "#0d4a7b";
  const sym = input.currencySymbol;

  const headerCols: Array<Record<string, unknown>> = [];
  if (input.logoDataUrl) {
    headerCols.push({ image: input.logoDataUrl, fit: [82, 62], width: 92 });
  }
  headerCols.push({
    width: "*",
    text: input.companyName,
    fontSize: 17,
    bold: true,
    color: TITLE_BLUE,
    margin: [2, 18, 0, 0],
  });
  headerCols.push({
    width: "auto",
    text: "INVOICE",
    fontSize: 25,
    color: TITLE_BLUE,
    alignment: "right",
    margin: [0, 12, 0, 0],
  });

  const billToLines: Array<Record<string, unknown>> = [
    { text: input.billToName || "—", fontSize: 9.5, color: "#000000", margin: [0, 4, 0, 1] },
  ];
  if (input.billToAddress) billToLines.push({ text: input.billToAddress, fontSize: 9, color: "#000000", margin: [0, 0, 0, 1] });
  if (input.billToMobile) billToLines.push({ text: input.billToMobile, fontSize: 9, color: "#000000", margin: [0, 0, 0, 1] });
  if (input.billToEmail) billToLines.push({ text: input.billToEmail, fontSize: 9, color: "#000000" });

  const itemHeader = [
    { text: "SL No.", fontSize: 9, bold: true, color: "#FFFFFF", fillColor: NAVY },
    { text: "DESCRIPTION", fontSize: 9, bold: true, color: "#FFFFFF", fillColor: NAVY },
    { text: "QTY", fontSize: 9, bold: true, color: "#FFFFFF", fillColor: NAVY, alignment: "right" },
    { text: `UNIT PRICE (${sym})`, fontSize: 9, bold: true, color: "#FFFFFF", fillColor: NAVY, alignment: "right" },
    { text: `AMOUNT (${sym})`, fontSize: 9, bold: true, color: "#FFFFFF", fillColor: NAVY, alignment: "right" },
  ];

  const itemBody =
    input.lines.length > 0
      ? input.lines.map((line) => [
          { text: `${line.sl}.`, fontSize: 9, color: "#000000" },
          { text: line.description || "Air Ticket", fontSize: 9, color: "#000000" },
          { text: line.qty || "1", fontSize: 9, color: "#000000", alignment: "right" },
          { text: line.unitPrice, fontSize: 9, color: "#000000", alignment: "right" },
          { text: line.amount, fontSize: 9, color: "#000000", alignment: "right" },
        ])
      : [[{ text: "No line items recorded.", colSpan: 5, fontSize: 9, color: "#64748B", alignment: "center" }, {}, {}, {}, {}]];

  const content: Array<Record<string, unknown>> = [
    { columns: headerCols, columnGap: 10, margin: [0, 0, 0, 12] },
    {
      stack: [
        { text: input.companyAddress, fontSize: 9.5, bold: true },
        { text: `Mobile: ${input.companyMobile}`, fontSize: 9.5, bold: true },
        { text: `Email: ${input.companyEmail}`, fontSize: 9.5, bold: true },
      ],
      margin: [0, 0, 0, 14],
    },
    {
      columns: [
        {
          width: "44%",
          stack: [
            {
              table: {
                widths: ["*"],
                body: [[{ text: "BILL TO", fontSize: 9, bold: true, color: "#FFFFFF", fillColor: NAVY, margin: [4, 2, 4, 2] }]],
              },
              layout: "noBorders",
            },
            ...billToLines,
          ],
        },
        { width: "22%", text: "" },
        {
          width: "34%",
          stack: [
            { text: [{ text: "DATE: ", bold: true }, input.invoiceDate], fontSize: 9.5, margin: [0, 10, 0, 3] },
            { text: [{ text: "INVOICE: ", bold: true }, input.invoiceNo], fontSize: 9.5, margin: [0, 0, 0, 3] },
            { text: [{ text: "CUSTOMER ID: ", bold: true }, input.customerId], fontSize: 9.5, margin: [0, 0, 0, 3] },
            { text: [{ text: "TERMS: ", bold: true }, input.terms], fontSize: 9.5 },
          ],
        },
      ],
      margin: [0, 0, 0, 14],
    },
    {
      table: {
        widths: ["36%", "42%", "22%"],
        body: [
          [
            { text: `Route: ${input.route}`, fontSize: 9.5, bold: true },
            { text: `Airlines Name: ${input.airline}`, fontSize: 9.5, bold: true },
            { text: `PNR: ${input.pnr}`, fontSize: 9.5, bold: true },
          ],
          [
            { text: `Flight Date: ${input.flightDate}`, fontSize: 9.5, bold: true },
            { text: `Flight Time: ${input.flightTime}`, fontSize: 9.5, bold: true },
            { text: `Currency: ${input.currency}`, fontSize: 9.5, bold: true },
          ],
        ],
      },
      layout: "noBorders",
      margin: [0, 0, 0, 8],
    },
    {
      table: {
        headerRows: 1,
        dontBreakRows: true,
        widths: [42, "*", 38, 86, 78],
        body: [itemHeader, ...itemBody],
      },
      layout: {
        hLineWidth: () => 0.7,
        vLineWidth: () => 0.7,
        hLineColor: (i: number) => (i <= 1 ? NAVY : "#000000"),
        vLineColor: () => "#000000",
        paddingTop: () => 4,
        paddingBottom: () => 4,
        paddingLeft: () => 6,
        paddingRight: () => 6,
      },
      margin: [0, 0, 0, 18],
    },
    {
      columns: [
        {
          width: "34%",
          stack: [
            { text: "Payment Methods: 1", fontSize: 10.5, bold: true, margin: [0, 0, 0, 3] },
            { text: `Account Number: ${input.bank1.accountNo}`, fontSize: 8.5 },
            { text: `Account Name: ${input.bank1.accountName}`, fontSize: 8.5 },
            { text: `Branch Name: ${input.bank1.branchName}`, fontSize: 8.5 },
            { text: `Bank Name: ${input.bank1.bankName}`, fontSize: 8.5 },
            { text: `Swift No: ${input.bank1.swiftNo}`, fontSize: 8.5 },
            { text: `IBAN No: ${input.bank1.ibanNo}`, fontSize: 8.5 },
          ],
        },
        {
          width: "33%",
          stack: [
            { text: "Payment Methods 2:", fontSize: 10.5, bold: true, margin: [0, 0, 0, 3] },
            { text: `Account Number: ${input.bank2.accountNo}`, fontSize: 8.5 },
            { text: `Account Name: ${input.bank2.accountName}`, fontSize: 8.5 },
            { text: `Branch Name: ${input.bank2.branchName}`, fontSize: 8.5 },
            { text: `Bank Name: ${input.bank2.bankName}`, fontSize: 8.5 },
            { text: `Swift No: ${input.bank2.swiftNo}`, fontSize: 8.5 },
            { text: `IBAN No: ${input.bank2.ibanNo}`, fontSize: 8.5 },
          ],
        },
        {
          width: "33%",
          stack: [
            {
              margin: [0, 10, 0, 4],
              table: {
                widths: ["*", "auto"],
                body: [
                  [
                    { text: "SUBTOTAL", fontSize: 9.5 },
                    { text: `${sym} ${input.subtotal}`, fontSize: 9.5, alignment: "right" },
                  ],
                  [
                    { text: "TAX RATE", fontSize: 9.5 },
                    { text: `${input.taxRate}%`, fontSize: 9.5, alignment: "right" },
                  ],
                  [
                    { text: "TAX", fontSize: 9.5 },
                    { text: `${sym} ${input.taxAmount}`, fontSize: 9.5, alignment: "right" },
                  ],
                ],
              },
              layout: "noBorders",
            },
            {
              table: {
                widths: ["*", "auto"],
                body: [
                  [
                    { text: "TOTAL", fontSize: 14, bold: true, color: "#FFFFFF", fillColor: NAVY, margin: [6, 4, 4, 4] },
                    { text: `${sym} ${input.total}`, fontSize: 14, bold: true, color: "#FFFFFF", fillColor: NAVY, alignment: "right", margin: [4, 4, 6, 4] },
                  ],
                ],
              },
              layout: "noBorders",
            },
          ],
        },
      ],
      columnGap: 8,
      margin: [0, 0, 0, 18],
    },
    {
      stack: [
        ...(input.signatureDataUrl ? [{ image: input.signatureDataUrl, fit: [95, 62], margin: [0, 0, 0, 4] }] : [{ text: "", margin: [0, 38, 0, 0] }]),
        { canvas: [{ type: "line", x1: 0, y1: 0, x2: 130, y2: 0, lineWidth: 0.8, lineColor: "#000000" }], margin: [0, 0, 0, 3] },
        { text: "Authorised Signature", fontSize: 9.5, color: "#000000" },
      ],
      margin: [0, 0, 0, 22],
    },
    {
      stack: [
        { text: "Thank you for your business", fontSize: 9.5, alignment: "center", margin: [0, 0, 0, 6] },
        { text: "If you have any questions about this invoice, please contact", fontSize: 9.5, alignment: "center", margin: [0, 0, 0, 6] },
        {
          text: `${input.companyName} at ${input.companyMobile} or ${input.companyEmail}`,
          fontSize: 9.5,
          bold: true,
          alignment: "center",
        },
      ],
    },
  ];

  const document = pdfMake.createPdf({
    pageSize: "A4",
    pageMargins: [34, 30, 34, 30],
    defaultStyle: { font: "Roboto", fontSize: 9.5, lineHeight: 1.25, color: "#000000" },
    content,
    info: { title: `Invoice #${input.invoiceNo}` },
  });
  return document.getBuffer();
}

export type ReceiptVoucherPdfInput = {
  companyName: string;
  companyAddress: string;
  companyMobile: string;
  companyEmail: string;
  logoDataUrl?: string | null;
  signatureDataUrl?: string | null;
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

export async function receiptVoucherPdfBuffer(input: ReceiptVoucherPdfInput): Promise<Buffer> {
  const { fonts, allowed } = fontBundle();
  const pdfMake = (await import("pdfmake")).default as unknown as PdfFactory;
  pdfMake.setFonts({ Roboto: fonts });
  pdfMake.setLocalAccessPolicy((candidate) => allowed.has(path.resolve(candidate)));
  pdfMake.setUrlAccessPolicy(() => false);

  const lowerMethod = input.paymentMethod.trim().toLowerCase();
  const isCash = lowerMethod === "cash";
  const isBank = lowerMethod.includes("bank") || lowerMethod.includes("online") || lowerMethod.includes("transfer");
  const isCheque = lowerMethod.includes("cheque") || lowerMethod.includes("check");

  const makeHeaderCols = (): Array<Record<string, unknown>> => {
    const cols: Array<Record<string, unknown>> = [];
    if (input.logoDataUrl) {
      cols.push({ image: input.logoDataUrl, fit: [82, 62], width: 92 });
    }
    cols.push({
      width: "*",
      text: input.companyName,
      fontSize: 18,
      bold: true,
      color: "#14193c",
      margin: [10, 18, 0, 0],
    });
    cols.push({
      width: 215,
      table: {
        widths: ["*"],
        body: [
          [
            {
              stack: [
                { text: input.companyAddress, fontSize: 9.5 },
                { text: `Mobile: ${input.companyMobile}`, fontSize: 9.5 },
                { text: `Email: ${input.companyEmail}`, fontSize: 9.5 },
              ],
              margin: [10, 4, 0, 4],
            },
          ],
        ],
      },
      layout: {
        hLineWidth: () => 0,
        vLineWidth: (i: number) => (i === 0 ? 0.8 : 0),
        vLineColor: () => "#64748B",
      },
    });
    return cols;
  };

  const dottedBottom = {
    hLineWidth: (i: number, node: { table?: { body?: unknown[][] } }) => (i === (node.table?.body?.length ?? 1) ? 0.6 : 0),
    vLineWidth: () => 0,
    hLineColor: () => "#475569",
    hLineStyle: () => ({ dash: { length: 2, space: 2 } }),
    paddingTop: () => 6,
    paddingBottom: () => 3,
    paddingLeft: () => 0,
    paddingRight: () => 0,
  };

  const valueCell = (val: string) => ({
    table: { widths: ["*"], body: [[{ text: val || " ", fontSize: 10, color: "#000000" }]] },
    layout: dottedBottom,
  });

  const methodLine = `${isCash ? "[X]" : "[ ]"} Cash    ${isBank ? "[X]" : "[ ]"} Online Bank Transfer    ${isCheque ? "[X]" : "[ ]"} Cheque`;

  const buildVoucherPage = (pageBreakBefore: boolean): Array<Record<string, unknown>> => [
    {
      columns: makeHeaderCols(),
      columnGap: 10,
      margin: [0, 0, 0, 20],
      ...(pageBreakBefore ? { pageBreak: "before" } : {}),
    },
    {
      columns: [
        { width: "*", text: "ΑΠΟΔΕΙΞΗ ΕΙΣΠΡΑΞΗΣ / RECEIPT VOUCHER", fontSize: 13.5, bold: true, color: "#000000" },
        {
          width: "auto",
          text: [
            { text: "Invoice No: ", bold: true },
            `${input.invoiceNo}     `,
            { text: "Recipient No: ", bold: true },
            input.receiptNo,
          ],
          fontSize: 10.5,
          alignment: "right",
        },
      ],
      margin: [0, 0, 0, 14],
    },
    {
      table: {
        widths: [135, "*", 175, 165],
        body: [
          [
            { text: "Έλαβα από\nReceived from", fontSize: 9.5, bold: true, margin: [0, 4, 4, 4] },
            { ...valueCell(input.receivedFrom), colSpan: 3 },
            {},
            {},
          ],
          [
            { text: "Το ποσό των Ευρώ\nThe sum of Euro", fontSize: 9.5, bold: true, margin: [0, 4, 4, 4] },
            { ...valueCell(`${input.amountFormatted} (${input.amountWords}.)`), colSpan: 3 },
            {},
            {},
          ],
          [
            { text: "Τρόπος Πληρωμής\nPayment Method", fontSize: 9.5, bold: true, margin: [0, 4, 4, 4] },
            valueCell(methodLine),
            { text: "Αρ. Λογαριασμού ή Αρ. Συναλλαγής\nA/C No. Or Transaction No.", fontSize: 9, bold: true, margin: [12, 4, 4, 4] },
            valueCell(input.transactionNo),
          ],
          [
            { text: "Για\nFor", fontSize: 9.5, bold: true, margin: [0, 4, 4, 4] },
            { ...valueCell(input.receivedFor || "Air Ticket"), colSpan: 3 },
            {},
            {},
          ],
          [
            { text: "Ημερομηνία\nDate", fontSize: 9.5, bold: true, margin: [0, 4, 4, 4] },
            valueCell(input.receiptDate),
            { text: "Ο λήπτης\nThe Recipient", fontSize: 9.5, bold: true, margin: [12, 4, 4, 4] },
            valueCell(input.recipient),
          ],
        ],
      },
      layout: "noBorders",
      margin: [0, 0, 0, 18],
    },
    {
      stack: [
        ...(input.signatureDataUrl ? [{ image: input.signatureDataUrl, fit: [95, 62], margin: [0, 0, 0, 4] }] : [{ text: "", margin: [0, 38, 0, 0] }]),
        { canvas: [{ type: "line", x1: 0, y1: 0, x2: 130, y2: 0, lineWidth: 0.8, lineColor: "#000000" }], margin: [0, 0, 0, 3] },
        { text: "Authorised Signature", fontSize: 9.5, color: "#000000" },
      ],
      margin: [0, 0, 0, 24],
    },
    {
      text: "THANK YOU FOR YOUR BUSINESS",
      fontSize: 10,
      bold: true,
      color: "#0d4a7b",
      alignment: "center",
    },
  ];

  const content: Array<Record<string, unknown>> = [
    ...buildVoucherPage(false),
    ...buildVoucherPage(true),
  ];

  const document = pdfMake.createPdf({
    pageSize: "A4",
    pageOrientation: "landscape",
    pageMargins: [40, 34, 40, 30],
    defaultStyle: { font: "Roboto", fontSize: 9.5, lineHeight: 1.25, color: "#000000" },
    content,
    info: { title: `Receipt Voucher #${input.receiptNo}` },
  });
  return document.getBuffer();
}

export async function pdfBuffer(title: string, lines: string[], options?: PdfOptions): Promise<Buffer> {
  const { fonts, allowed } = fontBundle();
  const pdfMake = (await import("pdfmake")).default as unknown as PdfFactory;
  pdfMake.setFonts({ Roboto: fonts });
  pdfMake.setLocalAccessPolicy((candidate) => allowed.has(path.resolve(candidate)));
  pdfMake.setUrlAccessPolicy(() => false);

  const generated = formatGeneratedTimestamp(options?.generatedAt ?? new Date());
  const sections = options?.sections ?? sectionsFromLines(lines);
  const bodyBlocks = sections.flatMap((section) =>
    section.kind === "kv" ? kvSectionBlock(section) : tableSectionBlock(section),
  );

  const headerBlock: Array<Record<string, unknown>> = [
    {
      canvas: [{ type: "rect", x: 0, y: 0, w: 523, h: 4, color: "#1E3A8A" }],
      margin: [0, 0, 0, 12],
    },
    {
      columns: [
        {
          width: "*",
          stack: [
            { text: "MANPOWER MANAGEMENT SYSTEM", fontSize: 8, bold: true, color: "#1E3A8A", characterSpacing: 0.8, margin: [0, 0, 0, 3] },
            { text: title, fontSize: 18, bold: true, color: "#0F172A", margin: [0, 0, 0, 2] },
            ...(options?.subtitle ? [{ text: options.subtitle, fontSize: 9.5, color: "#475569" }] : []),
          ],
        },
        {
          width: "auto",
          alignment: "right",
          stack: [
            ...(options?.badge
              ? [
                  {
                    table: {
                      body: [[{ text: options.badge, fontSize: 8, bold: true, color: "#1E3A8A", fillColor: "#EFF6FF" }]],
                    },
                    layout: {
                      hLineWidth: () => 0.6,
                      vLineWidth: () => 0.6,
                      hLineColor: () => "#BFDBFE",
                      vLineColor: () => "#BFDBFE",
                      paddingTop: () => 3,
                      paddingBottom: () => 3,
                      paddingLeft: () => 7,
                      paddingRight: () => 7,
                    },
                    margin: [0, 0, 0, 5],
                  },
                ]
              : []),
            { text: `Generated ${generated}`, fontSize: 8.5, color: "#64748B" },
          ],
        },
      ],
      margin: [0, 0, 0, 10],
    },
    {
      canvas: [{ type: "line", x1: 0, y1: 0, x2: 523, y2: 0, lineWidth: 0.8, lineColor: "#CBD5E1" }],
      margin: [0, 0, 0, 8],
    },
  ];

  const document = pdfMake.createPdf({
    pageSize: "A4",
    pageMargins: [36, 36, 36, 44],
    defaultStyle: { font: "Roboto", fontSize: 9.5, lineHeight: 1.25, color: "#0F172A" },
    content: [...headerBlock, ...bodyBlocks],
    footer: (currentPage: number, pageCount: number) => ({
      margin: [36, 8, 36, 0],
      stack: [
        { canvas: [{ type: "line", x1: 0, y1: 0, x2: 523, y2: 0, lineWidth: 0.5, lineColor: "#E2E8F0" }], margin: [0, 0, 0, 6] },
        {
          columns: [
            { text: "MMS Report Export", fontSize: 8, color: "#64748B" },
            { text: `Page ${currentPage} of ${pageCount}`, fontSize: 8, color: "#64748B", alignment: "right" },
          ],
        },
      ],
    }),
    info: { title },
  });
  return document.getBuffer();
}
