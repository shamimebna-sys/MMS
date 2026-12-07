"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { quickAddPositionAction } from "@/app/(workspace)/records/actions";
import type { LicensePositionDraft, LicensePositionOption } from "@/server/license-positions";

export function LicensePositionsEditor({
  options: initialOptions,
  initialRows,
}: {
  options: LicensePositionOption[];
  initialRows: LicensePositionDraft[];
}) {
  const [options, setOptions] = useState<LicensePositionOption[]>(initialOptions);
  const [rows, setRows] = useState<LicensePositionDraft[]>(initialRows);
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [quickError, setQuickError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const selectedIds = new Set(rows.map((row) => row.positionId).filter(Boolean));
  const canAddMore = options.length > selectedIds.size;

  function addRow() {
    setRows((prev) => [...prev, { positionId: "", quantity: "1" }]);
  }

  function updateRow(index: number, patch: Partial<LicensePositionDraft>) {
    setRows((prev) => prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row)));
  }

  function removeRow(index: number) {
    setRows((prev) => prev.filter((_, idx) => idx !== index));
  }

  function handleQuickAdd() {
    const trimmed = newTitle.trim();
    if (!trimmed) {
      setQuickError("Enter a position title.");
      return;
    }
    setQuickError(null);
    startTransition(async () => {
      const result = await quickAddPositionAction(trimmed);
      if (result.error || !result.option) {
        setQuickError(result.error ?? "Could not add position.");
        return;
      }
      const added = result.option;
      setOptions((prev) => {
        if (prev.some((item) => item.id === added.id)) return prev;
        return [...prev, added].sort((a, b) => a.title.localeCompare(b.title));
      });
      setRows((prev) => {
        if (prev.some((row) => row.positionId === added.id)) return prev;
        const emptyIndex = prev.findIndex((row) => !row.positionId);
        if (emptyIndex >= 0) {
          return prev.map((row, idx) =>
            idx === emptyIndex ? { ...row, positionId: added.id, quantity: row.quantity || "1" } : row,
          );
        }
        return [...prev, { positionId: added.id, quantity: "1" }];
      });
      setNewTitle("");
      setShowQuickAdd(false);
    });
  }

  return (
    <section className="record-section">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="record-section-title">Positions &amp; Quantities</h2>
          <p className="record-section-copy">
            Assign employee positions and their approved quantities for this license.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setShowQuickAdd((prev) => !prev);
              setQuickError(null);
            }}
            className="listing-btn"
          >
            <Plus className="h-3.5 w-3.5" />
            New Position
          </button>
          <button
            type="button"
            onClick={addRow}
            disabled={!canAddMore}
            className="listing-btn"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Position
          </button>
        </div>
      </div>

      {showQuickAdd ? (
        <div className="mt-3 rounded-lg border border-[var(--rc-line)] bg-[var(--rc-soft)] p-3">
          <p className="text-[12px] font-medium text-[var(--rc-heading)]">Quick-Add Missing Position</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={newTitle}
              onChange={(event) => setNewTitle(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  handleQuickAdd();
                }
              }}
              placeholder="e.g. Cashier, Driver, Kitchen Assistant"
              aria-label="New position title"
              className="control h-9 min-w-[220px] flex-1 text-[13px]"
            />
            <button
              type="button"
              onClick={handleQuickAdd}
              disabled={pending}
              className="listing-cta h-9 px-3 text-[12.5px]"
            >
              {pending ? "Adding..." : "Save Position"}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowQuickAdd(false);
                setQuickError(null);
              }}
              className="listing-btn h-9"
            >
              Cancel
            </button>
          </div>
          {quickError ? <p className="mt-2 text-[12px] font-medium text-red-600">{quickError}</p> : null}
        </div>
      ) : null}

      <input type="hidden" name="license_positions_present" value="1" />
      <input type="hidden" name="license_positions_json" value={JSON.stringify(rows)} />

      {rows.length === 0 ? (
        <p className="mt-3 rounded-lg border border-dashed border-[var(--rc-line)] bg-[var(--rc-soft)] px-4 py-3 text-[12.5px] text-[var(--rc-muted)]">
          No positions assigned yet. Click <strong>Add Position</strong> to assign one, or <strong>New Position</strong> to create a missing position inline.
        </p>
      ) : (
        <div className="mt-3 space-y-2.5">
          <div className="hidden grid-cols-[minmax(0,1fr)_120px_36px] gap-2.5 px-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--rc-muted)] sm:grid">
            <span>Position</span>
            <span>Quantity</span>
            <span className="sr-only">Remove</span>
          </div>
          {rows.map((row, index) => (
            <div
              key={index}
              className="grid grid-cols-1 items-center gap-2.5 sm:grid-cols-[minmax(0,1fr)_120px_36px]"
            >
              <select
                value={row.positionId}
                onChange={(event) => updateRow(index, { positionId: event.target.value })}
                required
                aria-label={`Position row ${index + 1}`}
                className="control h-9 text-[13px]"
              >
                <option value="">Select Position</option>
                {options.map((option) => {
                  const takenElsewhere = option.id !== row.positionId && selectedIds.has(option.id);
                  return (
                    <option key={option.id} value={option.id} disabled={takenElsewhere}>
                      {option.title}
                    </option>
                  );
                })}
              </select>

              <input
                type="number"
                min="1"
                step="1"
                required
                value={row.quantity}
                onChange={(event) => updateRow(index, { quantity: event.target.value })}
                placeholder="Qty"
                aria-label={`Quantity row ${index + 1}`}
                className="control h-9 text-right text-[13px]"
              />

              <button
                type="button"
                onClick={() => removeRow(index)}
                title="Remove position"
                aria-label={`Remove position row ${index + 1}`}
                className="listing-icon-btn listing-icon-btn-danger justify-self-start sm:justify-self-end"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
