import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  COMPANY_STATUS_OPTIONS,
  REPLACEMENT_CANDIDATE_REQUIRED_MESSAGE,
  SELF_REPLACEMENT_ERROR_MESSAGE,
  detectClassGroupChange,
  detectReplacementEvent,
  isReplaceCompanyStatus,
  normalizeCompanyStatus,
  validateCandidateCompanyReplacement,
} from "@/lib/candidate-company-status";
import { sectionKeyFor } from "@/components/records/form-sections";

const query = vi.hoisted(() => vi.fn());
const writeAudit = vi.hoisted(() => vi.fn(async () => undefined));

vi.mock("@/lib/db", () => ({
  pool: { query },
}));

vi.mock("@/server/audit", () => ({
  writeAudit,
}));

describe("candidate Company Status and conditional Replaced by validation", () => {
  it("exposes the exact 4 Company Status options and normalizes case", () => {
    expect(COMPANY_STATUS_OPTIONS).toEqual(["Active", "Pending", "Release", "Replace", "Replaced"]);
    expect(normalizeCompanyStatus("active")).toBe("Active");
    expect(normalizeCompanyStatus("PENDING")).toBe("Pending");
    expect(normalizeCompanyStatus(" Release ")).toBe("Release");
    expect(normalizeCompanyStatus("replace")).toBe("Replace");
    expect(normalizeCompanyStatus("replaced")).toBe("Replaced");
    expect(normalizeCompanyStatus("")).toBe("");
    expect(isReplaceCompanyStatus("Replace")).toBe(true);
    expect(isReplaceCompanyStatus("Active")).toBe(false);
  });

  it("places company_status in the Related records section", () => {
    expect(sectionKeyFor("company_status", "select")).toBe("relations");
    expect(sectionKeyFor("replaced_by_candidate_id", "select")).toBe("relations");
  });

  it("requires another valid candidate when Company Status is Replace and blocks self-replacement", () => {
    expect(
      validateCandidateCompanyReplacement({
        candidateId: 101,
        companyStatus: "Replace",
        replacedByCandidateId: "",
      }),
    ).toEqual({ ok: false, error: REPLACEMENT_CANDIDATE_REQUIRED_MESSAGE });

    expect(
      validateCandidateCompanyReplacement({
        candidateId: 101,
        companyStatus: "Replace",
        replacedByCandidateId: "101",
      }),
    ).toEqual({ ok: false, error: SELF_REPLACEMENT_ERROR_MESSAGE });

    expect(
      validateCandidateCompanyReplacement({
        candidateId: 101,
        companyStatus: "Replace",
        replacedByCandidateId: "205",
      }),
    ).toEqual({ ok: true, companyStatus: "Replace", replacedByCandidateId: 205 });
  });

  it("clears stale replacedByCandidateId whenever Company Status is not Replace", () => {
    for (const status of ["Active", "Pending", "Release", ""]) {
      expect(
        validateCandidateCompanyReplacement({
          candidateId: 101,
          companyStatus: status,
          replacedByCandidateId: "205",
        }),
      ).toEqual({
        ok: true,
        companyStatus: status || null,
        replacedByCandidateId: null,
      });
    }
  });
});

