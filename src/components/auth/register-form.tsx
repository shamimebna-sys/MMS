"use client";

import { ArrowLeft, Briefcase, ShieldCheck, UserRound } from "lucide-react";
import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { registerAction, type RegisterActionState } from "@/app/register/actions";
import { AGENT_REQUIRED_MESSAGE, CV_ACCEPT_ATTR, validateCvFileMeta } from "@/lib/registration";

export type ActiveAgentOption = {
  id: string;
  label: string;
};

export type SelectedJobOption = {
  id: number;
  code: string;
  name: string;
};

const INPUT_CLASS =
  "block h-11 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-xs transition focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10";

const LABEL_CLASS = "block text-[13px] font-medium text-slate-700";

export function RegisterForm({
  agents,
  selectedJob = null,
  expiredJob = null,
}: {
  agents: ActiveAgentOption[];
  selectedJob?: SelectedJobOption | null;
  expiredJob?: SelectedJobOption | null;
}) {
  const [state, submit, pending] = useActionState<RegisterActionState, FormData>(registerAction, {});
  const [clientError, setClientError] = useState<string | null>(null);
  const activeError = clientError ?? state.error;

  return (
    <div className="min-h-screen w-full bg-[#F8FAFC] text-slate-900">
      <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
        {/* Clean Top Brand Bar aligned with the card */}
        <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <Link href="/" className="flex items-center gap-3.5 group">
            <span
              className="grid h-12 w-12 shrink-0 place-items-center rounded-xl text-[15px] font-bold tracking-tight shadow-sm transition-transform group-hover:scale-[1.02]"
              style={{
                backgroundColor: "#0F172A",
                border: "1.5px solid #C5A059",
                color: "#F8E7C1",
              }}
            >
              EA
            </span>
            <div className="min-w-0 leading-tight">
              <p className="text-[15px] font-semibold tracking-tight text-slate-900">
                E &amp; A Air International
              </p>
              <p className="mt-0.5 text-[12.5px] font-medium text-slate-500">Candidate Portal</p>
            </div>
          </Link>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/jobs"
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-[13px] font-semibold text-slate-700 shadow-xs transition hover:border-slate-400 hover:bg-slate-50 hover:text-slate-900"
            >
              <Briefcase className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              Apply for job
            </Link>
            <Link
              href="/login"
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-900 bg-slate-900 px-4 text-[13px] font-semibold text-white shadow-xs transition hover:bg-slate-800"
            >
              Login
            </Link>
          </div>
        </header>

        {/* Single Elevated Enterprise Registration Card */}
        <form
          className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm"
          onSubmit={(event) => {
            event.preventDefault();
            const formData = new FormData(event.currentTarget);
            const agentId = String(formData.get("agent_id") ?? "").trim();
            if (!/^[1-9]\d*$/.test(agentId)) {
              setClientError(AGENT_REQUIRED_MESSAGE);
              const selectEl = event.currentTarget.elements.namedItem("agent_id");
              if (selectEl instanceof HTMLElement) selectEl.focus();
              return;
            }
            const cvEntry = formData.get("cv_file");
            if (cvEntry instanceof File && cvEntry.size > 0) {
              const cvCheck = validateCvFileMeta(cvEntry);
              if (!cvCheck.ok) {
                setClientError(cvCheck.error);
                const fileEl = event.currentTarget.elements.namedItem("cv_file");
                if (fileEl instanceof HTMLElement) fileEl.focus();
                return;
              }
            }
            setClientError(null);
            startTransition(() => {
              submit(formData);
            });
          }}
        >
          {/* Card Header */}
          <div className="border-b border-slate-100 px-6 py-6 sm:px-8">
            {selectedJob ? <input type="hidden" name="job_id" value={selectedJob.id} /> : null}
            <div className="flex items-start gap-3">
              <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-700">
                <UserRound className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
                  Candidate Registration
                </h1>
                <p className="mt-1 text-sm text-slate-500">
                  Create your candidate portal account to track documents, status updates, and job applications.
                </p>
              </div>
            </div>

            {selectedJob ? (
              <div className="mt-4 flex flex-wrap items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-[13px] text-emerald-900">
                <Briefcase className="h-4 w-4 shrink-0 text-[#1f9d4a]" aria-hidden="true" />
                <span className="font-medium">Applying for:</span>
                <span className="font-semibold">
                  {selectedJob.code ? `(${selectedJob.code}) ` : ""}
                  {selectedJob.name}
                </span>
              </div>
            ) : expiredJob ? (
              <div
                role="alert"
                className="mt-4 flex flex-wrap items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-[13px] text-red-800"
              >
                <Briefcase className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                <span>
                  <span className="font-semibold">
                    {expiredJob.code ? `(${expiredJob.code}) ` : ""}
                    {expiredJob.name}
                  </span>{" "}
                  has expired and is no longer accepting applications.
                </span>
              </div>
            ) : null}

            {activeError ? (
              <div
                role="alert"
                className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-[13px] font-medium text-red-700"
              >
                {activeError}
              </div>
            ) : null}
          </div>

          {/* Section 1: Basic Information */}
          <section className="px-6 py-6 sm:px-8 sm:py-7">
            <div className="mb-5">
              <h2 className="text-[15px] font-semibold text-slate-900">1. Basic Information</h2>
              <p className="mt-0.5 text-[13px] text-slate-500">
                Enter your personal and passport details exactly as shown on your official documents.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <div className="space-y-1.5 md:col-span-2">
                <label htmlFor="reg-name" className={LABEL_CLASS}>
                  Full Name <span className="font-bold text-red-600">*</span>
                </label>
                <input
                  id="reg-name"
                  name="name"
                  type="text"
                  required
                  placeholder="Enter your full name"
                  className={INPUT_CLASS}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="reg-father-name" className={LABEL_CLASS}>
                  Father&apos;s Name
                </label>
                <input
                  id="reg-father-name"
                  name="father_name"
                  type="text"
                  placeholder="Father's full name"
                  className={INPUT_CLASS}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="reg-mother-name" className={LABEL_CLASS}>
                  Mother&apos;s Name
                </label>
                <input
                  id="reg-mother-name"
                  name="mother_name"
                  type="text"
                  placeholder="Mother's full name"
                  className={INPUT_CLASS}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="reg-gender" className={LABEL_CLASS}>
                  Gender
                </label>
                <select id="reg-gender" name="gender" defaultValue="" className={INPUT_CLASS}>
                  <option value="">Select gender</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="reg-dob" className={LABEL_CLASS}>
                  Date of Birth
                </label>
                <input id="reg-dob" name="dob" type="date" className={INPUT_CLASS} />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="reg-passport" className={LABEL_CLASS}>
                  Passport No <span className="font-bold text-red-600">*</span>
                </label>
                <input
                  id="reg-passport"
                  name="passport_no"
                  type="text"
                  required
                  placeholder="e.g. A12345678"
                  className={INPUT_CLASS}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="reg-mobile" className={LABEL_CLASS}>
                  Mobile <span className="font-bold text-red-600">*</span>
                </label>
                <input
                  id="reg-mobile"
                  name="mobile"
                  type="tel"
                  required
                  placeholder="+8801XXXXXXXXX"
                  className={INPUT_CLASS}
                />
              </div>
            </div>
          </section>

          {/* Section 2: Contact & Address */}
          <section className="border-t border-slate-100 px-6 py-6 sm:px-8 sm:py-7">
            <div className="mb-5">
              <h2 className="text-[15px] font-semibold text-slate-900">2. Contact &amp; Address</h2>
              <p className="mt-0.5 text-[13px] text-slate-500">
                Your email address will be used as your candidate portal sign-in ID.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <div className="space-y-1.5 md:col-span-2">
                <label htmlFor="reg-email" className={LABEL_CLASS}>
                  Email <span className="font-bold text-red-600">*</span>
                </label>
                <input
                  id="reg-email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="you@example.com"
                  className={INPUT_CLASS}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="reg-present-address" className={LABEL_CLASS}>
                  Present Address
                </label>
                <input
                  id="reg-present-address"
                  name="present_address_house"
                  type="text"
                  placeholder="Current residential address"
                  className={INPUT_CLASS}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="reg-permanent-address" className={LABEL_CLASS}>
                  Permanent Address
                </label>
                <input
                  id="reg-permanent-address"
                  name="permanent_address_house"
                  type="text"
                  placeholder="Permanent home address"
                  className={INPUT_CLASS}
                />
              </div>

              <div className="space-y-1.5 md:col-span-2">
                <label htmlFor="reg-cv-file" className={LABEL_CLASS}>
                  CV / Resume Upload <span className="font-normal text-slate-400">(Optional)</span>
                </label>
                <input
                  id="reg-cv-file"
                  name="cv_file"
                  type="file"
                  accept={CV_ACCEPT_ATTR}
                  onChange={(event) => {
                    const selected = event.currentTarget.files?.[0];
                    if (!selected) {
                      setClientError(null);
                      return;
                    }
                    const check = validateCvFileMeta(selected);
                    setClientError(check.ok ? null : check.error);
                  }}
                  className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 shadow-xs transition file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-slate-700 hover:file:bg-slate-200 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
                <p className="text-[12px] text-slate-500">
                  Optional. Upload your CV in PDF, DOC, or DOCX format (max 5 MB).
                </p>
              </div>
            </div>
          </section>

          {/* Section 3: Agent Assignment & Portal Password */}
          <section className="border-t border-slate-100 px-6 py-6 sm:px-8 sm:py-7">
            <div className="mb-5">
              <h2 className="text-[15px] font-semibold text-slate-900">
                3. Agent Assignment &amp; Portal Password
              </h2>
              <p className="mt-0.5 text-[13px] text-slate-500">
                Assign your registered agent and set a secure password for your account.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-4 md:col-span-2">
                <label htmlFor="reg-agent" className="flex items-center gap-1.5 text-[13px] font-semibold text-slate-800">
                  <ShieldCheck className="h-4 w-4 text-slate-600" aria-hidden="true" />
                  <span>
                    Agent Name <span className="font-bold text-red-600">*</span>
                  </span>
                </label>
                <select id="reg-agent" name="agent_id" required defaultValue="" className={INPUT_CLASS}>
                  <option value="">Select an Agent</option>
                  {agents.map((agent) => (
                    <option key={agent.id} value={agent.id}>
                      {agent.label}
                    </option>
                  ))}
                </select>
                <p className="text-[12px] text-slate-500">
                  Select the registered agent handling your application (required).
                </p>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="reg-password" className={LABEL_CLASS}>
                  Password <span className="font-bold text-red-600">*</span>
                </label>
                <input
                  id="reg-password"
                  name="password"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  placeholder="Minimum 8 characters"
                  className={INPUT_CLASS}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="reg-password-confirm" className={LABEL_CLASS}>
                  Confirm Password <span className="font-bold text-red-600">*</span>
                </label>
                <input
                  id="reg-password-confirm"
                  name="password_confirmation"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  placeholder="Re-enter your password"
                  className={INPUT_CLASS}
                />
              </div>
            </div>
          </section>

          {/* Clean Card Footer */}
          <div className="flex flex-col-reverse gap-3 border-t border-slate-100 bg-slate-50/70 px-6 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-8">
            <Link
              href="/login"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 shadow-xs transition hover:border-slate-400 hover:bg-slate-50 hover:text-slate-900"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to Login
            </Link>
            <button
              type="submit"
              disabled={pending}
              aria-busy={pending}
              className="inline-flex h-11 cursor-pointer items-center justify-center rounded-lg px-6 text-sm font-semibold text-white shadow-xs transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-60"
              style={{ backgroundColor: "#DC2626" }}
            >
              {pending ? "Creating Account…" : "Complete Registration"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
