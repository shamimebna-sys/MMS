import { canAccessAgencyCandidateReport } from "@/lib/agency-candidate-report";
import { canAccessAgencyInvoiceReport } from "@/lib/agency-invoice-report";
import { canAccessCompanyLicenseOccupancyReport } from "@/lib/company-license-occupancy";
import { hasGrant, type AccessUser } from "@/lib/auth/permissions";
import { CANDIDATE_PENDING_STATUS, canReviewCandidateRegistrations } from "@/lib/candidate-registration-review";
import { canManageJobPosts } from "@/lib/job-posts";
import { canManageNotificationChannels } from "@/lib/notification-channels";
import { pool } from "@/lib/db";
import type { NavGroup } from "@/components/shell/app-shell";
import { resolveResource } from "@/server/resources";

type MenuRow = {
  id: number;
  title: string;
  url: string;
  route: string | null;
  parent_id: number | null;
  order: number;
};

const PANEL_ROLES: Record<string, string[]> = {
  "Agent Panel": ["Agent"],
  "Sub Agent Panel": ["Sub Agent"],
  "Agency Panel": ["Agency", "Agencier"],
};

const SKIPPED_SLUGS = new Set(["database", "compass", "bread"]);

function hrefFor(item: MenuRow, tables: Map<string, string>): string | null {
  if (item.title === "Dashboard") return "/dashboard";
  const route = item.route ?? "";
  const match = /^voyager\.(.+)\.index$/.exec(route);
  if (match) {
    const slug = match[1];
    if (SKIPPED_SLUGS.has(slug)) return null;
    if (slug === "media" || slug === "settings" || tables.has(slug) || resolveResource(slug)) return `/records/${slug}`;
    return null;
  }
  if (route === "admin.my.candidate.create") return "/records/candidates/new";
  if (route === "admin.my.payment-request.index") return "/records/payment-requests";
  if (route === "admin.my.profile.index") return "/profile";
  if (route === "admin.my.wallet.index") return "/wallet";
  return null;
}

const DEDICATED_ROLES = new Set(["Agent", "Sub Agent", "Agency", "Agencier"]);

function ownPanel(title: string, user: AccessUser): boolean {
  const roles = PANEL_ROLES[title];
  return Boolean(roles && user.roleName && roles.includes(user.roleName));
}

function hiddenGroup(title: string, user: AccessUser): boolean {
  if (PANEL_ROLES[title]) return !ownPanel(title, user);
  if (user.roleName && DEDICATED_ROLES.has(user.roleName)) return title !== "Notifications" && title !== "Reports";
  return false;
}

function allowed(item: MenuRow, href: string, user: AccessUser, tables: Map<string, string>): boolean {
  if (href === "/dashboard" || href === "/profile" || href === "/wallet" || href.endsWith("/new")) return true;
  if (href === "/records/settings" && canManageNotificationChannels(user)) return true;
  if (href === "/records/candidate-approval" && canReviewCandidateRegistrations(user)) return true;
  if (href === "/jobs" && canManageJobPosts(user)) return true;
  if (href === "/reports/agency-candidate-list" && canAccessAgencyCandidateReport(user)) return true;
  if (href === "/reports/company-license-occupancy" && canAccessCompanyLicenseOccupancyReport(user)) return true;
  const slug = href.replace("/records/", "");
  const table = tables.get(slug) ?? slug.replace(/-/g, "_");
  return hasGrant(user, `browse_${table}`);
}