describe("class group change and candidate replacement detection & audit logging", () => {
  beforeEach(() => {
    query.mockReset();
    writeAudit.mockClear();
  });

  it("detects class group transitions and ignores unchanged values", () => {
    expect(detectClassGroupChange(1, 2)).toBe(true);
    expect(detectClassGroupChange(null, 2)).toBe(true);
    expect(detectClassGroupChange(2, null)).toBe(true);
    expect(detectClassGroupChange(2, "2")).toBe(false);
    expect(detectClassGroupChange(null, "")).toBe(false);
  });

  it("detects new or changed replacement events and avoids duplicate logs when unchanged", () => {
    expect(
      detectReplacementEvent(
        { companyStatus: "Active", replacedByCandidateId: null },
        { companyStatus: "Replace", replacedByCandidateId: 205 },
      ),
    ).toBe(true);
    expect(
      detectReplacementEvent(
        { companyStatus: "Replace", replacedByCandidateId: 205 },
        { companyStatus: "Replace", replacedByCandidateId: 206 },
      ),
    ).toBe(true);
    expect(
      detectReplacementEvent(
        { companyStatus: "Replace", replacedByCandidateId: 205 },
        { companyStatus: "Replace", replacedByCandidateId: 205 },
      ),
    ).toBe(false);
    expect(
      detectReplacementEvent(
        { companyStatus: "Replace", replacedByCandidateId: 205 },
        { companyStatus: "Active", replacedByCandidateId: null },
      ),
    ).toBe(false);
  });

  it("writes structured audit_logs entries for class group changes and candidate replacements", async () => {
    const {
      CANDIDATE_CLASS_GROUP_CHANGE_ACTION,
      CANDIDATE_REPLACEMENT_ACTION,
      recordCandidateClassGroupChange,
      recordCandidateReplacement,
    } = await import("@/server/candidate-history");

    query.mockImplementation(async (sql: unknown, params?: unknown[]) => {
      const text = String(sql);
      if (text.includes("FROM candidates")) {
        const id = Number(params?.[0]);
        if (id === 101) return { rows: [{ id: 101, code: "C-101", name: "Alice" }], rowCount: 1 };
        if (id === 205) return { rows: [{ id: 205, code: "C-205", name: "Bob" }], rowCount: 1 };
      }
      if (text.includes("FROM class_groups")) {
        const id = Number(params?.[0]);
        if (id === 1) return { rows: [{ id: 1, code: "G1", name: "Batch Alpha" }], rowCount: 1 };
        if (id === 2) return { rows: [{ id: 2, code: "G2", name: "Batch Beta" }], rowCount: 1 };
      }
      if (text.includes("FROM companiers")) return { rows: [{ name: "Acme Corp" }], rowCount: 1 };
      if (text.includes("FROM positions")) return { rows: [{ title: "Welder" }], rowCount: 1 };
      if (text.includes("FROM licenses")) return { rows: [{ id: 9, license_no: "LIC-900" }], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    });

    await recordCandidateClassGroupChange({
      candidateId: 101,
      fromClassGroupId: 1,
      toClassGroupId: 2,
      actorId: 7,
      actorName: "Admin User",
      ip: "127.0.0.1",
    });

    expect(writeAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 7,
        action: CANDIDATE_CLASS_GROUP_CHANGE_ACTION,
        entityType: "candidates",
        entityId: "101",
        metadata: expect.objectContaining({
          fromClassGroupId: 1,
          fromClassGroupLabel: "(G1) Batch Alpha",
          toClassGroupId: 2,
          toClassGroupLabel: "(G2) Batch Beta",
          actorName: "Admin User",
        }),
      }),
    );

    await recordCandidateReplacement({
      replacedCandidateId: 101,
      replacementCandidateId: 205,
      previousCompanyStatus: "Active",
      previousReplacementCandidateId: null,
      companierId: 10,
      positionId: 12,
      actorId: 7,
      actorName: "Admin User",
      ip: "127.0.0.1",
    });

    expect(writeAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 7,
        action: CANDIDATE_REPLACEMENT_ACTION,
        entityType: "candidates",
        entityId: "101",
        metadata: expect.objectContaining({
          replacedCandidateId: 101,
          replacedCandidateCode: "C-101",
          replacedCandidateName: "Alice",
          replacementCandidateId: 205,
          replacementCandidateCode: "C-205",
          replacementCandidateName: "Bob",
          companierName: "Acme Corp",
          licenseNo: "LIC-900",
          positionTitle: "Welder",
          actorName: "Admin User",
        }),
      }),
    );
  });
});
