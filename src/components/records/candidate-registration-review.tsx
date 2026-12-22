"use client";

import { useRouter } from "next/navigation";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { reviewCandidateRegistrationStateAction, type ReviewActionState } from "@/app/(workspace)/records/actions";
import { REVIEW_AGENT_REQUIRED_MESSAGE, type ReviewDecision } from "@/lib/candidate-registration-review";
import type { PendingRegistration, ReviewAgentOption } from "@/server/candidate-registration-review";

/**
 * Review panel for a self-registered candidate. Shown only to User, sadmin, admin, and owner accounts
 * while the candidate is pending. Uses the project's existing record-card styling.
 */
export function CandidateRegistrationReview({
  pending,
  agents,
  error,
}: {
  pending: PendingRegistration;
  agents: ReviewAgentOption[];
  error?: string;
}) {
  const router = useRouter();
  const [state, submit, isPending] = useActionState<ReviewActionState, FormData>(
    reviewCandidateRegistrationStateAction,
    {},
  );
  const [agentId, setAgentId] = useState(pending.agentId ? String(pending.agentId) : "");
  const [clientError, setClientError] = useState<string | null>(null);
  const [activeDecision, setActiveDecision] = useState<ReviewDecision | null>(null);
  const selectRef = useRef<HTMLSelectElement | null>(null);

  useEffect(() => {
    if (state.ok) {
      router.refresh();
    }
  }, [state.ok, router]);

  const activeError = clientError ?? state.error ?? error;

  function handleDecision(decision: ReviewDecision) {
    if (decision === "approve" && !/^[1-9]\d*$/.test(agentId.trim())) {
      setClientError(REVIEW_AGENT_REQUIRED_MESSAGE);
      selectRef.current?.focus();
      return;
    }
    setClientError(null);
    setActiveDecision(decision);
    const fd = new FormData();
    fd.set("candidate_id", String(pending.id));
    fd.set("decision", decision);
    if (agentId.trim()) fd.set("agent_id", agentId.trim());
    startTransition(() => {
      submit(fd);
    });
  }

  return (
    <section className="record-card">
      <div className="record-card-body">
        <h2 className="record-section-title">Pending registration review</h2>
        <p className="record-section-copy">
          This candidate registered online and needs an agent assignment and approval before the file becomes active.
        </p>
        {activeError ? (
          <p className="record-error mb-3" role="alert">
            {activeError}
          </p>
        ) : null}
        {state.ok ? (
          <p className="record-success mb-3" role="status">
            {state.decision === "approve"
              ? "Candidate approved and activated."
              : "Candidate registration rejected."}
          </p>
        ) : null}
        <dl className="record-grid record-facts">
          <div className="record-fact">
            <dt>Name</dt>
            <dd>{pending.name || "—"}</dd>
          </div>
          <div className="record-fact">
            <dt>Candidate ID</dt>
            <dd>{pending.code || `#${pending.id}`}</dd>
          </div>
          <div className="record-fact">
            <dt>Passport No</dt>
            <dd>{pending.passportNo || "—"}</dd>
          </div>
          <div className="record-fact">
            <dt>Mobile</dt>
            <dd>{pending.mobile || "—"}</dd>
          </div>
          <div className="record-fact">
            <dt>Email</dt>
            <dd>{pending.email || "—"}</dd>
          </div>
        </dl>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="grid gap-1.5">
            <span className="text-[13px] font-medium text-slate-700">Agent</span>
            <select
              ref={selectRef}
              name="agent_id"
              value={agentId}
              onChange={(e) => {
                setAgentId(e.target.value);
                if (clientError) setClientError(null);
              }}
              disabled={isPending}
              className="control min-w-64"
            >
              <option value="">Select an agent</option>
              {agents.map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {agent.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={isPending}
            onClick={() => handleDecision("approve")}
            className="listing-cta disabled:opacity-60"
          >
            {isPending && activeDecision === "approve" ? "Approving..." : "Approve"}
          </button>
          <button
            type="button"
            disabled={isPending}
            onClick={() => handleDecision("reject")}
            className="listing-btn disabled:opacity-60"
          >
            {isPending && activeDecision === "reject" ? "Rejecting..." : "Reject"}
          </button>
        </div>
      </div>
    </section>
  );
}
