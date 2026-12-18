"use server";

import { revalidatePath } from "next/cache";
import { pool } from "@/lib/db";
import { canManageJobPosts, JOB_POST_UNAUTHORIZED_MESSAGE, parseJobPostFormData } from "@/lib/job-posts";
import { writeAudit } from "@/server/audit";
import { getCurrentUser, requestIp } from "@/server/current-user";

export type CreateJobPostState = {
  ok?: boolean;
  error?: string;
  createdId?: number;
};

export async function createJobPostAction(
  _state: CreateJobPostState | undefined,
  formData: FormData,
): Promise<CreateJobPostState> {
  const user = await getCurrentUser();
  if (!user || !canManageJobPosts(user)) {
    return { ok: false, error: JOB_POST_UNAUTHORIZED_MESSAGE };
  }

  const parsed = parseJobPostFormData(formData);
  if (!parsed.ok) {
    return { ok: false, error: parsed.error };
  }

  const { name, code, description, feeAmount, startDate, expiredDate } = parsed.data;
  const ip = await requestIp();

  try {
    const res = await pool.query<{ id: number }>(
      `INSERT INTO class_groups (
         name, code, description, fee_amount, status, created_by, updated_by, created_at, updated_at
       ) VALUES (
         $1, $2, $3, $4, 'A', $5, $5, NOW(), NOW()
       )
       RETURNING id`,
      [name, code, description, feeAmount, user.id],
    );
    const createdId = Number(res.rows[0].id);

    await writeAudit({
      userId: user.id,
      action: "create_job_post",
      entityType: "class_groups",
      entityId: String(createdId),
      metadata: { name, code, feeAmount, startDate, expiredDate },
      ip,
    });

    revalidatePath("/jobs");
    revalidatePath("/");

    return { ok: true, createdId };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Could not create job post.",
    };
  }
}
