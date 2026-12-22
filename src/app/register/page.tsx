import { RegisterForm, type SelectedJobOption } from "@/components/auth/register-form";
import { parseOptionalJobId } from "@/lib/job-posts";
import { readPublicJob } from "@/server/public-site";

export const dynamic = "force-dynamic";

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ job?: string }> }) {
  const params = await searchParams;
  const requestedJobId = parseOptionalJobId(params.job);

  let selectedJob: SelectedJobOption | null = null;
  let expiredJob: SelectedJobOption | null = null;
  try {
    const job = requestedJobId ? await readPublicJob(requestedJobId) : null;
    if (job) {
      const option = { id: job.id, code: job.code, name: job.name };
      if (job.isExpired) {
        expiredJob = option;
      } else {
        selectedJob = option;
      }
    }
  } catch {
    selectedJob = null;
    expiredJob = null;
  }

  return <RegisterForm selectedJob={selectedJob} expiredJob={expiredJob} />;
}
