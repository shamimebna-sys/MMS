"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition, useActionState, useEffect, useState } from "react";
import { reviewCandidateRegistrationStateAction, type ReviewActionState } from "@/app/(workspace)/records/actions";
import { ListingShell } from "@/components/records/listing-frame";
import { REVIEW_AGENT_REQUIRED_MESSAGE, type ReviewDecision } from "@/lib/candidate-registration-review";
import type { PendingRegistration, ReviewAgentOption } from "@/server/candidate-registration-review";

function CandidateApprovalRow({
  row,
  agents,
}: {
  row: PendingRegistration;
  agents: ReviewAgentOption[];
}) {
  const router = useRouter();
  const [state, submit, isPending] = useActionState<ReviewActionState, FormData>(
    reviewCandidateRegistrationStateAction,
    {},
  );
  const [agentId, setAgentId] = useState(row.agentId ? String(row.agentId) : "");
  const [clientError, setClientError] = useState<string | null>(null);
  const [decision, setDecision] = useState<ReviewDecision | null>(null);

  useEffect(() => {
    if (state.ok) {
      router.refresh();
    }
  }, [state.ok, router]);

  const activeError = clientError ?? state.error;

  function submitDecision(nextDecision: ReviewDecision) {
    if (nextDecision === "approve" && !/^[1-9]\d*$/.test(agentId.trim())) {
      setClientError(REVIEW_AGENT_REQUIRED_MESSAGE);
      return;
    }
    setClientError(null);
    setDecision(nextDecision);
    const fd = new FormData();
    fd.set("candidate_id", String(row.id));
    fd.set("decision", nextDecision);
    if (agentId.trim()) fd.set("agent_id", agentId.trim());
    startTransition(() => {
      submit(fd);
    });
  }

  return (
    <tr>
      <td>
        <Link href={`/records/candidates/${row.id}`} className="listing-id font-medium">
          {row.name || `Candidate #${row.id}`}
        </Link>
        {row.passportNo ? (
          <p className="mt-0.5 text-[11.5px] text-muted">Passport: {row.passportNo}</p>
        ) : null}
      </td>
      <td className="font-mono text-[12.5px]">{row.code || `#${row.id}`}</td>
      <td>
        <div className="text-[12.5px]">
          <p>{row.mobile || "—"}</p>
          <p className="text-muted">{row.email || "—"}</p>
        </div>
      </td>
      <td className="whitespace-nowrap text-[12.5px] text-muted">{row.createdAt || "—"}</td>
      <td>
        <span className="inline-flex items-center rounded-full border border-[#C5A059] bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
          Pending
        </span>
      </td>
      <td className="listing-actions-cell">
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <select
              aria-label={`Assign agent for ${row.name || `#${row.id}`}`}
              value={agentId}
              onChange={(e) => {
                setAgentId(e.target.value);
                if (clientError) setClientError(null);
              }}
              disabled={isPending}
              className="h-8 rounded-md border border-slate-300 bg-white px-2 text-[12px] text-slate-800"
            >
              <option value="">Select agent...</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={isPending}
              onClick={() => submitDecision("approve")}
              className="listing-btn listing-btn-sm listing-btn-view disabled:opacity-60"
            >
              {isPending && decision === "approve" ? "Approving..." : "Approve"}
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={() => submitDecision("reject")}
              className="listing-btn listing-btn-sm listing-btn-danger disabled:opacity-60"
            >
              {isPending && decision === "reject" ? "Rejecting..." : "Reject"}
            </button>
            <Link href={`/records/candidates/${row.id}`} className="listing-btn listing-btn-sm">
              Review &amp; Approve
            </Link>
          </div>
          {activeError ? (
            <p className="text-[11.5px] font-medium text-red-600" role="alert">
              {activeError}
            </p>
          ) : null}
        </div>
      </td>
    </tr>
  );
}

export function CandidateApprovalTable({
  rows,
  agents,
  q,
}: {
  rows: PendingRegistration[];
  agents: ReviewAgentOption[];
  q: string;
}) {
  return (
    <ListingShell
      title="Candidate Approval"
      description="Review self-registered candidates, assign an agent, and approve or reject pending accounts."
      count={`${rows.length} pending ${rows.length === 1 ? "candidate" : "candidates"}`}
      toolbar={
        <form className="listing-toolbar" action="/records/candidate-approval">
          <label className="listing-search">
            <span className="sr-only">Search pending candidates</span>
            <Search className="listing-search-icon" />
            <input
              name="q"
              defaultValue={q}
              placeholder="Name, passport, mobile, email"
              className="listing-field"
            />
          </label>
          <button type="submit" className="listing-btn">
            Search
          </button>
          {q ? (
            <Link href="/records/candidate-approval" className="listing-clear">
              Clear all
            </Link>
          ) : null}
        </form>
      }
      footer={null}
    >
      <table className="listing-table">
        <thead>
          <tr>
            <th>Candidate</th>
            <th>ID / Serial</th>
            <th>Phone / Email</th>
            <th>Registered</th>
            <th>Status</th>
            <th className="listing-actions-head">Actions</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={6} className="listing-empty">
                <p className="font-medium">No pending candidate registrations</p>
                <p className="mt-1 text-sm text-muted">
                  {q ? "Try clearing your search query." : "New online registrations will appear here until approved."}
                </p>
              </td>
            </tr>
          ) : (
            rows.map((row) => <CandidateApprovalRow key={row.id} row={row} agents={agents} />)
          )}
        </tbody>
      </table>
    </ListingShell>
  );
}
