"use client";

import { Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { createJobPostAction, type CreateJobPostState } from "@/app/(site)/jobs/actions";
import { formatLocalDate } from "@/lib/date-time-defaults";

const INPUT_CLASS =
  "mt-1.5 block w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-[#1f9d4a] focus:outline-none focus:ring-2 focus:ring-[#1f9d4a]/15";

export function AddJobPostModal() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [startDate, setStartDate] = useState(() => formatLocalDate());
  const [expiredDate, setExpiredDate] = useState("");
  const [clientError, setClientError] = useState<string | null>(null);
  const [state, submit, pending] = useActionState<CreateJobPostState, FormData>(createJobPostAction, {});
  const lastHandledId = useRef<number | undefined>(undefined);
  const activeError = clientError ?? (state.error && !state.ok ? state.error : null);

  useEffect(() => {
    if (state.ok && state.createdId && state.createdId !== lastHandledId.current) {
      lastHandledId.current = state.createdId;
      setOpen(false);
      setClientError(null);
      setStartDate(formatLocalDate());
      setExpiredDate("");
      router.refresh();
    }
  }, [state.ok, state.createdId, router]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !pending) setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, pending]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex h-12 items-center gap-2 rounded-full bg-[#146c32] px-5 text-sm font-semibold text-white transition hover:bg-[#0e3d22]"
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        Add Job Post
      </button>

      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-job-post-title"
          onClick={(event) => {
            if (event.target === event.currentTarget && !pending) setOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-xl sm:p-8">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#1f9d4a]">Open group</p>
                <h2 id="add-job-post-title" className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
                  Add Job Post
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Publish a new job listing to the public Jobs page.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                disabled={pending}
                onClick={() => setOpen(false)}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-slate-200 text-slate-500 transition hover:bg-slate-50 hover:text-slate-800 disabled:opacity-50"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {activeError ? (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
              >
                {activeError}
              </div>
            ) : null}

            <form
              className="mt-5 space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                const formData = new FormData(event.currentTarget);
                const startVal = String(formData.get("start_date") ?? "").trim();
                const expVal = String(formData.get("expired_date") ?? "").trim();
                if (!startVal) {
                  setClientError("Start date is required.");
                  return;
                }
                if (!expVal) {
                  setClientError("Expired date is required.");
                  return;
                }
                if (expVal < startVal) {
                  setClientError("Expired date must be on or after the start date.");
                  return;
                }
                setClientError(null);
                startTransition(() => {
                  submit(formData);
                });
              }}
            >
              <div>
                <label htmlFor="job-post-name" className="block text-sm font-medium text-slate-700">
                  Job Title <span className="text-red-600">*</span>
                </label>
                <input
                  id="job-post-name"
                  name="name"
                  type="text"
                  required
                  maxLength={250}
                  placeholder="e.g. Housekeeping Job In Cyprus"
                  className={INPUT_CLASS}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="job-post-code" className="block text-sm font-medium text-slate-700">
                    Job / Group Code
                  </label>
                  <input
                    id="job-post-code"
                    name="code"
                    type="text"
                    maxLength={255}
                    placeholder="e.g. 901"
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label htmlFor="job-post-fee" className="block text-sm font-medium text-slate-700">
                    Fee Amount (€)
                  </label>
                  <input
                    id="job-post-fee"
                    name="fee_amount"
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    className={INPUT_CLASS}
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="job-post-start-date" className="block text-sm font-medium text-slate-700">
                    Start Date <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="job-post-start-date"
                    name="start_date"
                    type="date"
                    required
                    value={startDate}
                    onChange={(event) => {
                      const nextStart = event.target.value;
                      setStartDate(nextStart);
                      if (expiredDate && expiredDate < nextStart) {
                        setExpiredDate(nextStart);
                      }
                    }}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label htmlFor="job-post-expired-date" className="block text-sm font-medium text-slate-700">
                    Expired Date <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="job-post-expired-date"
                    name="expired_date"
                    type="date"
                    required
                    min={startDate || undefined}
                    value={expiredDate}
                    onChange={(event) => setExpiredDate(event.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="job-post-description" className="block text-sm font-medium text-slate-700">
                  Description
                </label>
                <textarea
                  id="job-post-description"
                  name="description"
                  rows={3}
                  maxLength={250}
                  placeholder="Brief job summary, location, or requirements (max 250 characters)"
                  className={INPUT_CLASS}
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => setOpen(false)}
                  className="inline-flex h-11 items-center rounded-full border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={pending}
                  className="inline-flex h-11 items-center rounded-full bg-[#1f9d4a] px-6 text-sm font-semibold text-white transition hover:bg-[#146c32] disabled:opacity-60"
                >
                  {pending ? "Publishing…" : "Publish Job Post"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </>
  );
}
