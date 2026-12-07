import { describe, expect, it } from "vitest";
import {
  findActiveGroupTitle,
  isNavItemActive,
  matchesNavPath,
  normalizeNavPath,
  type SidebarNavGroup,
} from "@/lib/sidebar-nav";

const ADMIN_GROUPS: SidebarNavGroup[] = [
  {
    title: "Administrative",
    items: [
      { href: "/records/roles", label: "Roles" },
      { href: "/records/users", label: "Users" },
      { href: "/records/settings", label: "Settings" },
    ],
  },
  {
    title: "Management",
    items: [
      { href: "/records/agents", label: "Agents" },
      { href: "/records/companiers", label: "Companies" },
      { href: "/records/payments", label: "Payment Approval" },
      { href: "/records/payment-requests", label: "Payment Requests" },
      { href: "/records/sub-agents", label: "Sub Agents" },
      { href: "/records/licenses", label: "Licenses" },
      { href: "/records/candidates", label: "Candidates" },
    ],
  },
  {
    title: "Notifications",
    items: [{ href: "/records/notifications", label: "Notifications" }],
  },
];

const AGENT_GROUPS: SidebarNavGroup[] = [
  {
    title: "Agent Panel",
    items: [
      { href: "/profile", label: "My Profile" },
      { href: "/wallet", label: "My Wallet" },
      { href: "/records/candidates/new", label: "Add Candidate" },
      { href: "/records/candidates", label: "My Candidates" },
      { href: "/records/payment-requests", label: "Payment Request" },
    ],
  },
];

describe("sidebar navigation path normalization and active matching", () => {
  it("normalizes trailing slashes, queries, record slug separators, and known aliases", () => {
    expect(normalizeNavPath("/records/payments/")).toBe("/records/payments");
    expect(normalizeNavPath("/records/payments?page=2")).toBe("/records/payments");
    expect(normalizeNavPath("/records/payment_requests/15")).toBe("/records/payment-requests/15");
    expect(normalizeNavPath("/records/sub_agents/9/edit")).toBe("/records/sub-agents/9/edit");
    expect(normalizeNavPath("/records/companies/4")).toBe("/records/companiers/4");
    expect(normalizeNavPath("/")).toBe("/");
  });

  it("matches exact, nested, and normalized resource routes without false prefix matches", () => {
    expect(matchesNavPath("/records/payments", "/records/payments")).toBe(true);
    expect(matchesNavPath("/records/payments/12/edit", "/records/payments")).toBe(true);
    expect(matchesNavPath("/records/agents/5/payment", "/records/agents")).toBe(true);
    expect(matchesNavPath("/records/payment_requests", "/records/payment-requests")).toBe(true);
    expect(matchesNavPath("/records/companies", "/records/companiers")).toBe(true);
    expect(matchesNavPath("/records/payment-requests", "/records/payments")).toBe(false);
  });

  it("selects the longest matching nav item when sibling routes share a prefix", () => {
    const hrefs = ["/dashboard", ...AGENT_GROUPS.flatMap((g) => g.items.map((i) => i.href))];
    expect(isNavItemActive("/records/candidates/new", "/records/candidates/new", hrefs)).toBe(true);
    expect(isNavItemActive("/records/candidates/new", "/records/candidates", hrefs)).toBe(false);
    expect(isNavItemActive("/records/candidates/42", "/records/candidates", hrefs)).toBe(true);
    expect(isNavItemActive("/wallet", "/wallet", hrefs)).toBe(true);
  });

  it("auto-detects the collapsible parent group for any active route and skips standalone items", () => {
    const adminHrefs = ["/dashboard", ...ADMIN_GROUPS.flatMap((g) => g.items.map((i) => i.href))];
    expect(findActiveGroupTitle("/records/payments", ADMIN_GROUPS, adminHrefs)).toBe("Management");
    expect(findActiveGroupTitle("/records/licenses/12/edit", ADMIN_GROUPS, adminHrefs)).toBe("Management");
    expect(findActiveGroupTitle("/records/companies", ADMIN_GROUPS, adminHrefs)).toBe("Management");
    expect(findActiveGroupTitle("/records/agents/5/payment", ADMIN_GROUPS, adminHrefs)).toBe("Management");
    expect(findActiveGroupTitle("/records/payment_requests", ADMIN_GROUPS, adminHrefs)).toBe("Management");
    expect(findActiveGroupTitle("/records/users/7", ADMIN_GROUPS, adminHrefs)).toBe("Administrative");
    expect(findActiveGroupTitle("/dashboard", ADMIN_GROUPS, adminHrefs)).toBeNull();
    expect(findActiveGroupTitle("/records/notifications", ADMIN_GROUPS, adminHrefs)).toBeNull();

    const agentHrefs = ["/dashboard", ...AGENT_GROUPS.flatMap((g) => g.items.map((i) => i.href))];
    expect(findActiveGroupTitle("/wallet", AGENT_GROUPS, agentHrefs)).toBe("Agent Panel");
    expect(findActiveGroupTitle("/records/candidates/new", AGENT_GROUPS, agentHrefs)).toBe("Agent Panel");
  });
});
