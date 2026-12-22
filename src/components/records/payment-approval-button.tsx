"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { approvePaymentAction, rejectPaymentAction } from "@/app/(workspace)/records/actions";
import { FileValue } from "@/components/media/file-value";
import { isTakaCurrency, parsePositiveExchangeRate } from "@/lib/currency-rate";

type PopoverPos = { top: number; right: number };

export type PaymentApprovalDetails = {
  invoiceNo?: string;
  partyLabel?: string;
  amountLabel?: string;
  currencyId?: number | null;
  currencyLabel?: string;
  paymentMethod?: string;
  paymentDate?: string;
  paymentTime?: string;
  accNo?: string;
  accountName?: string;
  bankName?: string;
  trxNo?: string;
  paymentReceiver?: string;
  paymentReceivedLocation?: string;
  chequeFilePath?: string;
  description?: string;
  initialExchangeRate?: string;
};

export function PaymentApprovalButton({
  id,
  status,
  canEdit,
  currencyId,
  currencyLabel,
  amountLabel,
  initialExchangeRate,
  invoiceNo,
  partyLabel,
  paymentMethod,
  chequeFilePath,
  paymentDate,
  paymentTime,
  accNo,
  accountName,
  bankName,
  trxNo,
  paymentReceiver,
  paymentReceivedLocation,
  description,
}: {
  id: number;
  status: string;
  canEdit: boolean;
} & PaymentApprovalDetails) {
  const normalized = status.trim().toLowerCase();
  const isApproved = normalized === "a" || normalized === "approved";
  const isRejected = normalized === "r" || normalized === "rejected";
  const needsEuroRate = isTakaCurrency({ currencyId, currencyLabel });

  const [open, setOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [pos, setPos] = useState<PopoverPos | null>(null);
  const [rejectPos, setRejectPos] = useState<PopoverPos | null>(null);
  const [exchangeRate, setExchangeRate] = useState(() => {
    const parsed = parsePositiveExchangeRate(initialExchangeRate);
    return parsed != null ? String(initialExchangeRate).trim() : "";
  });
  const [rateError, setRateError] = useState<string | null>(null);
  const [rejectComment, setRejectComment] = useState("");
  const buttonRef = useRef<HTMLButtonElement>(null);
  const rejectButtonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const rejectPopoverRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const rejectFormRef = useRef<HTMLFormElement>(null);

  useLayoutEffect(() => {
    if (!open) return;
    function place() {
      const btn = buttonRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const neededHeight = needsEuroRate ? 470 : 380;
      const top = spaceBelow >= neededHeight ? rect.bottom + 6 : Math.max(8, rect.top - neededHeight);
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
  }, [open, needsEuroRate]);

  useLayoutEffect(() => {
    if (!rejectOpen) return;
    function place() {
      const btn = rejectButtonRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const neededHeight = 250;
      const top = spaceBelow >= neededHeight ? rect.bottom + 6 : Math.max(8, rect.top - neededHeight);
      const right = Math.max(8, window.innerWidth - rect.right);
      setRejectPos({ top, right });
    }
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [rejectOpen]);

  useEffect(() => {
    if (!open && !rejectOpen) return;
    function onPointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (
        popoverRef.current?.contains(target) ||
        buttonRef.current?.contains(target) ||
        rejectPopoverRef.current?.contains(target) ||
        rejectButtonRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
      setRejectOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        setRejectOpen(false);
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, rejectOpen]);

  if (isApproved) {
    return (
      <span className="listing-btn listing-btn-sm cursor-default opacity-60" aria-disabled="true">
        Approved
      </span>
    );
  }

  if (isRejected) {
    return (
      <span className="listing-btn listing-btn-sm cursor-default opacity-60" aria-disabled="true">
        Rejected
      </span>
    );
  }

  if (!canEdit) return null;

  const parsedAmount = Number(String(amountLabel ?? "").replace(/[^\d.-]/g, ""));
  const parsedRate = parsePositiveExchangeRate(exchangeRate);
  const rateValid = !needsEuroRate || parsedRate != null;
  const convertedEurPreview =
    needsEuroRate && Number.isFinite(parsedAmount) && parsedAmount > 0 && parsedRate != null
      ? (parsedAmount / parsedRate).toFixed(2)
      : null;
  const requestedAmountText = `${amountLabel || "0"}${currencyLabel ? ` ${currencyLabel}` : ""}`;

  return (
    <div className="inline-flex items-center gap-1.5">
      <form ref={formRef} action={approvePaymentAction} className="inline-flex">
        <input type="hidden" name="id" value={id} />
        {needsEuroRate ? <input type="hidden" name="exchange_rate" value={exchangeRate} /> : null}
        <button
          ref={buttonRef}
          type="button"
          aria-expanded={open}
          onClick={() => {
            setRateError(null);
            setRejectOpen(false);
            setOpen((prev) => !prev);
          }}
          className="inline-flex h-7 cursor-pointer items-center justify-center rounded-md border border-sky-600 bg-sky-600 px-2.5 text-[12px] font-semibold text-white shadow-xs transition-colors hover:border-sky-700 hover:bg-sky-700 active:bg-sky-800"
        >
          Approval
        </button>
      </form>

      <form ref={rejectFormRef} action={rejectPaymentAction} className="inline-flex">
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="comment" value={rejectComment} />
        <button
          ref={rejectButtonRef}
          type="button"
          aria-expanded={rejectOpen}
          onClick={() => {
            setOpen(false);
            setRejectOpen((prev) => !prev);
          }}
          className="inline-flex h-7 cursor-pointer items-center justify-center rounded-md border border-red-200 bg-red-50 px-2.5 text-[12px] font-semibold text-red-700 transition-colors hover:border-red-300 hover:bg-red-100"
        >
          Reject
        </button>
      </form>

      {open && pos && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={popoverRef}
              role="dialog"
              aria-label="Confirm payment approval"
              style={{ top: pos.top, right: pos.right }}
              className="fixed z-[120] w-96 max-w-[92vw] rounded-lg border border-slate-200 bg-white p-3.5 shadow-xl dark:border-slate-700 dark:bg-slate-900"
            >
              <p className="text-[13px] font-semibold text-slate-900 dark:text-slate-100">Approve this payment?</p>

              <dl className="mt-2.5 grid max-h-[45vh] grid-cols-2 gap-x-3 gap-y-1.5 overflow-y-auto rounded-md border border-slate-200/80 bg-slate-50/80 p-2.5 text-[11.5px] dark:border-slate-700 dark:bg-slate-800/60">
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Invoice No.</dt>
                  <dd className="truncate font-mono font-medium text-slate-900 dark:text-slate-100">
                    {invoiceNo || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Agent / Agency</dt>
                  <dd className="truncate font-medium text-slate-900 dark:text-slate-100">
                    {partyLabel || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Requested Amount</dt>
                  <dd className="font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                    {requestedAmountText}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Currency</dt>
                  <dd className="truncate font-medium text-slate-900 dark:text-slate-100">
                    {currencyLabel || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Payment Method</dt>
                  <dd className="truncate font-medium text-slate-900 dark:text-slate-100">
                    {paymentMethod || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Status</dt>
                  <dd className="font-medium text-slate-900 dark:text-slate-100">{status || "—"}</dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Payment Date</dt>
                  <dd className="font-mono text-slate-900 tabular-nums dark:text-slate-100">
                    {paymentDate || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Payment Time</dt>
                  <dd className="font-mono text-slate-900 tabular-nums dark:text-slate-100">
                    {paymentTime || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">A/C No.</dt>
                  <dd className="truncate font-mono text-slate-900 dark:text-slate-100">{accNo || "—"}</dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">A/C Name</dt>
                  <dd className="truncate text-slate-900 dark:text-slate-100">{accountName || "—"}</dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Bank Name</dt>
                  <dd className="truncate text-slate-900 dark:text-slate-100">{bankName || "—"}</dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Trx No</dt>
                  <dd className="truncate font-mono text-slate-900 dark:text-slate-100">{trxNo || "—"}</dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Payment Receiver</dt>
                  <dd className="truncate text-slate-900 dark:text-slate-100">{paymentReceiver || "—"}</dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Received Location</dt>
                  <dd className="truncate text-slate-900 dark:text-slate-100">
                    {paymentReceivedLocation || "—"}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-slate-500 dark:text-slate-400">Description</dt>
                  <dd className="break-words text-slate-900 dark:text-slate-100">{description || "—"}</dd>
                </div>
                <div className="col-span-2 flex items-center justify-between gap-2 border-t border-slate-200/70 pt-1.5 dark:border-slate-700">
                  <dt className="text-slate-500 dark:text-slate-400">Payment Document (Cheque)</dt>
                  <dd>
                    {chequeFilePath ? (
                      <FileValue value={chequeFilePath} className="h-7 w-7 rounded object-cover" />
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </dd>
                </div>
              </dl>

              {needsEuroRate ? (
                <div className="mt-2.5 space-y-1.5">
                  <label className="block text-[11.5px] font-medium text-slate-700 dark:text-slate-300">
                    Euro Rate (1 EUR = ? BDT) <span className="text-red-600">*</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={exchangeRate}
                      onChange={(e) => {
                        setExchangeRate(e.target.value);
                        setRateError(null);
                      }}
                      placeholder="e.g. 125.00"
                      className="control mt-1 h-8 w-full px-2 text-[12.5px] tabular-nums"
                    />
                  </label>
                  {convertedEurPreview ? (
                    <p className="text-[11.5px] font-medium text-emerald-700 tabular-nums dark:text-emerald-400">
                      Converted EUR: {convertedEurPreview} EUR
                    </p>
                  ) : null}
                  {rateError ? <p className="text-[11.5px] text-red-600">{rateError}</p> : null}
                </div>
              ) : null}
              <div className="mt-3 flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="listing-btn listing-btn-sm"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!rateValid}
                  aria-disabled={!rateValid || undefined}
                  onClick={() => {
                    if (!rateValid) {
                      setRateError("Enter a valid positive Euro rate.");
                      return;
                    }
                    setOpen(false);
                    formRef.current?.requestSubmit();
                  }}
                  className={
                    rateValid
                      ? "inline-flex h-7 cursor-pointer items-center justify-center rounded-md border border-sky-600 bg-sky-600 px-2.5 text-[12px] font-semibold text-white transition-colors hover:border-sky-700 hover:bg-sky-700"
                      : "inline-flex h-7 cursor-not-allowed items-center justify-center rounded-md border border-sky-400 bg-sky-400 px-2.5 text-[12px] font-semibold text-white opacity-55"
                  }
                >
                  Confirm
                </button>
              </div>
            </div>,
            document.body,
          )
        : null}

      {rejectOpen && rejectPos && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={rejectPopoverRef}
              role="dialog"
              aria-label="Confirm payment rejection"
              style={{ top: rejectPos.top, right: rejectPos.right }}
              className="fixed z-[120] w-80 max-w-[92vw] rounded-lg border border-slate-200 bg-white p-3.5 shadow-xl dark:border-slate-700 dark:bg-slate-900"
            >
              <p className="text-[13px] font-semibold text-slate-900 dark:text-slate-100">Reject this payment?</p>
              <p className="mt-1 text-[12px] text-slate-600 tabular-nums dark:text-slate-300">
                Invoice: <span className="font-mono font-medium text-slate-900 dark:text-slate-100">{invoiceNo || "—"}</span> · Amount:{" "}
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{requestedAmountText}</span>
              </p>

              <label className="mt-2.5 block text-[11.5px] font-medium text-slate-700 dark:text-slate-300">
                Comment / Reason (optional)
                <textarea
                  rows={3}
                  maxLength={255}
                  value={rejectComment}
                  onChange={(e) => setRejectComment(e.target.value)}
                  placeholder="Optional rejection reason..."
                  className="control mt-1 w-full px-2.5 py-1.5 text-[12.5px]"
                />
              </label>

              <div className="mt-3 flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setRejectOpen(false)}
                  className="listing-btn listing-btn-sm"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRejectOpen(false);
                    rejectFormRef.current?.requestSubmit();
                  }}
                  className="inline-flex h-7 cursor-pointer items-center justify-center rounded-md border border-red-600 bg-red-600 px-2.5 text-[12px] font-semibold text-white transition-colors hover:border-red-700 hover:bg-red-700"
                >
                  Confirm Reject
                </button>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
