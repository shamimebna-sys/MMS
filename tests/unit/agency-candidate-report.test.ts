import { describe, expect, it } from "vitest";
import {
  AGENCY_CANDIDATE_FIELDS,
  buildAgencyCandidatePdfUrl,
  canAccessAgencyCandidateReport,
  formatContractPeriod,
  formatReportCell,
  parseSelectedReportFields,
  resolveEffectiveAgencyId,
} from "@/lib/agency-candidate-report";
import type { AccessUser } from "@/lib/auth/permissions";
import { findActiveGroupTitle } from "@/lib/sidebar-nav";
import { pdfBuffer } from "@/server/exports";

function makeUser(partial: Partial<AccessUser> & Pick<AccessUser, "roleName">): AccessUser {
  return {
    id: 1,
    name: "Test User",
    roleName: partial.roleName,
    permissions: [],
    agentId: partial.agentId ?? null,
    subAgentId: partial.subAgentId ?? null,
    candidateId: partial.candidateId ?? null,
    agencierId: partial.agencierId ?? null,
    companierId: partial.companierId ?? null,
    status: partial.status === undefined ? "A" : partial.status,
  };
}

describe("Agency Candidate List report permissions & scoping", () => {
  it("allows active owner, admin, sadmin, and linked Agency/Agencier users only", () => {
    expect(canAccessAgencyCandidateReport(makeUser({ roleName: "owner" }))).toBe(true);
    expect(canAccessAgencyCandidateReport(makeUser({ roleName: "admin" }))).toBe(true);
    expect(canAccessAgencyCandidateReport(makeUser({ roleName: "sadmin" }))).toBe(true);
    expect(canAccessAgencyCandidateReport(makeUser({ roleName: "Agency", agencierId: 7 }))).toBe(true);
    expect(canAccessAgencyCandidateReport(makeUser({ roleName: "Agencier", agencierId: 9 }))).toBe(true);

    expect(canAccessAgencyCandidateReport(null)).toBe(false);
    expect(canAccessAgencyCandidateReport(makeUser({ roleName: "owner", status: "I" }))).toBe(false);
    expect(canAccessAgencyCandidateReport(makeUser({ roleName: "Agency", agencierId: null }))).toBe(false);
    expect(canAccessAgencyCandidateReport(makeUser({ roleName: "Agent", agentId: 5 }))).toBe(false);
    expect(canAccessAgencyCandidateReport(makeUser({ roleName: "Candidate", candidateId: 12 }))).toBe(false);
  });

  it("locks Agency users to their own agencierId even if another agencyId is requested", () => {
    const agencyUser = makeUser({ roleName: "Agency", agencierId: 14 });
    expect(resolveEffectiveAgencyId(agencyUser, "999")).toBe(14);
    expect(resolveEffectiveAgencyId(agencyUser, null)).toBe(14);

    const ownerUser = makeUser({ roleName: "owner" });
    expect(resolveEffectiveAgencyId(ownerUser, "22")).toBe(22);
    expect(resolveEffectiveAgencyId(ownerUser, "")).toBeNull();
    expect(resolveEffectiveAgencyId(ownerUser, "-3")).toBeNull();
    expect(resolveEffectiveAgencyId(ownerUser, "abc")).toBeNull();
  });

  it("defines all 18 report fields and filters selected keys safely in canonical order", () => {
    expect(AGENCY_CANDIDATE_FIELDS).toHaveLength(18);
    expect(AGENCY_CANDIDATE_FIELDS.slice(-2).map((f) => f.label)).toEqual(["Issue Date", "Expired Date"]);
    expect(parseSelectedReportFields("expiredDate,candidateName,unknownField,agencyName,issueDate")).toEqual([
      "agencyName",
      "candidateName",
      "issueDate",
      "expiredDate",
    ]);
    expect(parseSelectedReportFields(undefined)).toEqual([]);
    expect(formatReportCell(null)).toBe("-");
    expect(formatReportCell("   ")).toBe("-");
    expect(formatReportCell("  A12345  ")).toBe("A12345");

    expect(formatContractPeriod("2026-08-28", "2028-10-31")).toBe("2 years");
    expect(formatContractPeriod("2025-07-10", "2026-07-09")).toBe("1 year");
    expect(formatContractPeriod("2026-01-01", "2026-07-01")).toBe("6 months");
    expect(formatContractPeriod(null, "2028-10-31")).toBe("-");
    expect(formatContractPeriod("2028-10-31", "2026-08-28")).toBe("-");
  });

  it("auto-expands the Reports sidebar group when on /reports/agency-candidate-list", () => {
    const groups = [
      {
        title: "Reports",
        items: [
          { href: "/records/reports", label: "Reports" },
          { href: "/reports/agency-candidate-list", label: "Agency Candidate List" },
        ],
      },
    ];
    const hrefs = ["/records/reports", "/reports/agency-candidate-list"];
    expect(findActiveGroupTitle("/reports/agency-candidate-list", groups, hrefs)).toBe("Reports");
  });

  it("builds inline PDF endpoint URLs with canonical field order and agency scoping", () => {
    expect(
      buildAgencyCandidatePdfUrl({
        agencyId: "5",
        fields: ["passportNo", "candidateName", "agencyName"],
        isScopedAgency: false,
      }),
    ).toBe("/api/exports/pdf?kind=agency-candidate-list&agencyId=5&fields=agencyName%2CcandidateName%2CpassportNo");

    expect(
      buildAgencyCandidatePdfUrl({
        agencyId: "999",
        fields: ["candidateName", "arcNo"],
        isScopedAgency: true,
      }),
    ).toBe("/api/exports/pdf?kind=agency-candidate-list&fields=candidateName%2CarcNo");
  });

  it("generates a valid landscape PDF buffer when all 18 columns are selected", async () => {
    const buffer = await pdfBuffer("Agency Candidate List", [], {
      subtitle: "Agency: (2003) ANDRIA KYRIAKOU EMPLOYMENT AGENCY",
      badge: "1 CANDIDATE",
      pageOrientation: "landscape",
      pageMargins: [18, 26, 18, 36],
      sections: [
        {
          kind: "table",
          columns: ["SL.", ...AGENCY_CANDIDATE_FIELDS.map((f) => f.label)],
          columnWeights: [0.42, ...AGENCY_CANDIDATE_FIELDS.map((f) => f.pdfWeight)],
          noWrapColumns: [true, ...AGENCY_CANDIDATE_FIELDS.map((f) => Boolean(f.pdfNoWrap))],
          rows: [
            [
              "1",
              ...AGENCY_CANDIDATE_FIELDS.map((f) => (f.key === "candidateName" ? "Md. Test Candidate" : "Sample")),
            ],
          ],
        },
      ],
    });
    expect(buffer.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(buffer.byteLength).toBeGreaterThan(1000);
  });
});
