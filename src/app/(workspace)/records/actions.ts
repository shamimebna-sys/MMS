"use server";

import { redirect } from "next/navigation";
import { candidateSchema } from "@/features/candidates/schema";
import { partySchema } from "@/features/parties/schema";
import { paymentSchema } from "@/features/payments/schema";
import { prisma } from "@/lib/db";
import { requestIp, requireUser } from "@/server/current-user";
import { createCandidateRecord, createPartyRecord, createPaymentRecord, softDeleteRecord, updateCandidateRecord } from "@/server/mutations";
import { getResource, resolveResource, visibilitySql } from "@/server/resources";
import { deleteBreadRecord } from "@/server/bread-form";
import { readPaymentFacts, syncPaymentChange, withPgTransaction } from "@/server/payment-ledger";
import { writeAudit } from "@/server/audit";
import { canMutateTable, hasFullAccess } from "@/lib/auth/permissions";
import { validateCurrencyExchangeRate } from "@/lib/currency-rate";

export type ActionState = { error?: string };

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

  let validationError: string | null = null;
  const approved = await withPgTransaction(async (db) => {
    const before = await readPaymentFacts(db, id, true);
    if (!before || before.status === "A") return false;
    const rateCheck = validateCurrencyExchangeRate({
      currencyId: before.currencyId,
      exchangeRate: before.exchangeRate,
    });
    if (!rateCheck.ok) {
      validationError = rateCheck.error;
      return false;
    }
    const params: unknown[] = [id, user.id];
    const visibility = visibilitySql(resource, user, params).replace(/\$(\d+)/g, (_m, n: string) => `$${Number(n)}`);
    const updated = await db.query(
      `UPDATE payments SET status = 'A', updated_by = $2, updated_at = NOW()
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
