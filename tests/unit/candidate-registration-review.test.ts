import { describe, expect, it } from "vitest";
import type { AccessUser } from "@/lib/auth/permissions";
import {
  canReviewCandidateRegistrations,
  isPendingCandidateStatus,
  parseReviewAgentId,
  parseReviewDecision,
  pendingRegistrationNotification,
} from "@/lib/candidate-registration-review";

function makeUser(overrides: Partial<AccessUser>): AccessUser {
  return {
    id: 1,
    name: "Test",
    roleName: "User",
    permissions: [],
    agentId: null,
    subAgentId: null,
    candidateId: null,
    agencierId: null,
    companierId: null,
    status: "A",
    ...overrides,
  };
}

describe("candidate registration review", () => {
  it("allows only active User, sadmin, admin, and owner to review (case-insensitive for User)", () => {
    for (const roleName of ["User", "user", " user ", "sadmin", "admin", "owner"]) {
      expect(canReviewCandidateRegistrations(makeUser({ roleName }))).toBe(true);
    }
    expect(canReviewCandidateRegistrations(makeUser({ roleName: "Agent", agentId: 5 }))).toBe(false);
    expect(canReviewCandidateRegistrations(makeUser({ roleName: "Candidate", candidateId: 9 }))).toBe(false);
    expect(canReviewCandidateRegistrations(makeUser({ roleName: "admin", status: "I" }))).toBe(false);
    expect(canReviewCandidateRegistrations(null)).toBe(false);
  });

  it("recognises the pending status", () => {
    expect(isPendingCandidateStatus("P")).toBe(true);
    expect(isPendingCandidateStatus(" p ")).toBe(true);
    expect(isPendingCandidateStatus("A")).toBe(false);
    expect(isPendingCandidateStatus(null)).toBe(false);
  });

  it("builds the notification with name, ID, and record link", () => {
    const withCode = pendingRegistrationNotification({ id: 12, name: "Rahim", code: "101004406" });
    expect(withCode.redirectUrl).toBe("/records/candidates/12");
    expect(withCode.message).toContain("Rahim");
    expect(withCode.message).toContain("101004406");
    expect(pendingRegistrationNotification({ id: 12, name: "Rahim" }).message).toContain("#12");
  });

  it("parses review form values strictly", () => {
    expect(parseReviewDecision("approve")).toBe("approve");
    expect(parseReviewDecision("reject")).toBe("reject");
    expect(parseReviewDecision("x")).toBeNull();
    expect(parseReviewAgentId("14")).toBe(14);
    expect(parseReviewAgentId("0")).toBeNull();
    expect(parseReviewAgentId("abc")).toBeNull();
  });
});
