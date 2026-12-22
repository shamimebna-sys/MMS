import { hasFullAccess, type AccessUser } from "@/lib/auth/permissions";

/** Self-registered candidates wait with this status until staff assign an agent and approve. */
export const CANDIDATE_PENDING_STATUS = "P";
export const CANDIDATE_APPROVED_STATUS = "A";
export const CANDIDATE_REJECTED_STATUS = "I";

/** Role names that receive the "new registration" notification and may review it (lowercase for case-insensitive matching). */
export const REGISTRATION_REVIEW_ROLES = ["sadmin", "admin", "owner", "user"] as const;

export const REVIEW_AGENT_REQUIRED_MESSAGE = "Select an agent before approving this candidate.";
export const REVIEW_NOT_ALLOWED_MESSAGE = "Only User, Super Admin, Admin, or Owner accounts can review candidate registrations.";
export const REVIEW_NOT_PENDING_MESSAGE = "This candidate registration is no longer pending.";

export function isPendingCandidateStatus(status: string | null | undefined): boolean {
  return (status ?? "").trim().toUpperCase() === CANDIDATE_PENDING_STATUS;
}

/** Strict server-side gate. Agent, Candidate, and every other role are excluded. */
export function canReviewCandidateRegistrations(user: AccessUser | null | undefined): boolean {
  if (!user) return false;
  if (user.status && user.status.trim().toUpperCase() !== "A") return false;
  if (hasFullAccess(user)) return true;
  return (user.roleName ?? "").trim().toLowerCase() === "user";
}

export function pendingRegistrationNotification(input: { id: number; name: string; code?: string | null }): {
  title: string;
  message: string;
  redirectUrl: string;
} {
  const serial = (input.code ?? "").trim() || `#${input.id}`;
  const name = input.name.trim() || "New candidate";
  return {
    title: "New candidate registration",
    message: `${name} (ID ${serial}) has registered and needs additional information (such as Agent assignment) and approval.`,
    redirectUrl: `/records/candidates/${input.id}`,
  };
}

export type ReviewDecision = "approve" | "reject";

export function parseReviewDecision(raw: unknown): ReviewDecision | null {
  return raw === "approve" || raw === "reject" ? raw : null;
}

export function parseReviewAgentId(raw: unknown): number | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!/^[1-9]\d*$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) ? parsed : null;
}
