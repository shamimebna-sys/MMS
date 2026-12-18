import { z } from "zod";
import { hasFullAccess, type AccessUser } from "@/lib/auth/permissions";
import { formatLocalDate } from "@/lib/date-time-defaults";

export const JOB_POST_UNAUTHORIZED_MESSAGE = "Only Owner, Admin, or Super Admin users can add job posts.";
export const JOB_POST_EXPIRED_MESSAGE = "This job post has expired and is no longer accepting applications.";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/**
 * Only active Owner, Admin, and Super Admin accounts may create job posts.
 */
export function canManageJobPosts(user: AccessUser | null | undefined): boolean {
  if (!user) return false;
  if (user.status && user.status !== "A") return false;
  return hasFullAccess(user);
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Must be ${max} characters or fewer.`)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null));

export const jobPostSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Job title is required.")
      .max(250, "Job title must be 250 characters or fewer."),
    code: optionalText(255),
    description: optionalText(250),
    feeAmount: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v && v.length > 0 ? v : "0"))
      .refine((v) => /^\d+(\.\d{1,4})?$/.test(v), "Enter a valid non-negative fee amount.")
      .transform((v) => Number(v)),
    startDate: z
      .string()
      .trim()
      .min(1, "Start date is required.")
      .refine(isValidIsoDate, "Enter a valid start date."),
    expiredDate: z
      .string()
      .trim()
      .min(1, "Expired date is required.")
      .refine(isValidIsoDate, "Enter a valid expired date."),
  })
  .refine((data) => data.expiredDate >= data.startDate, {
    path: ["expiredDate"],
    message: "Expired date must be on or after the start date.",
  });

export type JobPostInput = z.infer<typeof jobPostSchema>;

function str(formData: FormData, key: string): string {
  const val = formData.get(key);
  return typeof val === "string" ? val : "";
}

export function parseJobPostFormData(
  formData: FormData,
): { ok: true; data: JobPostInput } | { ok: false; error: string } {
  const parsed = jobPostSchema.safeParse({
    name: str(formData, "name"),
    code: str(formData, "code"),
    description: str(formData, "description"),
    feeAmount: str(formData, "fee_amount"),
    startDate: str(formData, "start_date"),
    expiredDate: str(formData, "expired_date"),
  });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the job post details." };
  }
  return { ok: true, data: parsed.data };
}

export function parseOptionalJobId(raw: FormDataEntryValue | string | null | undefined): number | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!/^[1-9]\d*$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

/**
 * A job post is expired strictly after its expiredDate (YYYY-MM-DD).
 * Posts without an expiredDate remain active.
 */
export function isJobPostExpired(
  expiredDate: string | null | undefined,
  today: string = formatLocalDate(),
): boolean {
  const clean = (expiredDate ?? "").trim();
  if (!isValidIsoDate(clean)) return false;
  return today > clean;
}

/**
 * Sorts active job posts first (newest id first), followed by expired job posts (newest id first).
 */
export function sortPublicJobsActiveFirst<T extends { id: number; expiredDate: string | null }>(
  jobs: T[],
  today: string = formatLocalDate(),
): T[] {
  return [...jobs].sort((a, b) => {
    const aExpired = isJobPostExpired(a.expiredDate, today) ? 1 : 0;
    const bExpired = isJobPostExpired(b.expiredDate, today) ? 1 : 0;
    if (aExpired !== bExpired) return aExpired - bExpired;
    return b.id - a.id;
  });
}

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatJobPostDate(isoDate: string | null | undefined): string {
  const clean = (isoDate ?? "").trim();
  if (!isValidIsoDate(clean)) return "";
  const [y, m, d] = clean.split("-").map(Number);
  return `${String(d).padStart(2, "0")} ${SHORT_MONTHS[m - 1]} ${y}`;
}
