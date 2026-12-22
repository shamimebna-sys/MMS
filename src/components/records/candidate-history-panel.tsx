import Link from "next/link";
import type { CandidateHistories } from "@/server/candidate-history";

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-GB", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
}

function formatCandidateLabel(code: string, name: string, id: number): string {
  const cleanCode = code.trim();
  const cleanName = name.trim() || `Candidate #${id}`;
  return cleanCode ? `(${cleanCode}) ${cleanName}` : cleanName;
}

export function CandidateHistoryPanel({ histories }: { histories: CandidateHistories }) {
  return (
    <div className="space-y-5">
      <section className="record-card">
        <div className="record-card-body">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="record-section-title">Class Group Change History</h2>
              <p className="record-section-copy">
                Timestamped audit trail of every Class Group transition for this candidate.
              </p>
            </div>
            <span className="text-[12px] font-medium text-[var(--rc-muted)]">
              {histories.groupChanges.length} record(s)
            </span>
          </div>

          {histories.groupChanges.length === 0 ? (
            <p className="mt-4 text-[13px] text-[var(--rc-muted)]">No class group changes recorded yet.</p>
          ) : (
            <div className="listing-table-wrap mt-4">
              <table className="listing-table">
                <thead>
                  <tr>
                    <th>Timestamp</th>
                    <th>From (Previous Group)</th>
                    <th>To (New Group)</th>
                    <th>Updated By</th>
                  </tr>
                </thead>
                <tbody>
                  {histories.groupChanges.map((entry) => (
                    <tr key={entry.id}>
                      <td className="whitespace-nowrap font-mono text-[12px]">{formatTimestamp(entry.timestamp)}</td>
                      <td>{entry.fromGroupLabel}</td>
                      <td className="font-medium text-foreground">{entry.toGroupLabel}</td>
                      <td>{entry.actorName}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      <section className="record-card">
        <div className="record-card-body">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="record-section-title">Candidate Replacement History</h2>
              <p className="record-section-copy">
                Timestamped audit trail of candidate replacement events (who replaced whom and when).
              </p>
            </div>
            <span className="text-[12px] font-medium text-[var(--rc-muted)]">
              {histories.replacements.length} record(s)
            </span>
          </div>

          {histories.replacements.length === 0 ? (
            <p className="mt-4 text-[13px] text-[var(--rc-muted)]">No candidate replacement events recorded yet.</p>
          ) : (
            <div className="listing-table-wrap mt-4">
              <table className="listing-table">
                <thead>
                  <tr>
                    <th>Timestamp</th>
                    <th>Replaced Candidate</th>
                    <th>Replaced By</th>
                    <th>Company / License / Position</th>
                    <th>Updated By</th>
                  </tr>
                </thead>
                <tbody>
                  {histories.replacements.map((entry) => {
                    const contextParts = [
                      entry.companierName ? `Company: ${entry.companierName}` : "",
                      entry.licenseNo ? `License: ${entry.licenseNo}` : "",
                      entry.positionTitle ? `Position: ${entry.positionTitle}` : "",
                    ].filter(Boolean);
                    return (
                      <tr key={entry.id}>
                        <td className="whitespace-nowrap font-mono text-[12px]">
                          {formatTimestamp(entry.timestamp)}
                        </td>
                        <td>
                          <Link
                            href={`/records/candidates/${entry.replacedCandidateId}`}
                            className="listing-id font-medium"
                          >
                            {formatCandidateLabel(
                              entry.replacedCandidateCode,
                              entry.replacedCandidateName,
                              entry.replacedCandidateId,
                            )}
                          </Link>
                        </td>
                        <td>
                          <Link
                            href={`/records/candidates/${entry.replacementCandidateId}`}
                            className="listing-id font-medium"
                          >
                            {formatCandidateLabel(
                              entry.replacementCandidateCode,
                              entry.replacementCandidateName,
                              entry.replacementCandidateId,
                            )}
                          </Link>
                        </td>
                        <td className="text-[12.5px] text-[var(--rc-muted)]">
                          {contextParts.length > 0 ? contextParts.join(" · ") : "—"}
                        </td>
                        <td>{entry.actorName}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      <section className="record-card">
        <div className="record-card-body">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="record-section-title">Result History</h2>
              <p className="record-section-copy">
                Exams taken by this candidate along with scores, result, and publish status.
              </p>
            </div>
            <span className="text-[12px] font-medium text-[var(--rc-muted)]">
              {histories.examResults.length} record(s)
            </span>
          </div>

          {histories.examResults.length === 0 ? (
            <p className="mt-4 text-[13px] text-[var(--rc-muted)]">No exam results recorded yet.</p>
          ) : (
            <div className="listing-table-wrap mt-4">
              <table className="listing-table">
                <thead>
                  <tr>
                    <th>Exam</th>
                    <th>Date &amp; Time</th>
                    <th className="text-center">Abroad Ex</th>
                    <th className="text-center">Local Ex</th>
                    <th className="text-center">BL</th>
                    <th className="text-center">Skill</th>
                    <th className="text-center">English</th>
                    <th>Result</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {histories.examResults.map((entry) => {
                    const statusUpper = entry.status.toUpperCase();
                    const statusLabel =
                      statusUpper === "A" ? "Published" : statusUpper === "P" || !statusUpper ? "Pending" : entry.status;
                    return (
                      <tr key={entry.id}>
                        <td className="font-medium text-foreground">
                          {entry.examId != null ? (
                            <Link href={`/records/exam-results?exam=${entry.examId}`} className="listing-id">
                              {entry.examName}
                            </Link>
                          ) : (
                            entry.examName
                          )}
                        </td>
                        <td className="whitespace-nowrap font-mono text-[12px]">{entry.examDateTime}</td>
                        <td className="text-center tabular-nums">{entry.abroadEx ?? "—"}</td>
                        <td className="text-center tabular-nums">{entry.localEx ?? "—"}</td>
                        <td className="text-center tabular-nums">{entry.bl ?? "—"}</td>
                        <td className="text-center tabular-nums">{entry.skill ?? "—"}</td>
                        <td className="text-center tabular-nums">{entry.english ?? "—"}</td>
                        <td className="font-medium text-foreground">{entry.result || "—"}</td>
                        <td>{statusLabel}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
