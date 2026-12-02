import { describe, expect, it } from "vitest";
import { formatPdfLabel, formatPdfValue, pdfBuffer } from "@/server/exports";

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
});
