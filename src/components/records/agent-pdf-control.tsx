"use client";

import { FileText } from "lucide-react";
import { useState } from "react";
import type { FilterOption } from "@/server/candidate-board";

export function AgentPdfControl({
  agents,
  initialAgentId,
  canSwitchAgents,
  canViewOwnPdf,
}: {
  agents: FilterOption[];
  initialAgentId: string;
  canSwitchAgents: boolean;
  canViewOwnPdf: boolean;
}) {
  const [prevInitialAgentId, setPrevInitialAgentId] = useState(initialAgentId);
  const [selectedAgentId, setSelectedAgentId] = useState(initialAgentId);

  if (initialAgentId !== prevInitialAgentId) {
    setPrevInitialAgentId(initialAgentId);
    setSelectedAgentId(initialAgentId);
  }

  if (!canSwitchAgents) {
    if (!canViewOwnPdf) return null;
    return (
      <div className="flex items-center gap-2">
        <a
          href="/api/exports/pdf?kind=agent-candidate-list"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-[12px] font-medium text-slate-800 transition-colors hover:bg-slate-100"
          title="Open your candidates PDF in a new tab"
        >
          <FileText className="h-3.5 w-3.5 text-slate-600" aria-hidden />
          <span>View</span>
        </a>
      </div>
    );
  }

  const sortedAgents = [...agents].sort((a, b) => a.label.localeCompare(b.label));
  const pdfHref = selectedAgentId
    ? `/api/exports/pdf?kind=agent-candidate-list&agentId=${encodeURIComponent(selectedAgentId)}`
    : "";

  return (
    <div className="flex flex-wrap items-center justify-center gap-1.5">
      <label className="sr-only" htmlFor="agent-pdf-select">
        Select agent for PDF
      </label>
      <select
        id="agent-pdf-select"
        value={selectedAgentId}
        onChange={(e) => setSelectedAgentId(e.target.value)}
        aria-label="Select agent for PDF"
        className="h-8 rounded-md border border-slate-300 bg-white px-2.5 text-[12px] text-slate-800 focus:border-slate-500 focus:outline-none"
      >
        <option value="">Select Agent for PDF...</option>
        {sortedAgents.map((item) => (
          <option key={item.id} value={item.id}>
            {item.label}
          </option>
        ))}
      </select>
      {pdfHref ? (
        <a
          href={pdfHref}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-900 bg-slate-900 px-3 text-[12px] font-medium !text-white transition-colors hover:bg-slate-800"
          title="Open selected agent candidate list PDF in a new tab"
        >
          <FileText className="h-3.5 w-3.5" aria-hidden />
          <span>View</span>
        </a>
      ) : (
        <button
          type="button"
          disabled
          title="Select an agent to view PDF"
          className="inline-flex h-8 cursor-not-allowed items-center gap-1.5 rounded-md border border-slate-200 bg-slate-100 px-3 text-[12px] font-medium text-slate-400"
        >
          <FileText className="h-3.5 w-3.5" aria-hidden />
          <span>View</span>
        </button>
      )}
    </div>
  );
}
