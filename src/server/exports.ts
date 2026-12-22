import fs from "node:fs";
import path from "node:path";
import * as XLSX from "xlsx";
import { sanitizeSpreadsheetCell } from "@/lib/excel";
import { displayValue } from "@/lib/utils";
import type { CandidateCvData } from "@/server/candidate-cv";
import type { ExamResultsPageData } from "@/server/exam-results";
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
  | {
      kind: "table";
      title?: string;
      columns: string[];
      rows: string[][];
      columnWeights?: number[];
      noWrapColumns?: boolean[];
      fontSize?: number;
      cellPaddingX?: number;
      cellPaddingY?: number;
    };

export type PdfOptions = {
  subtitle?: string;
  badge?: string;
  generatedAt?: Date;
  pageOrientation?: "portrait" | "landscape";
  pageMargins?: [number, number, number, number];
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

function tableSectionBlock(
  section: Extract<PdfSection, { kind: "table" }>,
  contentWidth = 523,
): Array<Record<string, unknown>> {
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
  const colCount = section.columns.length;
  const bodyFontSize =
    section.fontSize ??
    (colCount >= 16 ? 6.1 : colCount >= 12 ? 6.8 : colCount >= 7 ? 7.5 : 8.5);
  const headerFontSize = Math.max(6, bodyFontSize);
  const padX =
    section.cellPaddingX ??
    (colCount >= 16 ? 2.2 : colCount >= 12 ? 3.2 : colCount >= 7 ? 4.5 : 8);
  const padY =
    section.cellPaddingY ??
    (colCount >= 16 ? 3.8 : colCount >= 12 ? 4.2 : colCount >= 7 ? 4.8 : 6);

  const weights =
    section.columnWeights && section.columnWeights.length === colCount
      ? section.columnWeights
      : null;
  // In pdfmake, numeric column widths exclude cell horizontal padding and vertical borders.
  const borderOverhead = (colCount + 1) * 0.5;
  const paddingOverhead = colCount * (padX * 2);
  const innerBudget = Math.max(120, contentWidth - paddingOverhead - borderOverhead);
  const widths: Array<number | string> = weights
    ? (() => {
        const totalWeight = weights.reduce((acc, w) => acc + (w > 0 ? w : 1), 0) || 1;
        return weights.map((w) => Number((((w > 0 ? w : 1) / totalWeight) * innerBudget).toFixed(2)));
      })()
    : section.columns.map((_, idx) => (idx === 0 ? "*" : colCount <= 2 ? "auto" : "*"));

  const headerRow = section.columns.map((col) => ({
    text: col,
    fontSize: headerFontSize,
    bold: true,
    color: "#FFFFFF",
    fillColor: "#1E293B",
  }));
  const dataRows = section.rows.map((row, rowIndex) =>
    row.map((cell, colIndex) => {
      const val = formatPdfValue(cell);
      const muted = val === "—";
      const noWrap = section.noWrapColumns?.[colIndex] === true;
      return {
        text: val,
        fontSize: bodyFontSize,
        lineHeight: 1.2,
        noWrap,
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
      vLineWidth: () => 0.45,
      hLineColor: () => "#E2E8F0",
      vLineColor: (i: number, node: { table?: { body?: unknown[][] } }) => (i === 0 || i === (node.table?.body?.[0]?.length ?? 0) ? "#CBD5E1" : "#E2E8F0"),
      paddingTop: () => padY,
      paddingBottom: () => padY,
      paddingLeft: () => padX,
      paddingRight: () => padX,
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

  const orientation = options?.pageOrientation ?? "portrait";
  const margins: [number, number, number, number] = options?.pageMargins ?? [36, 36, 36, 44];
  const pageWidth = orientation === "landscape" ? 841.89 : 595.28;
  const contentWidth = Math.floor(pageWidth - margins[0] - margins[2]);
  const generated = formatGeneratedTimestamp(options?.generatedAt ?? new Date());
  const sections = options?.sections ?? sectionsFromLines(lines);
  const bodyBlocks = sections.flatMap((section) =>
    section.kind === "kv" ? kvSectionBlock(section) : tableSectionBlock(section, contentWidth),
  );

  const headerBlock: Array<Record<string, unknown>> = [
    {
      canvas: [
        { type: "rect", x: 0, y: 0, w: contentWidth, h: 3, color: "#0F172A" },
        { type: "rect", x: 0, y: 3, w: Math.min(140, contentWidth), h: 1.5, color: "#C5A059" },
      ],
      margin: [0, 0, 0, 11],
    },
    {
      columns: [
        {
          width: "*",
          stack: [
            { text: "E & A AIR INTERNATIONAL · MANPOWER MANAGEMENT SYSTEM", fontSize: 7.5, bold: true, color: "#B48A3E", characterSpacing: 0.9, margin: [0, 0, 0, 3] },
            { text: title, fontSize: 17, bold: true, color: "#0F172A", margin: [0, 0, 0, 2] },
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
                      body: [[{ text: options.badge, fontSize: 8, bold: true, color: "#0F172A", fillColor: "#F8FAFC" }]],
                    },
                    layout: {
                      hLineWidth: () => 0.7,
                      vLineWidth: () => 0.7,
                      hLineColor: () => "#CBD5E1",
                      vLineColor: () => "#CBD5E1",
                      paddingTop: () => 3,
                      paddingBottom: () => 3,
                      paddingLeft: () => 8,
                      paddingRight: () => 8,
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
      canvas: [{ type: "line", x1: 0, y1: 0, x2: contentWidth, y2: 0, lineWidth: 0.75, lineColor: "#CBD5E1" }],
      margin: [0, 0, 0, 10],
    },
  ];

  const document = pdfMake.createPdf({
    pageSize: "A4",
    pageOrientation: orientation,
    pageMargins: margins,
    defaultStyle: { font: "Roboto", fontSize: 9.5, lineHeight: 1.25, color: "#0F172A" },
    content: [...headerBlock, ...bodyBlocks],
    footer: (currentPage: number, pageCount: number) => ({
      margin: [margins[0], 8, margins[2], 0],
      stack: [
        { canvas: [{ type: "line", x1: 0, y1: 0, x2: contentWidth, y2: 0, lineWidth: 0.5, lineColor: "#E2E8F0" }], margin: [0, 0, 0, 6] },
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

export async function candidateCvPdfBuffer(
  cv: CandidateCvData,
  photoDataUrl: string | null = null,
  generatedAt: Date = new Date(),
): Promise<Buffer> {
  const { fonts, allowed } = fontBundle();
  const pdfMake = (await import("pdfmake")).default as unknown as PdfFactory;
  pdfMake.setFonts({ Roboto: fonts });
  pdfMake.setLocalAccessPolicy((candidate) => allowed.has(path.resolve(candidate)));
  pdfMake.setUrlAccessPolicy(() => false);

  const generated = formatGeneratedTimestamp(generatedAt);
  const contentWidth = 531;

  const sectionHeading = (label: string) => ({
    margin: [0, 10, 0, 5] as [number, number, number, number],
    stack: [
      { text: label.toUpperCase(), fontSize: 8.5, bold: true, color: "#0F172A", characterSpacing: 0.7 },
      { canvas: [{ type: "rect", x: 0, y: 2, w: 36, h: 1.5, color: "#C5A059" }] },
    ],
  });

  const avatarBlock = photoDataUrl
    ? {
        image: photoDataUrl,
        fit: [56, 68] as [number, number],
        width: 58,
      }
    : {
        width: 56,
        table: {
          widths: [52],
          body: [
            [
              {
                text: cv.initials,
                fontSize: 16,
                bold: true,
                color: "#F8E7C1",
                fillColor: "#0F172A",
                alignment: "center",
                margin: [0, 18, 0, 18],
              },
            ],
          ],
        },
        layout: {
          hLineWidth: () => 1.2,
          vLineWidth: () => 1.2,
          hLineColor: () => "#C5A059",
          vLineColor: () => "#C5A059",
        },
      };

  const contactLine = [
    cv.mobile !== "-" ? cv.mobile : null,
    cv.email !== "-" ? cv.email : null,
    cv.nationality !== "-" ? cv.nationality : null,
  ]
    .filter(Boolean)
    .join("  ·  ");

  const headerAddress =
    cv.presentAddress !== "-"
      ? cv.presentAddress
      : cv.permanentAddress !== "-"
        ? cv.permanentAddress
        : "";

  const headerBlock: Array<Record<string, unknown>> = [
    {
      canvas: [
        { type: "rect", x: 0, y: 0, w: contentWidth, h: 3.5, color: "#0F172A" },
        { type: "rect", x: 0, y: 3.5, w: 140, h: 1.5, color: "#C5A059" },
      ],
      margin: [0, 0, 0, 10],
    },
    {
      columns: [
        avatarBlock,
        {
          width: "*",
          margin: [10, 0, 8, 0],
          stack: [
            { text: "E & A AIR INTERNATIONAL · CANDIDATE CURRICULUM VITAE", fontSize: 7.5, bold: true, color: "#B48A3E", characterSpacing: 0.8, margin: [0, 0, 0, 2] },
            { text: cv.name, fontSize: 16, bold: true, color: "#0F172A", margin: [0, 0, 0, 2] },
            ...(cv.position !== "-" ? [{ text: cv.position, fontSize: 10, bold: true, color: "#334155", margin: [0, 0, 0, 3] }] : []),
            ...(contactLine ? [{ text: contactLine, fontSize: 8.5, color: "#475569", margin: [0, 0, 0, 2] }] : []),
            ...(headerAddress ? [{ text: headerAddress, fontSize: 8.2, color: "#64748B" }] : []),
          ],
        },
        {
          width: 155,
          table: {
            widths: ["*"],
            body: [
              [
                {
                  stack: [
                    { text: "CANDIDATE ID / SERIAL", fontSize: 6.8, bold: true, color: "#64748B", characterSpacing: 0.5 },
                    { text: `${cv.id} · ${cv.code}`, fontSize: 9, bold: true, color: "#0F172A", margin: [0, 1, 0, 5] },
                    { text: "AGENCY", fontSize: 6.8, bold: true, color: "#64748B", characterSpacing: 0.5 },
                    { text: cv.agency, fontSize: 8.2, bold: true, color: "#0F172A", margin: [0, 1, 0, 0] },
                  ],
                  fillColor: "#F8FAFC",
                },
              ],
            ],
          },
          layout: {
            hLineWidth: () => 0.7,
            vLineWidth: () => 0.7,
            hLineColor: () => "#CBD5E1",
            vLineColor: () => "#CBD5E1",
            paddingTop: () => 6,
            paddingBottom: () => 6,
            paddingLeft: () => 8,
            paddingRight: () => 8,
          },
        },
      ],
      margin: [0, 0, 0, 8],
    },
    {
      canvas: [{ type: "line", x1: 0, y1: 0, x2: contentWidth, y2: 0, lineWidth: 0.75, lineColor: "#CBD5E1" }],
      margin: [0, 0, 0, 4],
    },
  ];

  const kvPairRow = (l1: string, v1: string, l2: string, v2: string) => [
    { text: l1, fontSize: 7.8, bold: true, color: "#475569", fillColor: "#F8FAFC" },
    { text: formatPdfValue(v1), fontSize: 8.3, color: "#0F172A" },
    { text: l2, fontSize: 7.8, bold: true, color: "#475569", fillColor: "#F8FAFC" },
    { text: formatPdfValue(v2), fontSize: 8.3, color: "#0F172A" },
  ];

  const gridLayout = {
    hLineWidth: () => 0.5,
    vLineWidth: () => 0.5,
    hLineColor: () => "#E2E8F0",
    vLineColor: () => "#E2E8F0",
    paddingTop: () => 4,
    paddingBottom: () => 4,
    paddingLeft: () => 7,
    paddingRight: () => 7,
  };

  const personalSection = [
    sectionHeading("Personal Information & Summary"),
    {
      table: {
        widths: [96, "*", 96, "*"],
        body: [
          kvPairRow("Date of Birth", cv.dob, "Gender", cv.gender),
          kvPairRow("Father's Name", cv.fatherName, "Mother's Name", cv.motherName),
          kvPairRow("Nationality", cv.nationality, "Marital Status", cv.maritalStatus),
          kvPairRow("Blood Group", cv.bloodGroup, "Height / Weight", `${cv.height} / ${cv.weight}`),
          kvPairRow("Abroad Experience", cv.abroadExperience, "Local Experience", cv.localExperience),
          kvPairRow("Present Address", cv.presentAddress, "Permanent Address", cv.permanentAddress),
          kvPairRow("Languages", cv.languages, "Class Group", cv.classGroup),
          kvPairRow("Education", cv.educationSummary, "Work Experience", cv.experienceSummary),
          kvPairRow("Skills & Trade", cv.skills, "Position / Trade", cv.position),
        ],
      },
      layout: gridLayout,
    },
    ...(cv.aboutMe
      ? [
          {
            margin: [0, 6, 0, 0] as [number, number, number, number],
            table: {
              widths: ["*"],
              body: [
                [
                  {
                    stack: [
                      { text: "ABOUT ME / PROFILE NOTES", fontSize: 7.5, bold: true, color: "#475569", margin: [0, 0, 0, 2] },
                      { text: cv.aboutMe, fontSize: 8.4, color: "#0F172A", lineHeight: 1.25 },
                    ],
                    fillColor: "#F8FAFC",
                  },
                ],
              ],
            },
            layout: gridLayout,
          },
        ]
      : []),
  ];

  const passportSection = [
    sectionHeading("Passport & Identity Details"),
    {
      table: {
        widths: [96, "*", 96, "*"],
        body: [
          kvPairRow("Passport No", cv.passportNo, "Registration Serial No", cv.code),
          kvPairRow("Passport Issue Date", cv.passportIssueDate, "Passport Expiry Date", cv.passportExpireDate),
          kvPairRow("NID / National ID", cv.nid, "BID No", cv.bid),
          kvPairRow("Passport Stamp File", cv.stampOnFile, "Mobile / Email", `${cv.mobile} · ${cv.email}`),
        ],
      },
      layout: gridLayout,
    },
  ];

  const policeMedicalSection =
    cv.policeClearance || cv.medical
      ? [
          sectionHeading("Police Clearance & Medical Details"),
          {
            table: {
              widths: [96, "*", 96, "*"],
              body: [
                ...(cv.policeClearance
                  ? [
                      kvPairRow("Police Authority", cv.policeClearance.authority, "Police Country", cv.policeClearance.country),
                      kvPairRow("Police Issue Date", cv.policeClearance.issueDate, "Police Expiry Date", cv.policeClearance.expireDate),
                      kvPairRow("Police Status", cv.policeClearance.status, "Medical Status", cv.medical?.status ?? "-"),
                    ]
                  : []),
                ...(cv.medical
                  ? [
                      kvPairRow("Medical Country", cv.medical.country, "Medical Issue Date", cv.medical.issueDate),
                      kvPairRow("Medical Expiry Date", cv.medical.expireDate, "Medical Status", cv.medical.status),
                    ]
                  : []),
              ],
            },
            layout: gridLayout,
          },
        ]
      : [];

  const recipeVisaSection =
    cv.immigrationRecipe || cv.visa
      ? [
          sectionHeading("Immigration Recipe & Visa Immigration Details"),
          {
            table: {
              widths: [96, "*", 96, "*"],
              body: [
                ...(cv.immigrationRecipe
                  ? [
                      kvPairRow("Recipe Issue Type", cv.immigrationRecipe.issueType, "Recipe Status", cv.immigrationRecipe.status),
                      kvPairRow("Recipe Issue Date", cv.immigrationRecipe.issueDate, "Recipe Expiry Date", cv.immigrationRecipe.expireDate),
                      kvPairRow("Recipe Document No", cv.immigrationRecipe.documentNo, "Recipe Remarks", cv.immigrationRecipe.remarks),
                    ]
                  : []),
                ...(cv.visa
                  ? [
                      kvPairRow("Visa / MP No", cv.visa.mpNo, "Visa Status", cv.visa.status),
                      kvPairRow("Visa Issue Date", cv.visa.issueDate, "Visa Expiry Date", cv.visa.expireDate),
                    ]
                  : []),
              ],
            },
            layout: gridLayout,
          },
        ]
      : [];

  const employerSection = cv.employer
    ? [
        sectionHeading("Employer, Company & License Details"),
        {
          table: {
            widths: [96, "*", 96, "*"],
            body: [
              kvPairRow("Company Name", cv.employer.companyName, "Company Type", cv.employer.companyType),
              kvPairRow("Contact Type", cv.employer.contactType, "Company Phone", cv.employer.companyPhone),
              kvPairRow("Company Address", cv.employer.companyAddress, "License No", cv.employer.licenseNo),
              kvPairRow("A.M.E", cv.employer.ame, "Individual ID No", cv.employer.idNo),
              kvPairRow("Liability Expiry Date", cv.employer.employerLiabilityExpireDate, "Assigned Agency", cv.agency),
            ],
          },
          layout: gridLayout,
        },
      ]
    : [];

  const deploymentSection = cv.deployment
    ? [
        sectionHeading("Contract, Manpower, BMET, Flight & ARC Details"),
        {
          table: {
            widths: [96, "*", 96, "*"],
            body: [
              kvPairRow("Type of Contact", cv.deployment.typeOfContact, "Contact Period", cv.deployment.contactPeriod),
              kvPairRow("Contract Issue Date", cv.deployment.contractIssueDate, "Contract Expiry Date", cv.deployment.contractExpireDate),
              kvPairRow("MP No", cv.deployment.mpNo, "BMET Training", cv.deployment.bmetTrainingDates),
              kvPairRow("BMET Status", cv.deployment.bmetStatus, "Flight Airline", cv.deployment.flightAirline),
              kvPairRow("Flight Date & Time", cv.deployment.flightDateTime, "ARC No", cv.deployment.arcNo),
              kvPairRow("ARC Issue Date", cv.deployment.arcIssueDate, "ARC Expiry Date", cv.deployment.arcExpireDate),
              kvPairRow("ARC Status", cv.deployment.arcStatus, "Payment Status", cv.deployment.paymentSummary),
            ],
          },
          layout: gridLayout,
        },
      ]
    : [];

  const documentsSection =
    cv.documents.length > 0
      ? [
          sectionHeading("Attached Documents Summary"),
          {
            table: {
              headerRows: 1,
              dontBreakRows: true,
              widths: [24, "*", 82, 66, 66, 110],
              body: [
                [
                  { text: "SL.", fontSize: 7.8, bold: true, color: "#FFFFFF", fillColor: "#1E293B", alignment: "center" },
                  { text: "DOCUMENT TITLE", fontSize: 7.8, bold: true, color: "#FFFFFF", fillColor: "#1E293B" },
                  { text: "DOCUMENT NO", fontSize: 7.8, bold: true, color: "#FFFFFF", fillColor: "#1E293B" },
                  { text: "ISSUE DATE", fontSize: 7.8, bold: true, color: "#FFFFFF", fillColor: "#1E293B" },
                  { text: "EXPIRY DATE", fontSize: 7.8, bold: true, color: "#FFFFFF", fillColor: "#1E293B" },
                  { text: "REMARKS", fontSize: 7.8, bold: true, color: "#FFFFFF", fillColor: "#1E293B" },
                ],
                ...cv.documents.map((doc, idx) => {
                  const fillColor = idx % 2 === 1 ? "#F8FAFC" : "#FFFFFF";
                  return [
                    { text: String(idx + 1), fontSize: 7.8, color: "#64748B", alignment: "center", fillColor },
                    { text: doc.title, fontSize: 7.8, bold: true, color: "#0F172A", fillColor },
                    { text: doc.documentNo, fontSize: 7.8, color: "#0F172A", fillColor },
                    { text: doc.issueDate, fontSize: 7.8, color: "#0F172A", fillColor, noWrap: true },
                    { text: doc.expireDate, fontSize: 7.8, color: "#0F172A", fillColor, noWrap: true },
                    { text: doc.remarks, fontSize: 7.8, color: "#475569", fillColor },
                  ];
                }),
              ],
            },
            layout: gridLayout,
          },
        ]
      : [];

  const document = pdfMake.createPdf({
    pageSize: "A4",
    pageOrientation: "portrait",
    pageMargins: [32, 28, 32, 38],
    defaultStyle: { font: "Roboto", fontSize: 9, lineHeight: 1.2, color: "#0F172A" },
    content: [
      ...headerBlock,
      ...personalSection,
      ...passportSection,
      ...policeMedicalSection,
      ...recipeVisaSection,
      ...employerSection,
      ...deploymentSection,
      ...documentsSection,
    ],
    footer: (currentPage: number, pageCount: number) => ({
      margin: [32, 8, 32, 0],
      stack: [
        { canvas: [{ type: "line", x1: 0, y1: 0, x2: contentWidth, y2: 0, lineWidth: 0.5, lineColor: "#E2E8F0" }], margin: [0, 0, 0, 5] },
        {
          columns: [
            { text: `E & A Air International · Candidate CV Export · Generated ${generated}`, fontSize: 7.5, color: "#64748B" },
            { text: `Page ${currentPage} of ${pageCount}`, fontSize: 7.5, color: "#64748B", alignment: "right" },
          ],
        },
      ],
    }),
    info: { title: `${cv.name} - Candidate CV` },
  });
  return document.getBuffer();
}

function wrapLongUrlForPdf(raw: string): string {
  const clean = raw.trim();
  if (!clean) return "—";
  // Insert zero-width spaces after URL separators and inside long unbroken tokens so pdfmake wraps cleanly.
  return clean
    .replace(/([/?&=_-])/g, "$1\u200B")
    .replace(/([^\s\u200B]{40})(?=[^\s\u200B])/g, "$1\u200B");
}

export async function examResultSheetPdfBuffer(
  data: ExamResultsPageData,
  generatedAt: Date = new Date(),
): Promise<Buffer> {
  const { fonts, allowed } = fontBundle();
  const pdfMake = (await import("pdfmake")).default as unknown as PdfFactory;
  pdfMake.setFonts({ Roboto: fonts });
  pdfMake.setLocalAccessPolicy((candidate) => allowed.has(path.resolve(candidate)));
  pdfMake.setUrlAccessPolicy(() => false);

  const margins: [number, number, number, number] = [32, 28, 32, 38];
  const contentWidth = Math.floor(595.28 - margins[0] - margins[2]);
  const generated = formatGeneratedTimestamp(generatedAt);

  const headerBlock: Array<Record<string, unknown>> = [
    {
      canvas: [
        { type: "rect", x: 0, y: 0, w: contentWidth, h: 3.5, color: "#0F172A" },
        { type: "rect", x: 0, y: 3.5, w: contentWidth, h: 1.5, color: "#C5A059" },
      ],
      margin: [0, 0, 0, 10],
    },
    {
      columns: [
        {
          width: "*",
          stack: [
            {
              text: "E & A AIR INTERNATIONAL · MANPOWER MANAGEMENT SYSTEM",
              fontSize: 7.5,
              bold: true,
              color: "#B48A3E",
              characterSpacing: 0.9,
              margin: [0, 0, 0, 3],
            },
            {
              text: "Exam Result Sheet",
              fontSize: 17,
              bold: true,
              color: "#0F172A",
              margin: [0, 0, 0, 2],
            },
            {
              text: data.exam.name,
              fontSize: 10,
              bold: true,
              color: "#334155",
            },
          ],
        },
        {
          width: "auto",
          alignment: "right",
          stack: [
            {
              table: {
                body: [[{ text: `EXAM #${data.exam.id}`, fontSize: 8, bold: true, color: "#0F172A", fillColor: "#F8FAFC" }]],
              },
              layout: {
                hLineWidth: () => 0.7,
                vLineWidth: () => 0.7,
                hLineColor: () => "#CBD5E1",
                vLineColor: () => "#CBD5E1",
                paddingTop: () => 3,
                paddingBottom: () => 3,
                paddingLeft: () => 8,
                paddingRight: () => 8,
              },
              margin: [0, 0, 0, 5],
            },
            { text: `Generated ${generated}`, fontSize: 8, color: "#64748B" },
          ],
        },
      ],
      margin: [0, 0, 0, 10],
    },
    {
      canvas: [{ type: "line", x1: 0, y1: 0, x2: contentWidth, y2: 0, lineWidth: 0.75, lineColor: "#CBD5E1" }],
      margin: [0, 0, 0, 10],
    },
  ];

  const examDetailRows: Array<[string, string]> = [
    ["Name", data.exam.name || "—"],
    ["Group", data.exam.groupLabel || "—"],
    ["Exam Date Time", data.exam.examDateTime || "—"],
    ["Exam Link", wrapLongUrlForPdf(data.exam.examLink)],
    ["Remarks", data.exam.remarks || "—"],
  ];

  const examDetailsSection: Array<Record<string, unknown>> = [
    {
      text: "Exam Details",
      fontSize: 10.5,
      bold: true,
      color: "#0F172A",
      margin: [0, 0, 0, 5],
    },
    {
      margin: [0, 0, 0, 12],
      table: {
        widths: [108, "*"],
        dontBreakRows: true,
        body: examDetailRows.map(([label, value], idx) => {
          const muted = value === "—";
          return [
            {
              text: label,
              fontSize: 8.5,
              bold: true,
              color: "#334155",
              fillColor: "#F1F5F9",
            },
            {
              text: value,
              fontSize: 8.5,
              color: muted ? "#94A3B8" : "#0F172A",
              fillColor: idx % 2 === 1 ? "#FAFBFC" : "#FFFFFF",
            },
          ];
        }),
      },
      layout: {
        hLineWidth: () => 0.6,
        vLineWidth: () => 0.6,
        hLineColor: () => "#E2E8F0",
        vLineColor: () => "#E2E8F0",
        paddingTop: () => 5,
        paddingBottom: () => 5,
        paddingLeft: () => 8,
        paddingRight: () => 8,
      },
    },
  ];

  const columns = ["Candidate", "Abroad Ex", "Local Ex", "BL", "Skill", "English", "Result", "Group"];
  const weights = [34, 8.5, 8.5, 6.5, 7, 8.5, 9, 18];
  const padX = 4.5;
  const padY = 4.5;
  const borderOverhead = (columns.length + 1) * 0.45;
  const paddingOverhead = columns.length * (padX * 2);
  const innerBudget = Math.max(120, contentWidth - paddingOverhead - borderOverhead);
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);
  const colWidths = weights.map((w) => Number(((w / totalWeight) * innerBudget).toFixed(2)));

  const resultHeaderRow = columns.map((col, idx) => ({
    text: col,
    fontSize: 7.8,
    bold: true,
    color: "#FFFFFF",
    fillColor: "#0F172A",
    alignment: idx >= 1 && idx <= 6 ? "center" : "left",
  }));

  const resultBodyRows = data.rows.map((r, rowIdx) => {
    const candidateText = r.passportNo ? `${r.candidateName} (${r.passportNo})` : r.candidateName;
    const score = (n: number | null) => (n != null ? String(n) : "—");
    const resText = r.result || "—";
    const resUpper = resText.toUpperCase();
    const resColor =
      resUpper === "PASS" || resUpper === "P"
        ? "#047857"
        : resUpper === "FAIL" || resUpper === "F"
          ? "#B91C1C"
          : resText === "—"
            ? "#94A3B8"
            : "#0F172A";
    const cells = [
      candidateText,
      score(r.abroadEx),
      score(r.localEx),
      score(r.bl),
      score(r.skill),
      score(r.english),
      resText,
      r.groupName || "—",
    ];
    const fill = rowIdx % 2 === 1 ? "#F8FAFC" : "#FFFFFF";
    return cells.map((text, colIdx) => ({
      text,
      fontSize: 7.8,
      lineHeight: 1.2,
      bold: colIdx === 6 && resText !== "—",
      alignment: colIdx >= 1 && colIdx <= 6 ? "center" : "left",
      color: colIdx === 6 ? resColor : text === "—" ? "#94A3B8" : "#0F172A",
      fillColor: fill,
    }));
  });

  const resultSheetSection: Array<Record<string, unknown>> = [
    {
      columns: [
        { text: "Result Sheet", fontSize: 10.5, bold: true, color: "#0F172A" },
        {
          text: `${data.rows.length} ${data.rows.length === 1 ? "candidate" : "candidates"}`,
          fontSize: 8.5,
          color: "#64748B",
          alignment: "right",
        },
      ],
      margin: [0, 0, 0, 6],
    },
    ...(data.rows.length === 0
      ? [{ text: "No exam result records to display.", fontSize: 9, color: "#64748B", italics: true }]
      : [
          {
            table: {
              headerRows: 1,
              dontBreakRows: true,
              widths: colWidths,
              body: [resultHeaderRow, ...resultBodyRows],
            },
            layout: {
              hLineWidth: (i: number) => (i === 0 || i === 1 ? 0 : 0.5),
              vLineWidth: () => 0.45,
              hLineColor: () => "#E2E8F0",
              vLineColor: (i: number, node: { table?: { body?: unknown[][] } }) =>
                i === 0 || i === (node.table?.body?.[0]?.length ?? 0) ? "#CBD5E1" : "#E2E8F0",
              paddingTop: () => padY,
              paddingBottom: () => padY,
              paddingLeft: () => padX,
              paddingRight: () => padX,
            },
          },
        ]),
  ];

  const document = pdfMake.createPdf({
    pageSize: "A4",
    pageOrientation: "portrait",
    pageMargins: margins,
    defaultStyle: { font: "Roboto", fontSize: 8.5, lineHeight: 1.2, color: "#0F172A" },
    content: [...headerBlock, ...examDetailsSection, ...resultSheetSection],
    footer: (currentPage: number, pageCount: number) => ({
      margin: [margins[0], 8, margins[2], 0],
      stack: [
        {
          canvas: [{ type: "line", x1: 0, y1: 0, x2: contentWidth, y2: 0, lineWidth: 0.5, lineColor: "#E2E8F0" }],
          margin: [0, 0, 0, 5],
        },
        {
          columns: [
            { text: `E & A Air International · Exam Result Sheet · ${data.exam.name}`, fontSize: 7.5, color: "#64748B" },
            { text: `Page ${currentPage} of ${pageCount}`, fontSize: 7.5, color: "#64748B", alignment: "right" },
          ],
        },
      ],
    }),
    info: { title: `Exam Result Sheet - ${data.exam.name}` },
  });
  return document.getBuffer();
}
