import { CandidateApprovalTable } from "@/components/records/candidate-approval-table";
import { canReviewCandidateRegistrations } from "@/lib/candidate-registration-review";
import { listPendingRegistrations, listReviewAgents } from "@/server/candidate-registration-review";
import { requireUser } from "@/server/current-user";

export const dynamic = "force-dynamic";

export default async function CandidateApprovalPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const user = await requireUser();
  if (!canReviewCandidateRegistrations(user)) {
    return (
      <section className="rounded-lg border border-border bg-card p-6">
        <h1 className="text-2xl font-semibold">Candidate Approval</h1>
        <p className="mt-2 text-sm text-muted">You do not have access to this module.</p>
      </section>
    );
  }
  const q = (await searchParams).q ?? "";
  const [rows, agents] = await Promise.all([listPendingRegistrations(q), listReviewAgents()]);
  return <CandidateApprovalTable rows={rows} agents={agents} q={q} />;
}
