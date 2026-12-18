"use client";

import {
  BookOpen,
  Copy,
  CreditCard,
  FileCheck2,
  FileText,
  Globe,
  GraduationCap,
  Heart,
  IdCard,
  Send,
  ShieldCheck,
  User,
} from "lucide-react";
import Link from "next/link";
import { journeyStepVisual, type JourneyCompletion } from "@/lib/candidate-journey-status";

export type JourneyStep = {
  step: number;
  label: string;
  href: string;
  completionKey?: keyof JourneyCompletion;
};

function StepIcon({ step, active, label }: { step: number; active: boolean; label: string }) {
  const className = active
    ? "h-[18px] w-[18px] shrink-0 text-white"
    : "h-[18px] w-[18px] shrink-0 text-slate-400 transition-colors group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300";

  if (label === "Immigration Recipe") {
    return <FileCheck2 className={className} strokeWidth={1.9} />;
  }
  if (label === "Visa Immigration") {
    return <Globe className={className} strokeWidth={1.9} />;
  }
  if (label === "Manpower") {
    return <GraduationCap className={className} strokeWidth={1.9} />;
  }
  if (label === "Flight Schedule") {
    return <Send className={className} strokeWidth={1.9} />;
  }
  if (label === "ARC") {
    return <IdCard className={className} strokeWidth={1.9} />;
  }
  if (label === "Labour Contract") {
    return <FileText className={className} strokeWidth={1.9} />;
  }
  if (label === "Document") {
    return <Copy className={className} strokeWidth={1.9} />;
  }
  if (label === "Payment") {
    return <CreditCard className={className} strokeWidth={1.9} />;
  }

  switch (step) {
    case 1:
      return <User className={className} strokeWidth={1.9} />;
    case 2:
      return <BookOpen className={className} strokeWidth={1.9} />;
    case 3:
      return <ShieldCheck className={className} strokeWidth={1.9} />;
    case 4:
      return <Heart className={className} strokeWidth={1.9} />;
    case 5:
      return <Globe className={className} strokeWidth={1.9} />;
    case 6:
      return <GraduationCap className={className} strokeWidth={1.9} />;
    case 7:
      return <Send className={className} strokeWidth={1.9} />;
    case 8:
      return <IdCard className={className} strokeWidth={1.9} />;
    case 9:
      return <FileText className={className} strokeWidth={1.9} />;
    case 10:
      return <Copy className={className} strokeWidth={1.9} />;
    case 11:
      return <CreditCard className={className} strokeWidth={1.9} />;
    default:
      return <FileText className={className} strokeWidth={1.9} />;
  }
}

export function CandidateJourney({
  step,
  steps,
  completion,
}: {
  step: number;
  steps: JourneyStep[];
  completion?: JourneyCompletion;
}) {
  return (
    <nav
      aria-label="Navigation steps"
      className="rounded-2xl border border-[var(--rc-line)] bg-[var(--rc-card)] p-4 shadow-sm"
    >
      <p className="px-2 pb-3 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
        Navigation Steps
      </p>
      <ol className="space-y-1.5">
        {steps.map((item) => {
          const visual = journeyStepVisual(item.step, step, completion, item.completionKey);
          const active = item.step === step;
          return (
            <li key={item.step}>
              <Link
                href={item.href}
                aria-current={active ? "step" : undefined}
                data-step-state={visual}
                title={item.label}
                className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left outline-none transition-all focus-visible:ring-2 focus-visible:ring-blue-500/40 ${
                  active
                    ? "bg-gradient-to-r from-[#2563eb] to-[#1d4ed8] text-white shadow-[0_10px_22px_-10px_rgba(37,99,235,0.75)]"
                    : "bg-transparent text-slate-800 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-white/5"
                }`}
              >
                <StepIcon step={item.step} active={active} label={item.label} />
                <span
                  className={`min-w-0 flex-1 truncate text-[13.5px] font-semibold ${
                    active ? "text-white" : "text-slate-800 dark:text-slate-200"
                  }`}
                >
                  {item.label}
                </span>
                <span
                  aria-hidden
                  className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11.5px] font-semibold tabular-nums ${
                    active
                      ? "bg-white/20 text-white"
                      : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                  }`}
                >
                  {item.step}
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
