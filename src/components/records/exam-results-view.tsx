"use client";

import { Download, List, Trophy } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { publishExamResultAction } from "@/app/(workspace)/records/actions";
import { ListingPager } from "@/components/records/listing-frame";
import type { ExamResultsPageData, ExamResultRow } from "@/server/exam-results";

type RowDraft = {
  abroadEx: string;
  localEx: string;
  bl: string;
  skill: string;
  english: string;
  result: string;
  status: string;
};

function toDraft(row: ExamResultRow): RowDraft {
  return {
    abroadEx: row.abroadEx != null ? String(row.abroadEx) : "",
    localEx: row.localEx != null ? String(row.localEx) : "",
    bl: row.bl != null ? String(row.bl) : "",
    skill: row.skill != null ? String(row.skill) : "",
    english: row.english != null ? String(row.english) : "",
    result: row.result ?? "",
    status: row.status ?? "",
  };
}

function pageHref(examId: number, page: number, size: number, q: string): string {
  const params = new URLSearchParams();
  params.set("exam", String(examId));
  if (q.trim()) params.set("q", q.trim());
  if (size !== 10) params.set("size", String(size));
  if (page > 1) params.set("page", String(page));
  return `/records/exam-results?${params.toString()}`;
}

export function ExamResultsView({
  data,
  q,
}: {
  data: ExamResultsPageData;
  q: string;
}) {
  const router = useRouter();
  const [searchInput, setSearchInput] = useState(q);
  const [drafts, setDrafts] = useState<Record<number, RowDraft>>(() =>
    Object.fromEntries(data.rows.map((row) => [row.id, toDraft(row)])),
  );
  const [savingId, setSavingId] = useState<number | null>(null);
  const [rowMessage, setRowMessage] = useState<{ id: number; ok: boolean; text: string } | null>(null);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [, startTransition] = useTransition();

  useEffect(() => {
    return () => {
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    };
  }, []);

  const [prevQ, setPrevQ] = useState(q);
  if (q !== prevQ) {
    setPrevQ(q);
    setSearchInput(q);
  }

  const [prevRows, setPrevRows] = useState(data.rows);
  if (data.rows !== prevRows) {
    setPrevRows(data.rows);
    setDrafts(Object.fromEntries(data.rows.map((row) => [row.id, toDraft(row)])));
  }

  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
  const from = data.total === 0 ? 0 : (data.page - 1) * data.pageSize + 1;
  const to = Math.min(data.page * data.pageSize, data.total);

  function updateDraft(id: number, key: keyof RowDraft, value: string) {
    setDrafts((prev) => ({
      ...prev,
      [id]: {
        ...(prev[id] ?? {
          abroadEx: "",
          localEx: "",
          bl: "",
          skill: "",
          english: "",
          result: "",
          status: "",
        }),
        [key]: value,
      },
    }));
  }

  function handleSizeChange(nextSize: number) {
    router.push(pageHref(data.exam.id, 1, nextSize, searchInput));
  }

  function handleSearchSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (searchTimerRef.current) {
      clearTimeout(searchTimerRef.current);
      searchTimerRef.current = null;
    }
    startTransition(() => {
      router.replace(pageHref(data.exam.id, 1, data.pageSize, searchInput), { scroll: false });
    });
  }

  function scheduleSearch(nextQ: string) {
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(() => {
      searchTimerRef.current = null;
      startTransition(() => {
        router.replace(pageHref(data.exam.id, 1, data.pageSize, nextQ), { scroll: false });
      });
    }, 300);
  }

  function handlePublish(rowId: number) {
    const draft = drafts[rowId];
    if (!draft || !data.canEdit) return;
    const declaredResult = draft.result.trim();
    if (!declaredResult || declaredResult.toLowerCase() === "select one") {
      setRowMessage({ id: rowId, ok: false, text: "Select a Result first." });
      return;
    }
    setSavingId(rowId);
    setRowMessage(null);
    startTransition(async () => {
      try {
        const res = await publishExamResultAction({
          id: rowId,
          abroadEx: draft.abroadEx,
          localEx: draft.localEx,
          bl: draft.bl,
          skill: draft.skill,
          english: draft.english,
          result: draft.result,
        });
        if (!res.ok) {
          setRowMessage({ id: rowId, ok: false, text: res.error });
        } else {
          updateDraft(rowId, "status", res.status);
          setRowMessage({ id: rowId, ok: true, text: "Published" });
          router.refresh();
        }
      } catch (err) {
        setRowMessage({
          id: rowId,
          ok: false,
          text: err instanceof Error ? err.message : "Could not publish result.",
        });
      } finally {
        setSavingId(null);
      }
    });
  }

  return (
    <section className="space-y-5">
      {/* Header Row */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50 text-amber-600 ring-1 ring-amber-200/70">
            <Trophy className="h-5 w-5" aria-hidden />
          </span>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Exam Results
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/records/exams"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-500 bg-amber-500 px-3.5 text-xs font-semibold text-white shadow-xs transition hover:bg-amber-600"
          >
            <List className="h-3.5 w-3.5" aria-hidden />
            Exam List
          </Link>
          <a
            href={`/api/exports/pdf?kind=exam-results&examId=${data.exam.id}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 text-xs font-semibold text-white shadow-xs transition hover:bg-sky-700"
          >
            <Download className="h-3.5 w-3.5" aria-hidden />
            Result Sheet
          </a>
        </div>
      </header>

      {/* Exam Metadata Summary Card */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="divide-y divide-slate-100 text-sm">
          <div className="grid grid-cols-1 gap-3 px-5 py-3.5 sm:grid-cols-2 sm:items-center">
            <div className="min-w-0">
              <span className="font-medium text-slate-500">Name: </span>
              <span className="font-semibold text-slate-900">{data.exam.name}</span>
            </div>
            <div className="min-w-0 sm:text-right">
              <span className="font-medium text-slate-500">Group: </span>
              <span className="font-medium text-slate-800">{data.exam.groupLabel}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 px-5 py-3.5 sm:grid-cols-2 sm:items-center">
            <div className="min-w-0">
              <span className="font-medium text-slate-500">Exam Link: </span>
              {data.exam.examLink ? (
                <a
                  href={data.exam.examLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="break-all font-medium text-sky-700 hover:underline"
                >
                  {data.exam.examLink}
                </a>
              ) : (
                <span className="text-slate-400">—</span>
              )}
            </div>
            <div className="min-w-0 sm:text-right">
              <span className="font-medium text-slate-500">Exam Date Time: </span>
              <span className="font-medium tabular-nums text-slate-800">
                {data.exam.examDateTime}
              </span>
            </div>
          </div>

          <div className="px-5 py-3.5">
            <span className="font-medium text-slate-500">Remarks: </span>
            <span className="text-slate-700">{data.exam.remarks || "—"}</span>
          </div>
        </div>
      </div>

      {/* Results Table Card */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        {/* Entries & Search Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600">
            <span>Show</span>
            <select
              value={String(data.pageSize)}
              onChange={(e) => handleSizeChange(Number(e.target.value))}
              aria-label="Show entries"
              className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-800 outline-none focus:border-slate-400"
            >
              {[10, 25, 50, 100].map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
            <span>entries</span>
          </label>

          <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600">
              <span>Search:</span>
              <input
                type="search"
                value={searchInput}
                onChange={(e) => {
                  const next = e.target.value;
                  setSearchInput(next);
                  scheduleSearch(next);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape" && searchInput) {
                    e.preventDefault();
                    setSearchInput("");
                    if (searchTimerRef.current) {
                      clearTimeout(searchTimerRef.current);
                      searchTimerRef.current = null;
                    }
                    startTransition(() => {
                      router.replace(pageHref(data.exam.id, 1, data.pageSize, ""), { scroll: false });
                    });
                  }
                }}
                placeholder="Candidate or passport..."
                className="h-8 w-52 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-900 outline-none placeholder:text-slate-400 focus:border-slate-400"
              />
            </label>
            {q ? (
              <Link
                href={pageHref(data.exam.id, 1, data.pageSize, "")}
                className="text-xs font-medium text-slate-500 hover:text-slate-800"
              >
                Clear
              </Link>
            ) : null}
          </form>
        </div>

        {/* Inline Results Table */}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                <th className="px-4 py-3">candidates</th>
                <th className="px-2.5 py-3 text-center">Abroad Ex</th>
                <th className="px-2.5 py-3 text-center">Local Ex</th>
                <th className="px-2.5 py-3 text-center">BL</th>
                <th className="px-2.5 py-3 text-center">Skill</th>
                <th className="px-2.5 py-3 text-center">English</th>
                <th className="px-3 py-3">Result</th>
                <th className="px-3 py-3">Group</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.rows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-sm text-slate-500">
                    No exam result records found for this exam.
                  </td>
                </tr>
              ) : (
                data.rows.map((row) => {
                  const draft = drafts[row.id] ?? toDraft(row);
                  const isSaving = savingId === row.id;
                  const hasDeclaredResult =
                    Boolean(draft.result.trim()) && draft.result.trim().toLowerCase() !== "select one";
                  const feedback = rowMessage?.id === row.id ? rowMessage : null;
                  const candidateLabel = row.passportNo
                    ? `${row.candidateName} (${row.passportNo})`
                    : row.candidateName;
                  const isKnownResult =
                    draft.result === "" ||
                    draft.result === "Pass" ||
                    draft.result === "Fail" ||
                    draft.result === "P" ||
                    draft.result === "F";

                  return (
                    <tr key={row.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-2.5 font-medium text-slate-900">
                        {row.candidateId > 0 ? (
                          <Link
                            href={`/records/candidates/${row.candidateId}`}
                            className="hover:text-red-700 hover:underline"
                          >
                            {candidateLabel}
                          </Link>
                        ) : (
                          candidateLabel
                        )}
                      </td>
                      <td className="px-2 py-2 text-center">
                        <input
                          type="number"
                          inputMode="numeric"
                          disabled={!data.canEdit || isSaving}
                          value={draft.abroadEx}
                          onChange={(e) => updateDraft(row.id, "abroadEx", e.target.value)}
                          aria-label={`Abroad Ex for ${row.candidateName}`}
                          className="h-8 w-16 rounded-md border border-slate-200 bg-white px-2 text-center text-xs tabular-nums text-slate-900 outline-none focus:border-slate-400 disabled:bg-slate-50"
                        />
                      </td>
                      <td className="px-2 py-2 text-center">
                        <input
                          type="number"
                          inputMode="numeric"
                          disabled={!data.canEdit || isSaving}
                          value={draft.localEx}
                          onChange={(e) => updateDraft(row.id, "localEx", e.target.value)}
                          aria-label={`Local Ex for ${row.candidateName}`}
                          className="h-8 w-16 rounded-md border border-slate-200 bg-white px-2 text-center text-xs tabular-nums text-slate-900 outline-none focus:border-slate-400 disabled:bg-slate-50"
                        />
                      </td>
                      <td className="px-2 py-2 text-center">
                        <input
                          type="number"
                          inputMode="numeric"
                          disabled={!data.canEdit || isSaving}
                          value={draft.bl}
                          onChange={(e) => updateDraft(row.id, "bl", e.target.value)}
                          aria-label={`BL for ${row.candidateName}`}
                          className="h-8 w-16 rounded-md border border-slate-200 bg-white px-2 text-center text-xs tabular-nums text-slate-900 outline-none focus:border-slate-400 disabled:bg-slate-50"
                        />
                      </td>
                      <td className="px-2 py-2 text-center">
                        <input
                          type="number"
                          inputMode="numeric"
                          disabled={!data.canEdit || isSaving}
                          value={draft.skill}
                          onChange={(e) => updateDraft(row.id, "skill", e.target.value)}
                          aria-label={`Skill for ${row.candidateName}`}
                          className="h-8 w-16 rounded-md border border-slate-200 bg-white px-2 text-center text-xs tabular-nums text-slate-900 outline-none focus:border-slate-400 disabled:bg-slate-50"
                        />
                      </td>
                      <td className="px-2 py-2 text-center">
                        <input
                          type="number"
                          inputMode="numeric"
                          disabled={!data.canEdit || isSaving}
                          value={draft.english}
                          onChange={(e) => updateDraft(row.id, "english", e.target.value)}
                          aria-label={`English for ${row.candidateName}`}
                          className="h-8 w-16 rounded-md border border-slate-200 bg-white px-2 text-center text-xs tabular-nums text-slate-900 outline-none focus:border-slate-400 disabled:bg-slate-50"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <select
                          disabled={!data.canEdit || isSaving}
                          value={draft.result}
                          onChange={(e) => updateDraft(row.id, "result", e.target.value)}
                          aria-label={`Result for ${row.candidateName}`}
                          className="h-8 min-w-[6.75rem] rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-900 outline-none focus:border-slate-400 disabled:bg-slate-50"
                        >
                          <option value="">Select One</option>
                          <option value="Pass">Pass</option>
                          <option value="Fail">Fail</option>
                          {draft.result === "P" ? <option value="P">Pass (P)</option> : null}
                          {draft.result === "F" ? <option value="F">Fail (F)</option> : null}
                          {!isKnownResult ? <option value={draft.result}>{draft.result}</option> : null}
                        </select>
                      </td>
                      <td className="px-3 py-2.5 text-slate-700">
                        {row.groupName || "—"}
                      </td>
                      <td className="px-4 py-2 text-right">
                        <div className="inline-flex flex-col items-end gap-1">
                          <button
                            type="button"
                            disabled={!data.canEdit || isSaving || !hasDeclaredResult}
                            title={!hasDeclaredResult ? "Select a Result before publishing" : undefined}
                            onClick={() => handlePublish(row.id)}
                            className="inline-flex h-8 items-center rounded-md bg-emerald-600 px-3 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {isSaving ? "Saving..." : "Publish"}
                          </button>
                          {feedback ? (
                            <span
                              className={
                                feedback.ok
                                  ? "text-[11px] font-medium text-emerald-700"
                                  : "text-[11px] font-medium text-red-600"
                              }
                            >
                              {feedback.text}
                            </span>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Footer Summary & Pagination */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-3.5">
          <p className="text-xs text-slate-500">
            Showing <span className="font-semibold text-slate-700">{from}</span> to{" "}
            <span className="font-semibold text-slate-700">{to}</span> of{" "}
            <span className="font-semibold text-slate-700">{data.total}</span> entries
          </p>
          <ListingPager
            page={data.page}
            pages={pages}
            previousHref={
              data.page > 1 ? pageHref(data.exam.id, data.page - 1, data.pageSize, q) : null
            }
            nextHref={
              data.page < pages ? pageHref(data.exam.id, data.page + 1, data.pageSize, q) : null
            }
          />
        </div>
      </div>
    </section>
  );
}
