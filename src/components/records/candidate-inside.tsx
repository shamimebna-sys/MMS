import { FileValue } from "@/components/media/file-value";
import { BreadForm } from "@/components/records/bread-form";
import { CandidateFile } from "@/components/records/candidate-file";
import { CandidateHistoryPanel } from "@/components/records/candidate-history-panel";
import { CandidateRegistrationReview } from "@/components/records/candidate-registration-review";
import { canMutateTable } from "@/lib/auth/permissions";
import { canReviewCandidateRegistrations } from "@/lib/candidate-registration-review";
import { loadBreadForm } from "@/server/bread-form";
import { listReviewAgents, loadPendingRegistration } from "@/server/candidate-registration-review";
import { loadCandidateFile, presentCandidateFields } from "@/server/candidate-file";
import { loadCandidateHistories } from "@/server/candidate-history";
import { requireUser } from "@/server/current-user";

export async function CandidateInside({ id, stamp, error }: { id: number; stamp: boolean; error?: string }) {
  const user = await requireUser();
  const file = await loadCandidateFile(user, id);
  if (!file) return <p className="text-sm text-muted">You do not have access to this candidate.</p>;
  const [form, histories] = await Promise.all([
    loadBreadForm("candidates", "edit", id, user),
    stamp ? Promise.resolve(null) : loadCandidateHistories(id),
  ]);
  const fields = presentCandidateFields(form?.fields ?? [], stamp);
  const canEdit = canMutateTable(user, "candidates", "edit");
  const pending = canReviewCandidateRegistrations(user) ? await loadPendingRegistration(id) : null;
  const reviewAgents = pending ? await listReviewAgents() : [];
  return (
    <div className="record-canvas">
      {pending ? <CandidateRegistrationReview pending={pending} agents={reviewAgents} error={error} /> : null}
      <CandidateFile file={file} step={stamp ? 2 : 1}>
        {canEdit && fields.length > 0 ? (
        <BreadForm
          slug="candidates"
          id={id}
          title="Candidate"
          fields={fields}
          backHref="/records/candidates"
          heading={stamp ? "Passport With Stamp" : "Basic information"}
          stamp={stamp}
          embedded
          error={error}
          replacementHistory={histories?.replacements}
        />
      ) : (
        <section className="record-card">
          <div className="record-card-body">
            <h2 className="record-section-title">{stamp ? "Passport With Stamp" : "Basic information"}</h2>
            <p className="record-section-copy">Values currently stored on this candidate.</p>
            <dl className="record-grid record-facts">
              {fields.filter((field) => field.input !== "hidden" && field.input !== "password").map((field) => (
                <div key={field.name} className={`record-fact ${field.input === "textarea" ? "record-span" : ""}`}>
                  <dt>{field.label}</dt>
                  <dd>
                    <FileValue
                      value={field.input === "select" ? field.options.find((option) => option.value === field.value)?.label || field.value : field.value}
                      className="h-28 w-24 rounded-lg object-cover"
                    />
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      )}
        {histories ? <CandidateHistoryPanel histories={histories} /> : null}
      </CandidateFile>
    </div>
  );
}
