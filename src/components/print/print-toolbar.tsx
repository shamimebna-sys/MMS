"use client";

import { Printer } from "lucide-react";

export function PrintToolbar({ title }: { title: string }) {
  return (
    <div className="print:hidden sticky top-0 z-20 flex items-center justify-between border-b border-slate-200 bg-white/95 px-6 py-3 shadow-xs backdrop-blur">
      <p className="text-sm font-semibold text-slate-800">{title}</p>
      <button
        type="button"
        onClick={() => window.print()}
        className="inline-flex h-9 items-center gap-2 rounded-md bg-slate-900 px-4 text-xs font-semibold text-white transition-colors hover:bg-slate-800"
      >
        <Printer className="h-4 w-4" />
        Print / Save as PDF
      </button>
    </div>
  );
}
