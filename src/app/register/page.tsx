import { RegisterForm, type ActiveAgentOption, type SelectedJobOption } from "@/components/auth/register-form";
import { pool } from "@/lib/db";
import { parseOptionalJobId } from "@/lib/job-posts";
import { readPublicJob } from "@/server/public-site";

export const dynamic = "force-dynamic";

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ job?: string }> }) {
  const params = await searchParams;
  const requestedJobId = parseOptionalJobId(params.job);

  let agents: ActiveAgentOption[] = [];
  let selectedJob: SelectedJobOption | null = null;
  let expiredJob: SelectedJobOption | null = null;
  try {
    const [res, job] = await Promise.all([
      pool.query<{ id: number; code: string | null; name: string | null }>(
        `SELECT id, code, name
         FROM agents
         WHERE deleted_at IS NULL
           AND (status IS NULL OR btrim(status) = '' OR btrim(status) = 'A')
         ORDER BY name ASC NULLS LAST, id ASC`,
      ),
      requestedJobId ? readPublicJob(requestedJobId) : Promise.resolve(null),
    ]);
    agents = res.rows.map((row) => {
      const code = (row.code ?? "").trim();
      const name = (row.name ?? "").trim() || `Agent #${row.id}`;
      return {
        id: String(row.id),
        label: code ? `(${code}) ${name}` : name,
      };
    });
    if (job) {
      const option = { id: job.id, code: job.code, name: job.name };
      if (job.isExpired) {
        expiredJob = option;
      } else {
        selectedJob = option;
      }
    }
  } catch {
    agents = [];
    selectedJob = null;
    expiredJob = null;
  }

  return <RegisterForm agents={agents} selectedJob={selectedJob} expiredJob={expiredJob} />;
}
