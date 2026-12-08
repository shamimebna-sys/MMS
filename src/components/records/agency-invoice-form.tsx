"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { BreadFormShell, type FormActionState } from "@/components/records/bread-form-shell";
import { DefaultDateTimeInput } from "@/components/records/default-date-time-input";
import { FormModal } from "@/components/records/form-modal";
import {
  AGENCY_INVOICE_SERVICE_OPTIONS,
  AGENCY_INVOICE_STATUS_OPTIONS,
  calculateAgencyInvoiceLine,
  calculateAgencyInvoiceTotals,
} from "@/lib/agency-invoice";
import type { AgencyInvoiceFormData, AgencyInvoiceLineDraft } from "@/server/agency-invoice-form";

function formatMoney(value: number): string {
  return (Number.isFinite(value) ? value : 0).toFixed(2);
}

export function AgencyInvoiceForm({
  data,
  backHref,
  action,
  error,
  modal = true,
}: {
  data: AgencyInvoiceFormData;
  backHref: string;
  action: (state: FormActionState | undefined, formData: FormData) => Promise<FormActionState>;
  error?: string;
  modal?: boolean;
}) {
  const { values, companies, countries, candidates } = data;
  const isEdit = values.id != null;

  const [selectedCandidates, setSelectedCandidates] = useState<string[]>(values.candidateIds);
  const [candidateSearch, setCandidateSearch] = useState("");
  const [lines, setLines] = useState<AgencyInvoiceLineDraft[]>(values.lines);

  const selectedSet = new Set(selectedCandidates);
  const candidateById = new Map(candidates.map((c) => [c.id, c]));
  const needle = candidateSearch.trim().toLowerCase();
  const availableCandidates = candidates.filter(
    (c) => !selectedSet.has(c.id) && (!needle || c.label.toLowerCase().includes(needle)),
  );

  function addCandidate(candidateId: string) {
    if (!candidateId || selectedSet.has(candidateId)) return;
    setSelectedCandidates((prev) => [...prev, candidateId]);
    setCandidateSearch("");
  }

  function removeCandidate(candidateId: string) {
    setSelectedCandidates((prev) => prev.filter((id) => id !== candidateId));
  }

  function updateLine(index: number, patch: Partial<Pick<AgencyInvoiceLineDraft, "quantity" | "unitPrice">>) {
    setLines((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  const computedLines = lines.map((line) => ({
    line,
    calc: calculateAgencyInvoiceLine({
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      vatRate: line.vatRate,
    }),
  }));
  const totals = calculateAgencyInvoiceTotals(lines);

  const hiddenInputs = (
    <>
      <input type="hidden" name="slug" value="invoices" />
      {values.id != null ? <input type="hidden" name="id" value={String(values.id)} /> : null}
      <input type="hidden" name="return_to" value={backHref} />
      {selectedCandidates.map((cid) => (
        <input key={`cand-${cid}`} type="hidden" name="candidate_ids" value={cid} />
      ))}
    </>
  );

  const body = (
    <div className="space-y-6">
      <section className="record-section">
        <h2 className="record-section-title">Invoice</h2>
        <p className="record-section-copy">Enter invoice header details and select agency candidates.</p>

        {/* Row 1: Invoice No *, Issue Date *, Company */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="record-field">
            <label htmlFor="ai-invoice-no" className="record-label">
              Invoice No <span className="record-required text-red-600 font-bold ml-0.5">*</span>
            </label>
            <input
              id="ai-invoice-no"
              name="invoice_no"
              type="text"
              required
              defaultValue={values.invoiceNo}
              className="control"
            />
          </div>

          <div className="record-field">
            <label htmlFor="ai-issue-date" className="record-label">
              Issue Date <span className="record-required text-red-600 font-bold ml-0.5">*</span>
            </label>
            <DefaultDateTimeInput
              id="ai-issue-date"
              name="issue_date"
              type="date"
              required
              defaultValue={values.issueDate}
              autoFill={!isEdit && !values.issueDate}
              className="control"
            />
          </div>

          <div className="record-field">
            <label htmlFor="ai-company" className="record-label">
              Company
            </label>
            <select id="ai-company" name="companier_id" defaultValue={values.companierId} className="control">
              <option value="">— Select Company —</option>
              {companies.map((company) => (
                <option key={company.id} value={company.id}>
                  {company.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Row 2: Owner Name, Service, Status */}
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="record-field">
            <label htmlFor="ai-owner-name" className="record-label">
              Owner Name
            </label>
            <input
              id="ai-owner-name"
              name="owner_name"
              type="text"
              defaultValue={values.ownerName}
              placeholder="Owner name"
              className="control"
            />
          </div>

          <div className="record-field">
            <label htmlFor="ai-service" className="record-label">
              Service
            </label>
            <select id="ai-service" name="service" defaultValue={values.service || "New"} className="control">
              {AGENCY_INVOICE_SERVICE_OPTIONS.map((service) => (
                <option key={service} value={service}>
                  {service}
                </option>
              ))}
            </select>
          </div>

          <div className="record-field">
            <label htmlFor="ai-status" className="record-label">
              Status
            </label>
            <select id="ai-status" name="status" defaultValue={values.status || "A"} className="control">
              {AGENCY_INVOICE_STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Row 3: Country */}
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="record-field">
            <label htmlFor="ai-country" className="record-label">
              Country
            </label>
            <select id="ai-country" name="country_id" defaultValue={values.countryId} className="control">
              <option value="">— Select Country —</option>
              {countries.map((country) => (
                <option key={country.id} value={country.id}>
                  {country.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Row 4: Candidates (full width) */}
        <div className="mt-4">
          <label htmlFor="ai-candidates-select" className="record-label">
            Candidates
          </label>
          <div className="space-y-2">
            {selectedCandidates.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {selectedCandidates.map((cid) => (
                  <span
                    key={cid}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[var(--rc-line)] bg-[var(--rc-soft)] px-2.5 py-1 text-[12px] font-medium text-[var(--rc-heading)]"
                  >
                    <span>{candidateById.get(cid)?.label ?? `Candidate #${cid}`}</span>
                    <button
                      type="button"
                      onClick={() => removeCandidate(cid)}
                      aria-label={`Remove candidate ${cid}`}
                      className="rounded p-0.5 text-[var(--rc-muted)] hover:bg-black/5 hover:text-foreground"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
              <input
                type="text"
                value={candidateSearch}
                onChange={(e) => setCandidateSearch(e.target.value)}
                placeholder="Filter agency candidates..."
                className="control"
              />
              <select
                id="ai-candidates-select"
                value=""
                onChange={(e) => addCandidate(e.target.value)}
                className="control"
              >
                <option value="">
                  {availableCandidates.length === 0
                    ? candidates.length === 0
                      ? "No candidates found for this agency"
                      : "All matching candidates selected"
                    : `Select candidate to add (${availableCandidates.length} available)`}
                </option>
                {availableCandidates.map((cand) => (
                  <option key={cand.id} value={cand.id}>
                    {cand.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </section>

      {/* Invoice Details 16-Row Line-Item Table */}
      <section className="record-section">
        <h2 className="record-section-title">Invoice Details</h2>
        <p className="record-section-copy">
          Enter quantities and unit prices. Sub Total, VAT Amount, and Grand Total update automatically.
        </p>

        <div className="overflow-x-auto rounded-lg border border-[var(--rc-line)] bg-[var(--rc-card)]">
          <table className="w-full min-w-[760px] border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-[var(--rc-line)] bg-[var(--rc-soft)] text-[11px] font-semibold uppercase tracking-wide text-[var(--rc-muted)]">
                <th className="px-3 py-2.5">Description</th>
                <th className="w-[95px] px-2 py-2.5 text-right">Quantity</th>
                <th className="w-[120px] px-2 py-2.5 text-right">Unit Price</th>
                <th className="w-[115px] px-2 py-2.5 text-right">Sub Total</th>
                <th className="w-[95px] px-2 py-2.5 text-right">VAT Rate(%)</th>
                <th className="w-[115px] px-2 py-2.5 text-right">VAT Amount</th>
                <th className="w-[120px] px-3 py-2.5 text-right">Sub Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--rc-line)]">
              {computedLines.map(({ line, calc }, index) => (
                <tr key={line.description} className="hover:bg-[var(--rc-soft)]/50">
                  <td className="px-3 py-2 font-medium text-[var(--rc-heading)]">
                    <input type="hidden" name="line_description" value={line.description} />
                    <input type="hidden" name="line_vat_rate" value={String(line.vatRate)} />
                    <span>{line.description}</span>
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      type="number"
                      name="line_quantity"
                      min="0"
                      step="1"
                      value={line.quantity}
                      onChange={(e) => updateLine(index, { quantity: e.target.value })}
                      placeholder="0"
                      aria-label={`${line.description} quantity`}
                      className="control h-8 px-2 text-right font-mono text-[12.5px]"
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      type="number"
                      name="line_unit_price"
                      min="0"
                      step="0.01"
                      value={line.unitPrice}
                      onChange={(e) => updateLine(index, { unitPrice: e.target.value })}
                      placeholder="0.00"
                      aria-label={`${line.description} unit price`}
                      className="control h-8 px-2 text-right font-mono text-[12.5px]"
                    />
                  </td>
                  <td className="whitespace-nowrap px-2 py-2 text-right font-mono text-[12.5px]">
                    {formatMoney(calc.subTotal)}
                  </td>
                  <td className="whitespace-nowrap px-2 py-2 text-right font-mono text-[12.5px] text-[var(--rc-muted)]">
                    {line.vatRate}
                  </td>
                  <td className="whitespace-nowrap px-2 py-2 text-right font-mono text-[12.5px]">
                    {formatMoney(calc.vatAmount)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-[12.5px] font-semibold">
                    {formatMoney(calc.lineTotal)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-[var(--rc-line)] bg-[var(--rc-soft)] font-semibold text-[var(--rc-heading)]">
                <td colSpan={3} className="px-3 py-2.5 text-right text-[13px]">
                  Total:
                </td>
                <td className="whitespace-nowrap px-2 py-2.5 text-right font-mono text-[13px]">
                  {formatMoney(totals.subTotal)}
                </td>
                <td className="px-2 py-2.5" />
                <td className="whitespace-nowrap px-2 py-2.5 text-right font-mono text-[13px]">
                  {formatMoney(totals.vatAmount)}
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-[13.5px] font-bold">
                  {formatMoney(totals.grandTotal)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    </div>
  );

  const shell = (
    <BreadFormShell
      action={action}
      initialError={error}
      className={modal ? "form-modal-form" : "record-card create-form"}
      bodyClassName={modal ? "form-modal-body" : "record-card-body"}
      alertClassName={modal ? "record-alert form-modal-alert" : "record-alert mb-4"}
      footerClassName={modal ? "form-modal-footer" : "record-footer"}
      backHref={backHref}
      premium
      hiddenInputs={hiddenInputs}
    >
      {body}
    </BreadFormShell>
  );

  if (!modal) return shell;

  return (
    <FormModal
      title={isEdit ? "Edit Invoice" : "Add Invoice"}
      description={isEdit ? "Update invoice details and line items." : "Create a new agency invoice with VAT line-item calculations."}
      closeHref={backHref}
      panelClassName="create-form max-w-5xl"
    >
      {shell}
    </FormModal>
  );
}
