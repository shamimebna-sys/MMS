import type { AccessUser } from "@/lib/auth/permissions";
import { pool } from "@/lib/db";
import {
  CANDIDATE_APPROVED_STATUS,
  CANDIDATE_PENDING_STATUS,
  CANDIDATE_REJECTED_STATUS,
  canReviewCandidateRegistrations,
  pendingRegistrationNotification,
  REGISTRATION_REVIEW_ROLES,
  REVIEW_AGENT_REQUIRED_MESSAGE,
  REVIEW_NOT_ALLOWED_MESSAGE,
  REVIEW_NOT_PENDING_MESSAGE,
  type ReviewDecision,
} from "@/lib/candidate-registration-review";
import { assignLegacyCandidateCode } from "@/lib/legacy-candidate-code";
import type { SqlClient } from "@/lib/payment-ledger";
import { writeAudit } from "@/server/audit";
import { withPgTransaction } from "@/server/payment-ledger";

export type PendingRegistration = {
  id: number;
  name: string;
  code: string;
  passportNo: string;
  mobile: string;
  email: string;
  agentId: number | null;
  createdAt: string | null;
};

export type ReviewAgentOption = { id: string; label: string };

/** Notifies every active reviewer (User, sadmin, admin, owner) about a new registration. */
export async function notifyPendingRegistration(
  db: SqlClient,
  candidate: { id: number; name: string; code?: string | null },
): Promise<number> {
  const note = pendingRegistrationNotification(candidate);
  const res = await db.query<{ user_id: number }>(
    `INSERT INTO notifications (user_id, title, message, redirect_url, is_seen, created_at, updated_at)
     SELECT DISTINCT ON (u.id) u.id, $1, $2, $3, 'N', NOW(), NOW()
     FROM users u
     JOIN roles r ON r.id = u.role_id
     WHERE LOWER(btrim(COALESCE(r.name, ''))) = ANY($4::text[])
       AND (u.status IS NULL OR btrim(u.status) = '' OR UPPER(btrim(u.status)) = 'A')
     ORDER BY u.id
     RETURNING user_id`,
    [note.title, note.message, note.redirectUrl, [...REGISTRATION_REVIEW_ROLES]],
  );
  if (res.rows.length === 0) {
    console.warn("[register] No active reviewer users matched for pending candidate notification", {
      candidateId: candidate.id,
      roles: REGISTRATION_REVIEW_ROLES,
    });
  }
  return res.rows.length;
}

export async function loadPendingRegistration(id: number): Promise<PendingRegistration | null> {
  const res = await pool.query<{
    id: number;
    name: string | null;
    code: string | null;
    passport_no: string | null;
    mobile: string | null;
    email: string | null;
    agent_id: number | null;
    created_at: Date | string | null;
  }>(
    `SELECT id, name, code, passport_no, mobile, email, agent_id, created_at
     FROM candidates
     WHERE id = $1 AND deleted_at IS NULL AND UPPER(btrim(COALESCE(status, ''))) = $2
     LIMIT 1`,
    [id, CANDIDATE_PENDING_STATUS],
  );
  const row = res.rows[0];
  if (!row) return null;
  return {
    id: Number(row.id),
    name: (row.name ?? "").trim(),
    code: (row.code ?? "").trim(),
    passportNo: (row.passport_no ?? "").trim(),
    mobile: (row.mobile ?? "").trim(),
    email: (row.email ?? "").trim(),
    agentId: row.agent_id != null ? Number(row.agent_id) : null,
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString().slice(0, 10)
        : row.created_at
          ? String(row.created_at).slice(0, 10)
          : null,
  };
}

export async function listPendingRegistrations(q = ""): Promise<PendingRegistration[]> {
  const term = q.trim();
  const params: unknown[] = [CANDIDATE_PENDING_STATUS];
  let searchSql = "";
  if (term) {
    params.push(`%${term}%`);
    searchSql = `AND (COALESCE(name, '') ILIKE $2 OR COALESCE(code, '') ILIKE $2 OR COALESCE(passport_no, '') ILIKE $2 OR COALESCE(mobile, '') ILIKE $2 OR COALESCE(email, '') ILIKE $2)`;
  }
  const res = await pool.query<{
    id: number;
    name: string | null;
    code: string | null;
    passport_no: string | null;
    mobile: string | null;
    email: string | null;
    agent_id: number | null;
    created_at: Date | string | null;
  }>(
    `SELECT id, name, code, passport_no, mobile, email, agent_id, created_at
     FROM candidates
     WHERE deleted_at IS NULL
       AND UPPER(btrim(COALESCE(status, ''))) = $1
       ${searchSql}
     ORDER BY id DESC
     LIMIT 200`,
    params,
  );
  return res.rows.map((row) => ({
    id: Number(row.id),
    name: (row.name ?? "").trim(),
    code: (row.code ?? "").trim(),
    passportNo: (row.passport_no ?? "").trim(),
    mobile: (row.mobile ?? "").trim(),
    email: (row.email ?? "").trim(),
    agentId: row.agent_id != null ? Number(row.agent_id) : null,
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString().slice(0, 10)
        : row.created_at
          ? String(row.created_at).slice(0, 10)
          : null,
  }));
}

