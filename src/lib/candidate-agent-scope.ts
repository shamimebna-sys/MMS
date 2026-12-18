import { hasFullAccess, type AccessUser } from "@/lib/auth/permissions";

export type CandidateAgentSwitchFilters = {
  q?: string;
  field?: string;
  group?: string;
  agent?: string;
  agency?: string;
  company?: string;
  position?: string;
  page?: number;
};

/**
 * Only active privileged roles (owner, admin, sadmin) can switch across agents
 * in the /records/candidates agent-wise view.
 */
export function canViewAgentWiseCandidates(user: AccessUser | null | undefined): boolean {
  if (!user) return false;
  if (user.status && user.status !== "A") return false;
  return hasFullAccess(user);
}

/**
 * Only active owner/admin/sadmin or an active Agent linked to an agentId
 * can open the agent-candidate-list PDF export.
 */
export function canAccessAgentCandidatePdf(user: AccessUser | null | undefined): boolean {
  if (!user) return false;
  if (user.status && user.status !== "A") return false;
  if (hasFullAccess(user)) return true;
  return user.roleName === "Agent" && user.agentId != null && user.agentId > 0;
}

/**
 * Resolves the effective agentId for /api/exports/pdf?kind=agent-candidate-list:
 * - Agent users are strictly locked to their own user.agentId (ignoring query overrides).
 * - owner/admin/sadmin users can view any valid positive integer agentId.
 */
export function resolveEffectiveAgentIdForPdf(
  user: AccessUser | null | undefined,
  requestedAgentId: string | number | null | undefined,
): number | null {
  if (!canAccessAgentCandidatePdf(user) || !user) return null;
  if (!hasFullAccess(user)) {
    return user.agentId != null && user.agentId > 0 ? user.agentId : null;
  }
  if (typeof requestedAgentId === "number") {
    return Number.isInteger(requestedAgentId) && requestedAgentId > 0 ? requestedAgentId : null;
  }
  const trimmed = (requestedAgentId ?? "").trim();
  if (!/^[1-9]\d*$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

/**
 * Server-side guard ensuring non-privileged roles (especially Agent accounts)
 * cannot filter or spoof another agent via ?agent= or ?agent_id=.
 */
export function resolveEffectiveAgentFilter(
  user: AccessUser | null | undefined,
  requestedAgent: string | undefined,
): string {
  if (!canViewAgentWiseCandidates(user)) return "";
  const trimmed = requestedAgent?.trim() ?? "";
  return /^\d+$/.test(trimmed) ? trimmed : "";
}

/**
 * Builds the /records/candidates URL for switching the active agent in the
 * agent-wise view while preserving active search/filter parameters and
 * resetting pagination to page 1.
 */
export function buildAgentSwitchHref(
  filters: CandidateAgentSwitchFilters,
  nextAgentId: string,
): string {
  const sp = new URLSearchParams();
  if (filters.q) sp.set("q", filters.q);
  if (filters.field && filters.field !== "name") sp.set("field", filters.field);
  if (filters.group) sp.set("group", filters.group);
  const trimmedAgent = nextAgentId.trim();
  if (trimmedAgent) sp.set("agent", trimmedAgent);
  if (filters.agency) sp.set("agency", filters.agency);
  if (filters.company) sp.set("company", filters.company);
  if (filters.position) sp.set("position", filters.position);
  const qs = sp.toString();
  return `/records/candidates${qs ? `?${qs}` : ""}`;
}
