import { describe, expect, it } from "vitest";
import type { AccessUser } from "@/lib/auth/permissions";
import {
  canManageJobPosts,
  formatJobPostDate,
  isJobPostExpired,
  parseJobPostFormData,
  parseOptionalJobId,
  sortPublicJobsActiveFirst,
} from "@/lib/job-posts";

function makeUser(roleName: string | null, status: string | null = "A"): AccessUser {
  return {
    id: 1,
    name: "Test User",
    roleName,
    permissions: [],
    agentId: null,
    subAgentId: null,
    candidateId: null,
    agencierId: null,
    companierId: null,
    status,
  };
}

function makeForm(entries: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
}

describe("job post authorization", () => {
  it("allows only active owner, admin, and sadmin accounts", () => {
    expect(canManageJobPosts(makeUser("owner", "A"))).toBe(true);
    expect(canManageJobPosts(makeUser("admin", "A"))).toBe(true);
    expect(canManageJobPosts(makeUser("sadmin", "A"))).toBe(true);
    expect(canManageJobPosts(makeUser("owner", null))).toBe(true);
  });

  it("blocks inactive privileged users, non-privileged roles, and guests", () => {
    expect(canManageJobPosts(null)).toBe(false);
    expect(canManageJobPosts(undefined)).toBe(false);
    expect(canManageJobPosts(makeUser("owner", "I"))).toBe(false);
    expect(canManageJobPosts(makeUser("admin", "I"))).toBe(false);
    expect(canManageJobPosts(makeUser("sadmin", "I"))).toBe(false);
    for (const role of ["Agent", "Sub Agent", "Agency", "Company", "Candidate", "Employee", "Teacher", "Employer", null]) {
      expect(canManageJobPosts(makeUser(role, "A"))).toBe(false);
    }
  });
});

describe("job post form validation", () => {
  it("accepts valid full and minimal job post payloads with start and expired dates", () => {
    expect(
      parseJobPostFormData(
        makeForm({
          name: "Housekeeping Job In Cyprus",
          code: "901",
          description: "Hotel housekeeping roles in Nicosia.",
          fee_amount: "150.50",
          start_date: "2026-12-14",
          expired_date: "2026-12-31",
        }),
      ),
    ).toEqual({
      ok: true,
      data: {
        name: "Housekeeping Job In Cyprus",
        code: "901",
        description: "Hotel housekeeping roles in Nicosia.",
        feeAmount: 150.5,
        startDate: "2026-12-14",
        expiredDate: "2026-12-31",
      },
    });

    // Same day start_date and expired_date is valid (expired_date >= start_date)
    expect(
      parseJobPostFormData(
        makeForm({
          name: "Waiter",
          start_date: "2026-12-14",
          expired_date: "2026-12-14",
        }),
      ),
    ).toEqual({
      ok: true,
      data: {
        name: "Waiter",
        code: null,
        description: null,
        feeAmount: 0,
        startDate: "2026-12-14",
        expiredDate: "2026-12-14",
      },
    });
  });

  it("rejects missing dates or expired_date earlier than start_date", () => {
    expect(
      parseJobPostFormData(
        makeForm({
          name: "Cook",
          start_date: "",
          expired_date: "2026-12-31",
        }),
      ),
    ).toEqual({
      ok: false,
      error: "Start date is required.",
    });

    expect(
      parseJobPostFormData(
        makeForm({
          name: "Cook",
          start_date: "2026-12-14",
          expired_date: "",
        }),
      ),
    ).toEqual({
      ok: false,
      error: "Expired date is required.",
    });

    expect(
      parseJobPostFormData(
        makeForm({
          name: "Cook",
          start_date: "2026-12-20",
          expired_date: "2026-12-19",
        }),
      ),
    ).toEqual({
      ok: false,
      error: "Expired date must be on or after the start date.",
    });
  });

  it("rejects missing title, invalid fee amount, or overly long description", () => {
    expect(
      parseJobPostFormData(
        makeForm({ name: " ", start_date: "2026-12-14", expired_date: "2026-12-31" }),
      ),
    ).toEqual({
      ok: false,
      error: "Job title is required.",
    });

    expect(
      parseJobPostFormData(
        makeForm({ name: "Cook", fee_amount: "-10", start_date: "2026-12-14", expired_date: "2026-12-31" }),
      ),
    ).toEqual({
      ok: false,
      error: "Enter a valid non-negative fee amount.",
    });

    expect(
      parseJobPostFormData(
        makeForm({ name: "Cook", fee_amount: "abc", start_date: "2026-12-14", expired_date: "2026-12-31" }),
      ),
    ).toEqual({
      ok: false,
      error: "Enter a valid non-negative fee amount.",
    });

    expect(
      parseJobPostFormData(
        makeForm({
          name: "Cook",
          description: "x".repeat(251),
          start_date: "2026-12-14",
          expired_date: "2026-12-31",
        }),
      ),
    ).toEqual({
      ok: false,
      error: "Must be 250 characters or fewer.",
    });
  });

  it("parses optional job id safely", () => {
    expect(parseOptionalJobId("5")).toBe(5);
    expect(parseOptionalJobId(" 42 ")).toBe(42);
    expect(parseOptionalJobId("")).toBeNull();
    expect(parseOptionalJobId("0")).toBeNull();
    expect(parseOptionalJobId("-3")).toBeNull();
    expect(parseOptionalJobId("abc")).toBeNull();
    expect(parseOptionalJobId(null)).toBeNull();
    expect(parseOptionalJobId(undefined)).toBeNull();
  });
});

describe("job post expiry & active-first sorting", () => {
  it("treats jobs on or before expiredDate (or with no expiredDate) as active, and strictly after as expired", () => {
    expect(isJobPostExpired(null, "2026-12-14")).toBe(false);
    expect(isJobPostExpired("", "2026-12-14")).toBe(false);
    expect(isJobPostExpired("2026-12-20", "2026-12-14")).toBe(false);
    expect(isJobPostExpired("2026-12-14", "2026-12-14")).toBe(false);
    expect(isJobPostExpired("2026-12-13", "2026-12-14")).toBe(true);
  });

  it("sorts active jobs first (newest id first) and expired jobs below (newest id first)", () => {
    const sorted = sortPublicJobsActiveFirst(
      [
        { id: 10, expiredDate: "2026-12-10" }, // expired
        { id: 5, expiredDate: "2026-12-20" }, // active
        { id: 12, expiredDate: "2026-12-01" }, // expired
        { id: 8, expiredDate: null }, // active (no expiry)
        { id: 9, expiredDate: "2026-12-14" }, // active (expires today)
      ],
      "2026-12-14",
    );
    expect(sorted.map((j) => j.id)).toEqual([9, 8, 5, 12, 10]);
  });

  it("formats ISO dates cleanly", () => {
    expect(formatJobPostDate("2026-12-14")).toBe("14 Dec 2026");
    expect(formatJobPostDate("2026-01-05")).toBe("05 Jan 2026");
    expect(formatJobPostDate(null)).toBe("");
    expect(formatJobPostDate("invalid")).toBe("");
  });
});
