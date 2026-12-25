import type { Metadata } from "next";
import Link from "next/link";
import { LiveSearchForm } from "@/components/records/live-search-form";
import { AddJobPostModal } from "@/components/site/add-job-post-modal";
import { canManageJobPosts, formatJobPostDate } from "@/lib/job-posts";
import { getCurrentUser } from "@/server/current-user";
import { countApplicantsByJobIds, listPublicJobs } from "@/server/public-site";

export const metadata: Metadata = { title: "Jobs · EUJOBBD" };
export const dynamic = "force-dynamic";

export default async function JobsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = (await searchParams).q?.trim() ?? "";
  const [jobs, user] = await Promise.all([listPublicJobs(q), getCurrentUser()]);
  const canAddJob = canManageJobPosts(user);
  const applicantCounts = canAddJob ? await countApplicantsByJobIds(jobs.map((j) => j.id)) : new Map<number, number>();

  return (
    <article className="mx-auto max-w-6xl px-4 py-16">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#1f9d4a]">Open groups</p>
          <h1 className="mt-3 text-4xl sm:text-5xl font-semibold tracking-tight">Jobs</h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <LiveSearchForm
            action="/jobs"
            initialQuery={q}
            placeholder="Search jobs"
            ariaLabel="Search jobs"
            className="flex gap-2"
            searchWrapClassName=""
            inputClassName="h-12 w-56 rounded-full border border-slate-200 bg-white px-4"
            showIcon={false}
          />
          {canAddJob ? <AddJobPostModal /> : null}
        </div>
      </div>
      <div className="mt-10 grid gap-4 md:grid-cols-2">
        {jobs.length === 0 ? <p className="text-sm text-slate-500">No jobs match that search.</p> : null}
        {jobs.map((job) => {
          const startLabel = formatJobPostDate(job.startDate);
          const expiredLabel = formatJobPostDate(job.expiredDate);
          return (
            <article
              key={job.id}
              className={`flex flex-col justify-between rounded-3xl bg-white p-6 shadow-sm transition ${job.isExpired ? "opacity-90" : "hover:-translate-y-0.5"}`}
            >
              <Link href={`/jobs/${job.id}`} className="block">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#1f9d4a]">{job.code || "Group"}</p>
                  {job.isExpired ? (
                    <span className="inline-flex items-center rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-red-700">
                      Expired
                    </span>
                  ) : null}
                </div>
                <h2 className="mt-2 text-xl font-semibold text-slate-900">{job.name}</h2>
                <p className="mt-2 line-clamp-2 text-sm text-slate-600">{job.description || "Cyprus placement. Ask the office or your agent to apply."}</p>
                {startLabel || expiredLabel ? (
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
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
              </Link>
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                <div className="flex flex-wrap items-center gap-2.5">
                  {job.isExpired ? (
                    <button
                      type="button"
                      disabled
                      aria-disabled="true"
                      className="inline-flex h-10 cursor-not-allowed items-center rounded-full bg-slate-200 px-5 text-sm font-semibold text-slate-500"
                    >
                      Apply for job
                    </button>
                  ) : (
                    <Link
                      href={`/register?job=${job.id}`}
                      className="inline-flex h-10 items-center rounded-full bg-[#1f9d4a] px-5 text-sm font-semibold text-white transition hover:bg-[#146c32]"
                    >
                      Apply for job
                    </Link>
                  )}
                  {canAddJob ? (
                    <Link
                      href={`/records/candidates?class_group_id=${job.id}`}
                      className="inline-flex h-10 items-center rounded-full border border-slate-200 bg-slate-50 px-4 text-sm font-semibold text-slate-800 transition hover:border-[#1f9d4a] hover:bg-emerald-50 hover:text-[#146c32]"
                    >
                      View Applicants ({applicantCounts.get(job.id) ?? 0})
                    </Link>
                  ) : null}
                </div>
                <Link href={`/jobs/${job.id}`} className="text-sm font-semibold text-slate-600 transition hover:text-[#1f9d4a]">
                  View details
                </Link>
              </div>
            </article>
          );
        })}
      </div>
    </article>
  );
}
