"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { candidateSchema } from "@/features/candidates/schema";
import { partySchema } from "@/features/parties/schema";
import { paymentSchema } from "@/features/payments/schema";
import { prisma, pool } from "@/lib/db";
import { requestIp, requireUser } from "@/server/current-user";
import { createCandidateRecord, createPartyRecord, createPaymentRecord, softDeleteRecord, updateCandidateRecord } from "@/server/mutations";
import { getResource, resolveResource, visibilitySql } from "@/server/resources";
import { deleteBreadRecord } from "@/server/bread-form";
import { readPaymentFacts, syncPaymentChange, withPgTransaction } from "@/server/payment-ledger";
import { writeAudit } from "@/server/audit";
import { canMutateTable, hasFullAccess } from "@/lib/auth/permissions";
import { validateCurrencyExchangeRate } from "@/lib/currency-rate";
import { parseReviewAgentId, parseReviewDecision, type ReviewDecision } from "@/lib/candidate-registration-review";
import { reviewPendingCandidate } from "@/server/candidate-registration-review";

export type ActionState = { error?: string };
export type ReviewActionState = { ok?: boolean; error?: string; decision?: ReviewDecision };

/** Approve or reject a pending self-registered candidate from client forms (returns inline state and revalidates). */
export async function reviewCandidateRegistrationStateAction(
  _prevState: ReviewActionState | undefined,
  formData: FormData,
): Promise<ReviewActionState> {
  const user = await requireUser();
  const candidateId = Number(formData.get("candidate_id"));
  const decision = parseReviewDecision(formData.get("decision"));
  if (!Number.isInteger(candidateId) || candidateId <= 0 || !decision) {
    return { ok: false, error: "Invalid review request." };
  }
  const agentId = parseReviewAgentId(formData.get("agent_id"));
  try {
    await reviewPendingCandidate(user, { candidateId, decision, agentId }, await requestIp());
  } catch (error) {
    console.error("[candidate-approval] reviewPendingCandidate failed:", {
      candidateId,
      decision,
      agentId,
      userId: user.id,
      error,
    });
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Could not review this registration.",
    };
  }
  revalidatePath("/records/candidates");
  revalidatePath(`/records/candidates/${candidateId}`);
  revalidatePath("/records/candidate-approval");
  revalidatePath("/records/notifications");
  return { ok: true, decision };
}

/** Approve or reject a pending self-registered candidate. RBAC is enforced in reviewPendingCandidate. */
export async function reviewCandidateRegistrationAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const candidateId = Number(formData.get("candidate_id"));
  const decision = parseReviewDecision(formData.get("decision"));
  const back = `/records/candidates/${Number.isInteger(candidateId) ? candidateId : ""}`;
  if (!Number.isInteger(candidateId) || candidateId <= 0 || !decision) redirect("/records/candidates");
  try {
    await reviewPendingCandidate(
      user,
      { candidateId, decision, agentId: parseReviewAgentId(formData.get("agent_id")) },
      await requestIp(),
    );
  } catch (error) {
    console.error("[candidate-approval] reviewCandidateRegistrationAction failed:", error);
    const message = error instanceof Error ? error.message : "Could not review this registration.";
    redirect(`${back}?error=${encodeURIComponent(message)}`);
  }
  revalidatePath("/records/candidates");
  revalidatePath(`/records/candidates/${candidateId}`);
  revalidatePath("/records/candidate-approval");
  revalidatePath("/records/notifications");
  redirect(`${back}?saved=${decision === "approve" ? "approved" : "rejected"}`);
}

function values(formData: FormData): Record<string, string> {
  const output: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (typeof value === "string") output[key] = value;
  }
  return output;
}