export async function listReviewAgents(): Promise<ReviewAgentOption[]> {
  const res = await pool.query<{ id: number; code: string | null; name: string | null }>(
    `SELECT id, code, name
     FROM agents
     WHERE deleted_at IS NULL AND (status IS NULL OR btrim(status) = '' OR btrim(status) = 'A')
     ORDER BY name ASC NULLS LAST, id ASC`,
  );
  return res.rows.map((row) => {
    const code = (row.code ?? "").trim();
    const name = (row.name ?? "").trim() || `Agent #${row.id}`;
    return { id: String(row.id), label: code ? `(${code}) ${name}` : name };
  });
}

/**
 * Approves (assigning the agent and the legacy candidate code) or rejects a pending
 * self-registered candidate. Enforced server-side for User, sadmin, admin, and owner only.
 */
export async function reviewPendingCandidate(
  user: AccessUser,
  input: { candidateId: number; decision: ReviewDecision; agentId: number | null },
  ip: string | null,
): Promise<void> {
  if (!canReviewCandidateRegistrations(user)) throw new Error(REVIEW_NOT_ALLOWED_MESSAGE);
  if (input.decision === "approve" && input.agentId == null) throw new Error(REVIEW_AGENT_REQUIRED_MESSAGE);

  await withPgTransaction(async (db) => {
    const locked = await db.query<{ id: number; name: string | null }>(
      `SELECT id, name FROM candidates
       WHERE id = $1 AND deleted_at IS NULL AND UPPER(btrim(COALESCE(status, ''))) = $2
       FOR UPDATE`,
      [input.candidateId, CANDIDATE_PENDING_STATUS],
    );
    if (locked.rows.length === 0) throw new Error(REVIEW_NOT_PENDING_MESSAGE);

    let code: string | null = null;
    if (input.decision === "approve") {
      const agent = await db.query<{ id: number }>(
        `SELECT id FROM agents
         WHERE id = $1 AND deleted_at IS NULL AND (status IS NULL OR btrim(status) = '' OR btrim(status) = 'A')
         LIMIT 1`,
        [input.agentId],
      );
      if (agent.rows.length === 0) throw new Error(REVIEW_AGENT_REQUIRED_MESSAGE);
      await db.query(
        `UPDATE candidates SET agent_id = $1, status = $2, updated_at = NOW() WHERE id = $3`,
        [input.agentId, CANDIDATE_APPROVED_STATUS, input.candidateId],
      );
      code = await assignLegacyCandidateCode(db, input.candidateId, input.agentId as number);
    } else {
      await db.query(
        `UPDATE candidates SET status = $1, updated_at = NOW() WHERE id = $2`,
        [CANDIDATE_REJECTED_STATUS, input.candidateId],
      );
      await db.query(`UPDATE users SET status = $1, updated_at = NOW() WHERE candidate_id = $2`, [
        CANDIDATE_REJECTED_STATUS,
        input.candidateId,
      ]);
    }

    const approved = input.decision === "approve";
    await db.query(
      `INSERT INTO notifications (user_id, title, message, redirect_url, is_seen, created_at, updated_at)
       SELECT u.id, $1, $2, '/candidate', 'N', NOW(), NOW()
       FROM users u WHERE u.candidate_id = $3`,
      [
        approved ? "Registration approved" : "Registration not approved",
        approved
          ? "Your registration has been approved. Your candidate file is now active."
          : "Your registration was not approved. Please contact the office for details.",
        input.candidateId,
      ],
    );

    await writeAudit({
      userId: user.id,
      action: approved ? "approve_registration" : "reject_registration",
      entityType: "candidates",
      entityId: String(input.candidateId),
      metadata: { agentId: input.agentId, code },
      ip,
    });
  });
}