export async function loadMenu(user: AccessUser): Promise<NavGroup[]> {
  const [itemsResult, typesResult] = await Promise.all([
    pool.query(
      `SELECT id, title, url, route, parent_id, "order"
       FROM menu_items
       WHERE menu_id = (SELECT id FROM menus WHERE name = 'admin')
       ORDER BY "order", id`,
    ),
    pool.query(`SELECT slug, name FROM data_types`),
  ]);
  const items = itemsResult.rows as MenuRow[];
  const tables = new Map<string, string>(typesResult.rows.map((row: { slug: string; name: string }) => [row.slug, row.name]));
  const children = new Map<number | null, MenuRow[]>();
  for (const item of items) {
    const key = item.parent_id;
    const list = children.get(key) ?? [];
    list.push(item);
    children.set(key, list);
  }

  const groups: NavGroup[] = [];
  for (const item of children.get(null) ?? []) {
    if (hiddenGroup(item.title, user)) continue;
    const panel = ownPanel(item.title, user);
    const ownHref = hrefFor(item, tables);
    if (ownHref && (panel || allowed(item, ownHref, user, tables))) {
      groups.push({ title: item.title, items: [{ href: ownHref, label: item.title }] });
      continue;
    }
    const nested = (children.get(item.id) ?? [])
      .map((child) => {
        const href = hrefFor(child, tables);
        if (!href || (!panel && !allowed(child, href, user, tables))) return null;
        if (item.title === "Sub Agent Panel" && href === "/records/candidates/new") return null;
        return { href, label: child.title };
      })
      .filter((child): child is { href: string; label: string } => child != null);
    if (nested.length) groups.push({ title: item.title, items: nested });
  }
  const visible = groups.filter((group) => group.title !== "Dashboard");
  if (user.roleName === "Agency" || user.roleName === "Agencier") {
    const hasCompaniesLink = visible.some((group) => group.items.some((item) => item.href === "/records/companiers"));
    if (!hasCompaniesLink) {
      const agencyGroup = visible.find((group) => group.title === "Agency Panel");
      if (agencyGroup) {
        agencyGroup.items.push({ href: "/records/companiers", label: "Companies" });
      }
    }
  }
  if (canManageNotificationChannels(user)) {
    const hasSettingsLink = visible.some((group) => group.items.some((item) => item.href === "/records/settings"));
    if (!hasSettingsLink) {
      const adminGroup = visible.find((group) => group.title.toLowerCase() === "administrative");
      if (adminGroup) {
        adminGroup.items.push({ href: "/records/settings", label: "Settings" });
      } else {
        visible.unshift({ title: "Administrative", items: [{ href: "/records/settings", label: "Settings" }] });
      }
    }
  }
  if (canManageJobPosts(user)) {
    const hasJobPostsLink = visible.some((group) => group.items.some((item) => item.href === "/jobs"));
    if (!hasJobPostsLink) {
      const adminGroup = visible.find((group) => group.title.toLowerCase() === "administrative");
      if (adminGroup) {
        adminGroup.items.push({ href: "/jobs", label: "Job Posts" });
      } else {
        visible.unshift({ title: "Administrative", items: [{ href: "/jobs", label: "Job Posts" }] });
      }
    }
  }
  if (canAccessAgencyCandidateReport(user)) {
    const hasAgencyReportLink = visible.some((group) =>
      group.items.some((item) => item.href === "/reports/agency-candidate-list"),
    );
    if (!hasAgencyReportLink) {
      const reportsGroup = visible.find((group) => group.title.toLowerCase() === "reports");
      if (reportsGroup) {
        reportsGroup.items.push({ href: "/reports/agency-candidate-list", label: "Agency Candidate List" });
      } else {
        visible.push({
          title: "Reports",
          items: [{ href: "/reports/agency-candidate-list", label: "Agency Candidate List" }],
        });
      }
    }
  }
  if (canAccessCompanyLicenseOccupancyReport(user)) {
    const hasOccupancyLink = visible.some((group) =>
      group.items.some((item) => item.href === "/reports/company-license-occupancy"),
    );
    if (!hasOccupancyLink) {
      const reportsGroup = visible.find((group) => group.title.toLowerCase() === "reports");
      const occupancyItem = {
        href: "/reports/company-license-occupancy",
        label: "Company License Occupancy Report",
      };
      if (reportsGroup) {
        reportsGroup.items.push(occupancyItem);
      } else {
        visible.push({
          title: "Reports",
          items: [occupancyItem],
        });
      }
    }
  }
  if (canAccessAgencyInvoiceReport(user)) {
    const hasAgencyInvoiceLink = visible.some((group) =>
      group.items.some((item) => item.href === "/reports/agency-invoices"),
    );
    if (!hasAgencyInvoiceLink) {
      const reportsGroup = visible.find((group) => group.title.toLowerCase() === "reports");
      const agencyInvoiceItem = {
        href: "/reports/agency-invoices",
        label: "Agency Invoice Report",
      };
      if (reportsGroup) {
        reportsGroup.items.push(agencyInvoiceItem);
      } else {
        visible.push({
          title: "Reports",
          items: [agencyInvoiceItem],
        });
      }
    }
  }
  if (canReviewCandidateRegistrations(user)) {
    const hasApprovalLink = visible.some((group) =>
      group.items.some((item) => item.href === "/records/candidate-approval"),
    );
    if (!hasApprovalLink) {
      let pendingCount = 0;
      try {
        const pendingRes = await pool.query<{ count: number }>(
          `SELECT COUNT(*)::int AS count
           FROM candidates
           WHERE deleted_at IS NULL AND UPPER(btrim(COALESCE(status, ''))) = $1`,
          [CANDIDATE_PENDING_STATUS],
        );
        pendingCount = Number(pendingRes.rows[0]?.count ?? 0);
      } catch {
        pendingCount = 0;
      }
      const approvalItem = {
        href: "/records/candidate-approval",
        label: "Candidate Approval",
        badge: pendingCount > 0 ? pendingCount : undefined,
      };
      const mgmtGroup = visible.find((group) => group.title.toLowerCase() === "management");
      if (mgmtGroup) {
        const candidatesIdx = mgmtGroup.items.findIndex((item) => item.href === "/records/candidates");
        const paymentIdx = mgmtGroup.items.findIndex((item) => item.href === "/records/payments");
        const insertAfter = candidatesIdx >= 0 ? candidatesIdx : paymentIdx;
        if (insertAfter >= 0) {
          mgmtGroup.items.splice(insertAfter + 1, 0, approvalItem);
        } else {
          mgmtGroup.items.unshift(approvalItem);
        }
      } else {
        visible.unshift({ title: "Management", items: [approvalItem] });
      }
    }
  }
  return visible;
}
