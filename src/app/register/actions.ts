"use server";

import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ABSOLUTE_MS, SESSION_COOKIE, sessionCookieOptions, signSessionToken } from "@/lib/auth/jwt";
import { hashPassword } from "@/lib/auth/password";
import { loginDestination } from "@/lib/candidate-access";
import { retainPassportHistory } from "@/lib/candidate-passport";
import { prisma } from "@/lib/db";
import { isJobPostExpired, JOB_POST_EXPIRED_MESSAGE, parseOptionalJobId } from "@/lib/job-posts";
import { assignLegacyCandidateCode, lockedAgentPrefix } from "@/lib/legacy-candidate-code";
import { AGENT_REQUIRED_MESSAGE, parseCandidateRegistrationFormData } from "@/lib/registration";
import { writeAudit } from "@/server/audit";
import { requestIp } from "@/server/current-user";
import { withPgTransaction } from "@/server/payment-ledger";
import { deleteStoredFile, storeCandidateCvUpload } from "@/server/uploads";

export type RegisterActionState = { error?: string };

export async function registerAction(
  _state: RegisterActionState | undefined,
  formData: FormData,
): Promise<RegisterActionState> {
  const parsed = parseCandidateRegistrationFormData(formData);
  if (!parsed.ok) return { error: parsed.error };
  const input = parsed.data;
  const requestedJobId = parseOptionalJobId(formData.get("job_id"));
  const ip = await requestIp();
  const passwordHash = await hashPassword(input.password);

  let createdUserId: number;
  let createdCandidateId: number;
  let linkedJobId: number | null = null;
  let storedCv: { id: string; path: string } | null = null;

  const cvEntry = formData.get("cv_file");
  if (cvEntry instanceof File && cvEntry.size > 0) {
    try {
      const bytes = Buffer.from(await cvEntry.arrayBuffer());
      storedCv = await storeCandidateCvUpload({
        bytes,
        originalName: cvEntry.name,
        declaredType: cvEntry.type,
      });
    } catch (error) {
      return { error: error instanceof Error ? error.message : "Could not upload CV file." };
    }
  }

  try {
    const result = await withPgTransaction(async (db) => {
      const existingEmail = await db.query<{ id: number }>(
        `SELECT id FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1`,
        [input.email],
      );
      if (existingEmail.rows.length > 0) {
        throw new Error("An account with this email already exists.");
      }

      const agentRes = await db.query<{ id: number }>(
        `SELECT id
         FROM agents
         WHERE id = $1
           AND deleted_at IS NULL
           AND (status IS NULL OR btrim(status) = '' OR btrim(status) = 'A')
         LIMIT 1`,
        [input.agentId],
      );
      if (agentRes.rows.length === 0) {
        throw new Error(AGENT_REQUIRED_MESSAGE);
      }

      const roleRes = await db.query<{ id: number }>(
        `SELECT id FROM roles WHERE name = 'Candidate' LIMIT 1`,
      );
      const roleId = roleRes.rows[0]?.id;
      if (!roleId) {
        throw new Error("Candidate role is not configured.");
      }

      let validJobId: number | null = null;
      if (requestedJobId) {
        const jobRes = await db.query<{ id: number; expired_date: string | null }>(
          `SELECT g.id,
                  (
                    SELECT NULLIF(btrim(al.metadata->>'expiredDate'), '')
                    FROM audit_logs al
                    WHERE al.entity_type = 'class_groups'
                      AND al.entity_id = g.id::text
                      AND al.action IN ('create_job_post', 'update_job_post')
                    ORDER BY al.id DESC
                    LIMIT 1
                  ) AS expired_date
           FROM class_groups g
           WHERE g.id = $1
             AND btrim(coalesce(g.name, '')) <> ''
             AND (g.status IS NULL OR btrim(g.status) LIKE 'A%')
           LIMIT 1`,
          [requestedJobId],
        );
        if (jobRes.rows.length > 0) {
          if (isJobPostExpired(jobRes.rows[0].expired_date)) {
            throw new Error(JOB_POST_EXPIRED_MESSAGE);
          }
          validJobId = Number(jobRes.rows[0].id);
        }
      }

      await retainPassportHistory(db, input.passportNo, null);
      await lockedAgentPrefix(db, input.agentId);

      const candRes = await db.query<{ id: number }>(
        `INSERT INTO candidates (
           name, father_name, mother_name, gender, dob, passport_no,
           mobile, email, present_address_house, permanent_address_house,
           agent_id, class_group_id, cv_file_path, nationality, status, created_at, updated_at
         ) VALUES (
           $1, $2, $3, $4, $5::date, $6,
           $7, $8, $9, $10,
           $11, $12, $13, 'Bangladesh', 'A', NOW(), NOW()
         ) RETURNING id`,
        [
          input.name,
          input.fatherName,
          input.motherName,
          input.gender,
          input.dob,
          input.passportNo,
          input.mobile,
          input.email,
          input.presentAddress,
          input.permanentAddress,
          input.agentId,
          validJobId,
          storedCv?.path ?? null,
        ],
      );
      const candidateId = Number(candRes.rows[0].id);
      await assignLegacyCandidateCode(db, candidateId, input.agentId);

      const userRes = await db.query<{ id: number }>(
        `INSERT INTO users (
           role_id, name, email, password, candidate_id, status, created_at, updated_at
         ) VALUES ($1, $2, $3, $4, $5, 'A', NOW(), NOW())
         RETURNING id`,
        [roleId, input.name, input.email, passwordHash, candidateId],
      );
      const userId = Number(userRes.rows[0].id);

      if (storedCv) {
        await db.query(
          `UPDATE stored_files SET owner_id = $1, created_by = $2 WHERE id = $3`,
          [String(candidateId), userId, storedCv.id],
        );
      }

      return {
        userId,
        candidateId,
        jobId: validJobId,
      };
    });

    createdUserId = result.userId;
    createdCandidateId = result.candidateId;
    linkedJobId = result.jobId;
  } catch (error) {
    if (storedCv) {
      await deleteStoredFile(storedCv.id).catch(() => undefined);
    }
    return { error: error instanceof Error ? error.message : "Could not complete registration." };
  }

  await writeAudit({
    userId: createdUserId,
    action: "register",
    entityType: "candidates",
    entityId: String(createdCandidateId),
    metadata: { role: "Candidate", agentId: input.agentId, jobId: linkedJobId, cvFileId: storedCv?.id ?? null, email: input.email },
    ip,
  });

  const sid = randomBytes(32).toString("hex");
  const absoluteExpiresAt = new Date(Date.now() + ABSOLUTE_MS);
  await prisma.session.create({
    data: {
      id: sid,
      userId: createdUserId,
      expiresAt: absoluteExpiresAt,
      absoluteExpiresAt,
      ip,
      userAgent: null,
    },
  });
  const token = await signSessionToken({ sid, userId: createdUserId, absoluteExpiresAt });
  (await cookies()).set(SESSION_COOKIE, token, sessionCookieOptions(absoluteExpiresAt));

  const destination = loginDestination({
    roleName: "Candidate",
    candidateId: createdCandidateId,
    requested: "",
  });
  redirect(destination.href);
}
