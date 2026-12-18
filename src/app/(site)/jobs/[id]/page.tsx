import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { canManageJobPosts, formatJobPostDate } from "@/lib/job-posts";
import { getCurrentUser } from "@/server/current-user";
import { countApplicantsByJobIds, readPublicJob } from "@/server/public-site";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const job = await readPublicJob(Number((await params).id));
  return { title: job ? `${job.name} · EUJOBBD` : "Job · EUJOBBD" };
}

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const [job, user] = await Promise.all([readPublicJob(id), getCurrentUser()]);
  if (!job) notFound();
  const canViewApplicants = canManageJobPosts(user);
  const applicantCount = canViewApplicants ? (await countApplicantsByJobIds([job.id])).get(job.id) ?? 0 : 0;
  const startLabel = formatJobPostDate(job.startDate);
  const expiredLabel = formatJobPostDate(job.expiredDate);

  return (
    <article className="mx-auto max-w-3xl px-4 py-16">
      <Link href="/jobs" className="text-sm font-semibold text-[#1f9d4a]">All jobs</Link>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">{job.code || "Group"}</p>
        {job.isExpired ? (
          <span className="inline-flex items-center rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-red-700">
            Expired
          </span>
        ) : null}
      </div>
      <h1 className="mt-2 text-4xl sm:text-5xl font-semibold tracking-tight">{job.name}</h1>
      {startLabel || expiredLabel ? (
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-slate-500">
          {startLabel ? (
            <span>
              <span className="font-medium text-slate-700">Start Date:</span> {startLabel}
            </span>
          ) : null}
          {expiredLabel ? (
            <span className={job.isExpired ? "font-medium text-red-600" : undefined}>
              <span className={job.isExpired ? "font-semibold text-red-700" : "font-medium text-slate-700"}>
                Expired Date:
              </span>{" "}
              {expiredLabel}
            </span>
          ) : null}
        </div>
      ) : null}
      <p className="mt-6 text-lg leading-8 text-slate-600">{job.description || "This group is open for Cyprus placement. Sign in so your agent can add you to the file."}</p>
      <div className="mt-8 flex flex-wrap items-center gap-3">
        {job.isExpired ? (
          <button
            type="button"
            disabled
            aria-disabled="true"
            className="inline-flex h-12 cursor-not-allowed items-center rounded-full bg-slate-200 px-6 text-sm font-semibold text-slate-500"
          >
            Apply for job
          </button>
        ) : (
          <Link href={`/register?job=${job.id}`} className="inline-flex h-12 items-center rounded-full bg-[#1f9d4a] px-6 text-sm font-semibold text-white transition hover:bg-[#146c32]">Apply for job</Link>
        )}
        <Link href="/login" className="inline-flex h-12 items-center rounded-full border border-slate-300 bg-white px-6 text-sm font-semibold text-slate-800 transition hover:bg-slate-50">Login to apply</Link>
        {canViewApplicants ? (
          <Link
            href={`/records/candidates?class_group_id=${job.id}`}
            className="inline-flex h-12 items-center rounded-full border border-slate-200 bg-slate-50 px-6 text-sm font-semibold text-slate-800 transition hover:border-[#1f9d4a] hover:bg-emerald-50 hover:text-[#146c32]"
          >
            View Applicants ({applicantCount})
          </Link>
        ) : null}
      </div>
      {job.isExpired ? (
        <p className="mt-3 text-sm text-red-600">This job post has expired and is no longer accepting applications.</p>
      ) : null}
    </article>
  );
}
