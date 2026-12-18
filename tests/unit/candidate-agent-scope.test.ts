import { describe, expect, it } from "vitest";
import {
  buildAgentSwitchHref,
  canAccessAgentCandidatePdf,
  canViewAgentWiseCandidates,
  resolveEffectiveAgentFilter,
  resolveEffectiveAgentIdForPdf,
} from "@/lib/candidate-agent-scope";
import type { AccessUser } from "@/lib/auth/permissions";

function makeUser(overrides: Partial<AccessUser>): AccessUser {
  return {
    id: 1,
    name: "Test User",
    roleName: "Agent",
    permissions: [],
    agentId: 10,
    subAgentId: null,
    candidateId: null,
    agencierId: null,
    companierId: null,
    status: "A",
    ...overrides,
  };
}

describe("candidate agent-wise scope", () => {
  it("allows agent-wise switching only for active owner, admin, and sadmin", () => {
    expect(canViewAgentWiseCandidates(makeUser({ roleName: "owner" }))).toBe(true);
    expect(canViewAgentWiseCandidates(makeUser({ roleName: "admin" }))).toBe(true);
    expect(canViewAgentWiseCandidates(makeUser({ roleName: "sadmin" }))).toBe(true);
    expect(canViewAgentWiseCandidates(makeUser({ roleName: "owner", status: "I" }))).toBe(false);
    expect(canViewAgentWiseCandidates(makeUser({ roleName: "Agent", agentId: 12 }))).toBe(false);
    expect(canViewAgentWiseCandidates(makeUser({ roleName: "Agency", agencierId: 5 }))).toBe(false);
    expect(canViewAgentWiseCandidates(null)).toBe(false);
  });

  it("blocks spoofed agent query params for Agent and non-privileged users", () => {
    const agentUser = makeUser({ roleName: "Agent", agentId: 12 });
    const agencyUser = makeUser({ roleName: "Agency", agencierId: 4 });
    const ownerUser = makeUser({ roleName: "owner", agentId: null });

    expect(resolveEffectiveAgentFilter(agentUser, "99")).toBe("");
    expect(resolveEffectiveAgentFilter(agencyUser, "99")).toBe("");
    expect(resolveEffectiveAgentFilter(ownerUser, "99")).toBe("99");
    expect(resolveEffectiveAgentFilter(ownerUser, " 42 ")).toBe("42");
    expect(resolveEffectiveAgentFilter(ownerUser, "abc")).toBe("");
  });

  it("builds agent switch href preserving active filters and resetting page", () => {
    const base = {
      q: "rahim",
      field: "passport_no",
      group: "7",
      agent: "12",
      agency: "3",
      company: "9",
      position: "4",
      page: 5,
    };

    expect(buildAgentSwitchHref(base, "18")).toBe(
      "/records/candidates?q=rahim&field=passport_no&group=7&agent=18&agency=3&company=9&position=4",
    );
    expect(buildAgentSwitchHref(base, "")).toBe(
      "/records/candidates?q=rahim&field=passport_no&group=7&agency=3&company=9&position=4",
    );
  });

  it("enforces agentId scoping for agent-candidate-list PDF export", () => {
    const ownerUser = makeUser({ roleName: "owner", agentId: null });
    const agentUser = makeUser({ roleName: "Agent", agentId: 15 });
    const unlinkedAgent = makeUser({ roleName: "Agent", agentId: null });
    const agencyUser = makeUser({ roleName: "Agency", agencierId: 5, agentId: null });

    expect(canAccessAgentCandidatePdf(ownerUser)).toBe(true);
    expect(canAccessAgentCandidatePdf(agentUser)).toBe(true);
    expect(canAccessAgentCandidatePdf(unlinkedAgent)).toBe(false);
    expect(canAccessAgentCandidatePdf(agencyUser)).toBe(false);

    // Agent is strictly locked to own agentId regardless of query string
    expect(resolveEffectiveAgentIdForPdf(agentUser, "999")).toBe(15);
    expect(resolveEffectiveAgentIdForPdf(agentUser, undefined)).toBe(15);
    expect(resolveEffectiveAgentIdForPdf(agencyUser, "15")).toBeNull();

    // Owner/Admin/Sadmin can choose any valid agentId
    expect(resolveEffectiveAgentIdForPdf(ownerUser, "42")).toBe(42);
    expect(resolveEffectiveAgentIdForPdf(ownerUser, "")).toBeNull();
    expect(resolveEffectiveAgentIdForPdf(ownerUser, "0")).toBeNull();
  });
});