export async function createCandidateAction(_state: ActionState | undefined, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  const parsed = candidateSchema.safeParse(values(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  try {
    await createCandidateRecord(user, parsed.data, await requestIp());
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not save the candidate." };
  }
  redirect("/records/candidates?saved=created");
}

export async function updateCandidateAction(_state: ActionState | undefined, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  const id = Number(formData.get("id"));
  const parsed = candidateSchema.pick({ name: true, mobile: true, status: true, position: true }).safeParse(values(formData));
  if (!Number.isInteger(id) || !parsed.success) return { error: "Check the form." };
  try {
    await updateCandidateRecord(user, id, parsed.data, await requestIp());
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not update the candidate." };
  }
  redirect("/records/candidates?saved=updated");
}

export async function createPaymentAction(_state: ActionState | undefined, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  const parsed = paymentSchema.safeParse(values(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  try {
    await createPaymentRecord(user, parsed.data, await requestIp(), String(formData.get("idempotency_key") ?? ""));
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not save the payment." };
  }
  redirect("/records/payments?saved=created");
}

export async function createPartyAction(_state: ActionState | undefined, formData: FormData): Promise<ActionState> {
  const user = await requireUser();
  const slug = String(formData.get("resource") ?? "");
  const resource = getResource(slug);
  if (!resource) return { error: "Unknown module." };
  const parsed = partySchema.safeParse(values(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  try {
    await createPartyRecord(user, resource, parsed.data, await requestIp());
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not save the record." };
  }
  redirect(`/records/${resource.slug}?saved=created`);
}

export async function archiveRecordAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const slug = String(formData.get("resource") ?? "");
  const id = Number(formData.get("id"));
  const resource = getResource(slug);
  if (!resource || !Number.isInteger(id)) return;
  await softDeleteRecord(user, resource, id, await requestIp());
  redirect(`/records/${slug}`);
}

export async function deleteBreadFormAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const slug = String(formData.get("slug") ?? "");
  const id = Number(formData.get("id"));
  if (!Number.isInteger(id)) return;
  const back = await deleteBreadRecord(user, slug, id, await requestIp());
  redirect(`/records/${back}`);
}

export async function queueExportAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  if (!hasFullAccess(user)) return;
  const slug = String(formData.get("resource") ?? "candidates");
  await prisma.job.create({
    data: {
      type: "export_excel",
      payload: { resource: slug, userId: user.id },
    },
  });
  await writeAudit({ userId: user.id, action: "queue_export", entityType: "jobs", metadata: { resource: slug }, ip: await requestIp() });
  redirect("/records/jobs");
}

export async function approvePaymentAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = Number(formData.get("id"));
  if (!Number.isInteger(id) || id <= 0) return;
  if (!canMutateTable(user, "payments", "edit")) return;
  const resource = resolveResource("payments");
  if (!resource) return;

  const rawSubmittedRate = formData.get("exchange_rate");
  const submittedRate = typeof rawSubmittedRate === "string" ? rawSubmittedRate.trim() : "";

  let validationError: string | null = null;
  const approved = await withPgTransaction(async (db) => {
    const before = await readPaymentFacts(db, id, true);
    if (!before || before.status === "A") return false;
    const effectiveRate = submittedRate || before.exchangeRate;
    const rateCheck = validateCurrencyExchangeRate({
      currencyId: before.currencyId,
      exchangeRate: effectiveRate,
    });
    if (!rateCheck.ok) {
      validationError = rateCheck.error;
      return false;
    }
    const params: unknown[] = [id, user.id, rateCheck.exchangeRate];
    const visibility = visibilitySql(resource, user, params).replace(/\$(\d+)/g, (_m, n: string) => `$${Number(n)}`);
    const updated = await db.query(
      `UPDATE payments
       SET status = 'A',
           exchange_rate = $3::numeric,
           updated_by = $2,
           updated_at = NOW()
       WHERE id = $1 AND id IN (SELECT id FROM payments WHERE ${visibility})`,
      params,
    );
    if ((updated.rowCount ?? 0) === 0) return false;
    await syncPaymentChange(db, before, id);
    return true;
  });

  if (validationError) {
    redirect(`/records/payments?error=${encodeURIComponent(validationError)}`);
  }
  if (approved) {
    await writeAudit({ userId: user.id, action: "approve", entityType: "payments", entityId: String(id), ip: await requestIp() });
  }
  redirect("/records/payments");
}

export async function rejectPaymentAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = Number(formData.get("id"));
  if (!Number.isInteger(id) || id <= 0) return;
  if (!canMutateTable(user, "payments", "edit")) return;
  const resource = resolveResource("payments");
  if (!resource) return;

  const rawComment = formData.get("comment");
  const comment = typeof rawComment === "string" ? rawComment.trim().slice(0, 255) : "";

  const rejected = await withPgTransaction(async (db) => {
    const before = await readPaymentFacts(db, id, true);
    if (!before || before.status === "A" || before.status === "R") return false;
    const params: unknown[] = [id, user.id, comment];
    const visibility = visibilitySql(resource, user, params).replace(/\$(\d+)/g, (_m, n: string) => `$${Number(n)}`);
    const updated = await db.query(
      `UPDATE payments
       SET status = 'R',
           remarks = COALESCE(NULLIF($3, ''), remarks),
           updated_by = $2,
           updated_at = NOW()
       WHERE id = $1 AND id IN (SELECT id FROM payments WHERE ${visibility})`,
      params,
    );
    if ((updated.rowCount ?? 0) === 0) return false;
    await syncPaymentChange(db, before, id);
    return true;
  });

  if (rejected) {
    await writeAudit({
      userId: user.id,
      action: "reject",
      entityType: "payments",
      entityId: String(id),
      metadata: comment ? { comment } : undefined,
      ip: await requestIp(),
    });
  }
  redirect("/records/payments");
}

export async function saveTeacherScheduleAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const teacherId = Number(formData.get("teacher_id"));
  if (!Number.isInteger(teacherId) || teacherId <= 0) return;
  if (!canMutateTable(user, "class_schedules", "add") && !canMutateTable(user, "teachers", "edit")) {
    redirect(`/records/teachers/${teacherId}/schedule?error=${encodeURIComponent("You cannot add a schedule.")}`);
  }
  const classGroupId = Number(formData.get("class_group_id"));
  const status = String(formData.get("status") ?? "A").trim() || "A";
  const subject = String(formData.get("subject") ?? "Class").trim() || "Class";
  const startTime = String(formData.get("start_time") ?? "").trim();
  const endTime = String(formData.get("end_time") ?? "").trim();
  const weekDay = String(formData.get("week_day") ?? "Saturday").trim() || "Saturday";

  if (!Number.isInteger(classGroupId) || classGroupId <= 0) {
    redirect(`/records/teachers/${teacherId}/schedule?error=${encodeURIComponent("Select a group.")}`);
  }
  if (!startTime || !endTime) {
    redirect(`/records/teachers/${teacherId}/schedule?error=${encodeURIComponent("Start Time and End Time are required.")}`);
  }

  const inserted = await prisma.classSchedule.create({
    data: {
      teacherId,
      classGroupId,
      subject,
      startTime,
      endTime,
      weekDay,
      status,
      createdBy: user.id,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    select: { id: true },
  });
  await writeAudit({
    userId: user.id,
    action: "create",
    entityType: "class_schedules",
    entityId: String(inserted.id),
    metadata: { teacherId, classGroupId, subject, weekDay },
    ip: await requestIp(),
  });
  redirect(`/records/teachers/${teacherId}/schedule?saved=1`);
}

export async function quickAddPositionAction(
  rawTitle: string,
): Promise<{ option?: { id: string; title: string }; error?: string }> {
  const user = await requireUser();
  if (!canMutateTable(user, "positions", "add") && !canMutateTable(user, "licenses", "add") && !canMutateTable(user, "licenses", "edit")) {
    return { error: "You do not have permission to add positions." };
  }
  const title = rawTitle.trim();
  if (!title) return { error: "Enter a position title." };
  if (title.length > 255) return { error: "Position title is too long." };

  const existing = await prisma.position.findFirst({
    where: { title: { equals: title, mode: "insensitive" } },
    select: { id: true, title: true },
  });
  if (existing) {
    return { option: { id: String(existing.id), title: existing.title } };
  }

  const created = await prisma.position.create({
    data: {
      title,
      status: "A",
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    select: { id: true, title: true },
  });
  await writeAudit({
    userId: user.id,
    action: "create",
    entityType: "positions",
    entityId: String(created.id),
    metadata: { title: created.title, source: "inline_license_editor" },
    ip: await requestIp(),
  });
  return { option: { id: String(created.id), title: created.title } };
}

function parseOptionalInt(raw: string): number | null | "invalid" {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!/^-?\d+$/.test(trimmed)) return "invalid";
  const num = Number(trimmed);
  if (!Number.isSafeInteger(num)) return "invalid";
  return num;
}

export async function publishExamResultAction(input: {
  id: number;
  abroadEx: string;
  localEx: string;
  bl: string;
  skill: string;
  english: string;
  result: string;
}): Promise<{ ok: true; status: string } | { ok: false; error: string }> {
  const user = await requireUser();
  if (!canMutateTable(user, "exam_results", "edit")) {
    return { ok: false, error: "You do not have permission to publish exam results." };
  }
  const id = Number(input.id);
  if (!Number.isInteger(id) || id <= 0) {
    return { ok: false, error: "Invalid exam result record." };
  }

  const abroadEx = parseOptionalInt(input.abroadEx);
  const localEx = parseOptionalInt(input.localEx);
  const bl = parseOptionalInt(input.bl);
  const skill = parseOptionalInt(input.skill);
  const english = parseOptionalInt(input.english);
  if (
    abroadEx === "invalid" ||
    localEx === "invalid" ||
    bl === "invalid" ||
    skill === "invalid" ||
    english === "invalid"
  ) {
    return { ok: false, error: "Scores must be whole numbers." };
  }

  const result = input.result.trim();
  if (!result || result.toLowerCase() === "select one") {
    return { ok: false, error: "Please select a Result before publishing." };
  }
  if (result.length > 5) {
    return { ok: false, error: "Result value is too long." };
  }

  const resource = resolveResource("exam_results");
  if (!resource) return { ok: false, error: "Exam results resource is unavailable." };

  const params: unknown[] = [id];
  const visibility = visibilitySql(resource, user, params);
  const check = await pool.query<{ id: number }>(
    `SELECT id FROM exam_results WHERE id = $1 AND (${visibility}) LIMIT 1`,
    params,
  );
  if (check.rows.length === 0) {
    return { ok: false, error: "Record not found or outside your scope." };
  }

  await pool.query(
    `UPDATE exam_results
     SET abroad_ex = $1,
         local_ex = $2,
         bl = $3,
         skill = $4,
         english = $5,
         result = $6,
         status = 'A',
         updated_at = NOW()
     WHERE id = $7`,
    [abroadEx, localEx, bl, skill, english, result || null, id],
  );

  await writeAudit({
    userId: user.id,
    action: "update",
    entityType: "exam_results",
    entityId: String(id),
    metadata: { abroadEx, localEx, bl, skill, english, result: result || null, status: "A" },
    ip: await requestIp(),
  });

  revalidatePath("/records/exam-results");
  return { ok: true, status: "A" };
}
