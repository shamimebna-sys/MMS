"use client";

import { Download, Maximize2, Minus, PanelLeft, Plus, Printer, RotateCcw } from "lucide-react";
import { useState, type ReactNode } from "react";

const MIN_ZOOM = 50;
const MAX_ZOOM = 175;
const STEP = 10;

export function PdfViewerShell({
  title,
  downloadHref,
  downloadFilename,
  pageCount = 1,
  children,
}: {
  title: string;
  downloadHref?: string;
  downloadFilename?: string;
  pageCount?: number;
  children: ReactNode;
}) {
  const [zoom, setZoom] = useState(100);
  const [showSidebar, setShowSidebar] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const zoomOut = () => setZoom((z) => Math.max(MIN_ZOOM, z - STEP));
  const zoomIn = () => setZoom((z) => Math.min(MAX_ZOOM, z + STEP));
  const resetZoom = () => setZoom(100);
  const fitPage = () => setZoom(90);

  async function handleDownload() {
    if (!downloadHref || downloading) return;
    setDownloading(true);
    let objectUrl: string | null = null;
    try {
      const separator = downloadHref.includes("?") ? "&" : "?";
      const response = await fetch(`${downloadHref}${separator}_t=${Date.now()}`, {
        cache: "no-store",
        credentials: "same-origin",
      });
      if (!response.ok) throw new Error("Failed to download PDF");
      const blob = await response.blob();
      objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = downloadFilename || `${title.replace(/[^A-Za-z0-9_-]+/g, "-")}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } finally {
      if (objectUrl) {
        const toRevoke = objectUrl;
        window.setTimeout(() => URL.revokeObjectURL(toRevoke), 1000);
      }
      setDownloading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#525659] text-black print:block print:min-h-0 print:bg-white">
      {/* PDF-Viewer-Style Top Bar (hidden on print) */}
      <header className="print:hidden sticky top-0 z-30 flex h-12 shrink-0 items-center justify-between gap-3 bg-[#323639] px-3 text-slate-100 shadow-md">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setShowSidebar((v) => !v)}
            title="Toggle page thumbnails"
            aria-label="Toggle page thumbnails"
            className={`inline-flex h-8 w-8 items-center justify-center rounded transition-colors hover:bg-white/10 ${showSidebar ? "bg-white/15 text-white" : "text-slate-200"}`}
          >
            <PanelLeft className="h-4 w-4" />
          </button>
          <span className="truncate text-[13px] font-medium text-white">{title}</span>
        </div>

        <div className="flex items-center gap-1.5 text-[12px]">
          <span className="rounded bg-black/30 px-2 py-1 font-mono text-[11.5px] text-slate-100">1 / {pageCount}</span>
          <span className="mx-1 h-4 w-px bg-white/20" aria-hidden="true" />
          <button
            type="button"
            onClick={zoomOut}
            disabled={zoom <= MIN_ZOOM}
            title="Zoom out"
            aria-label="Zoom out"
            className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-200 transition-colors hover:bg-white/10 disabled:opacity-40"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <span className="w-12 rounded bg-black/30 py-1 text-center font-mono text-[11.5px] text-white">{zoom}%</span>
          <button
            type="button"
            onClick={zoomIn}
            disabled={zoom >= MAX_ZOOM}
            title="Zoom in"
            aria-label="Zoom in"
            className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-200 transition-colors hover:bg-white/10 disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={fitPage}
            title="Fit to page"
            aria-label="Fit to page"
            className="ml-0.5 inline-flex h-7 items-center gap-1 rounded px-2 text-[11.5px] text-slate-200 transition-colors hover:bg-white/10"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Fit</span>
          </button>
          <button
            type="button"
            onClick={resetZoom}
            title="Reset zoom to 100%"
            aria-label="Reset zoom"
            className="inline-flex h-7 items-center gap-1 rounded px-2 text-[11.5px] text-slate-200 transition-colors hover:bg-white/10"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Reset</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {downloadHref ? (
            <button
              type="button"
              onClick={handleDownload}
              disabled={downloading}
              title="Download PDF"
              className="inline-flex h-8 items-center gap-1.5 rounded bg-white/10 px-2.5 text-[12px] font-medium text-white transition-colors hover:bg-white/20 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{downloading ? "Downloading..." : "Download PDF"}</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => window.print()}
            title="Print"
            className="inline-flex h-8 items-center gap-1.5 rounded bg-[#1b2845] px-3 text-[12px] font-medium text-white ring-1 ring-white/20 transition-colors hover:bg-[#24365c]"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print</span>
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 print:block">
        {showSidebar ? (
          <aside className="print:hidden w-44 shrink-0 border-r border-black/30 bg-[#3c4043] p-4">
            <div className="flex flex-col items-center gap-4">
              {Array.from({ length: Math.max(1, pageCount) }, (_, idx) => (
                <div key={idx + 1} className="flex flex-col items-center gap-2">
                  <div
                    className={`flex h-36 w-28 flex-col justify-between rounded-sm bg-white p-2 shadow ${
                      idx === 0 ? "ring-2 ring-sky-400" : "ring-1 ring-white/20"
                    }`}
                  >
                    <div className="h-3 w-full rounded-[1px] bg-[#1b2845]" />
                    <div className="space-y-1">
                      <div className="h-1.5 w-3/4 bg-slate-300" />
                      <div className="h-1.5 w-1/2 bg-slate-200" />
                    </div>
                    <div className="h-6 w-full border border-slate-300" />
                    <div className="flex justify-end">
                      <div className="h-2.5 w-10 bg-[#1b2845]" />
                    </div>
                  </div>
                  <span className="text-[11px] font-medium text-slate-200">{idx + 1}</span>
                </div>
              ))}
            </div>
          </aside>
        ) : null}

        <div className="flex-1 overflow-auto px-4 py-6 print:overflow-visible print:p-0">
          <div
            className="mx-auto origin-top transition-transform duration-150 print:!transform-none"
            style={{ transform: zoom === 100 ? undefined : `scale(${zoom / 100})` }}
          >
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
