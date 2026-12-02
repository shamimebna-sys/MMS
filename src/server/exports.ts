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
