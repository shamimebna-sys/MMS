"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { approvePaymentAction } from "@/app/(workspace)/records/actions";

type PopoverPos = { top: number; right: number };

export function PaymentApprovalButton({
  id,
  status,
  canEdit,
}: {
  id: number;
  status: string;
  canEdit: boolean;
}) {
  const normalized = status.trim().toLowerCase();
  const isApproved = normalized === "a" || normalized === "approved";
  const isRejected = normalized === "r" || normalized === "rejected";

  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<PopoverPos | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useLayoutEffect(() => {
    if (!open) return;
    function place() {
      const btn = buttonRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const top = spaceBelow >= 110 ? rect.bottom + 6 : Math.max(8, rect.top - 96);
      const right = Math.max(8, window.innerWidth - rect.right);
      setPos({ top, right });
    }
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (popoverRef.current?.contains(target) || buttonRef.current?.contains(target)) return;
      setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (isApproved) {
    return (
      <span className="listing-btn listing-btn-sm cursor-default opacity-60" aria-disabled="true">
        Approved
      </span>
    );
  }

  if (!canEdit) return null;

  return (
    <>
      <form ref={formRef} action={approvePaymentAction} className="inline-flex">
        <input type="hidden" name="id" value={id} />
        <button
          ref={buttonRef}
          type="button"
          disabled={isRejected}
          aria-disabled={isRejected || undefined}
          aria-expanded={open}
          onClick={() => {
            if (!isRejected) setOpen((prev) => !prev);
          }}
          className={
            isRejected
              ? "listing-btn listing-btn-sm cursor-not-allowed opacity-50"
              : "inline-flex h-7 cursor-pointer items-center justify-center rounded-md border border-sky-600 bg-sky-600 px-2.5 text-[12px] font-semibold text-white shadow-xs transition-colors hover:border-sky-700 hover:bg-sky-700 active:bg-sky-800"
          }
        >
          Approval
        </button>
      </form>

      {open && pos && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={popoverRef}
              role="dialog"
              aria-label="Confirm payment approval"
              style={{ top: pos.top, right: pos.right }}
              className="fixed z-[120] w-56 rounded-lg border border-slate-200 bg-white p-3 shadow-lg dark:border-slate-700 dark:bg-slate-900"
            >
              <p className="text-[12.5px] font-medium text-slate-900 dark:text-slate-100">Approve this payment?</p>
              <div className="mt-2.5 flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="listing-btn listing-btn-sm"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    formRef.current?.requestSubmit();
                  }}
                  className="inline-flex h-7 cursor-pointer items-center justify-center rounded-md border border-sky-600 bg-sky-600 px-2.5 text-[12px] font-semibold text-white transition-colors hover:border-sky-700 hover:bg-sky-700"
                >
                  Confirm
                </button>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
