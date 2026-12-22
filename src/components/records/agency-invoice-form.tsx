"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, X } from "lucide-react";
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
  const [selectedCountries, setSelectedCountries] = useState<string[]>(
    values.countryIds.length > 0 ? values.countryIds : values.countryId ? [values.countryId] : [],
  );
  const [countryDropdownOpen, setCountryDropdownOpen] = useState(false);
  const [countrySearch, setCountrySearch] = useState("");
  const countryBoxRef = useRef<HTMLDivElement>(null);
  const [lines, setLines] = useState<AgencyInvoiceLineDraft[]>(values.lines);

  useEffect(() => {
    if (!countryDropdownOpen) return;
    function onPointerDown(event: MouseEvent) {
      if (countryBoxRef.current && !countryBoxRef.current.contains(event.target as Node)) {
        setCountryDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [countryDropdownOpen]);

  const selectedCountrySet = new Set(selectedCountries);
  const countryById = new Map(countries.map((c) => [c.id, c]));
  const countryNeedle = countrySearch.trim().toLowerCase();
  const filteredCountries = countryNeedle
    ? countries.filter((c) => c.label.toLowerCase().includes(countryNeedle))
    : countries;

  function toggleCountry(countryId: string) {
    setSelectedCountries((prev) =>
      prev.includes(countryId) ? prev.filter((id) => id !== countryId) : [...prev, countryId],
    );
  }

  function removeCountry(countryId: string) {
    setSelectedCountries((prev) => prev.filter((id) => id !== countryId));
  }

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
      {selectedCountries.map((cid) => (
        <input key={`country-${cid}`} type="hidden" name="country_ids" value={cid} />
      ))}
    </>
  );

  const activeLineCount = computedLines.filter(
    ({ line, calc }) => Number(line.quantity) > 0 || Number(line.unitPrice) > 0 || calc.lineTotal > 0,
  ).length;

  const inputCls =
    "h-10 w-full rounded-lg border border-slate-200 bg-slate-50/40 px-3 text-[13px] text-slate-900 tabular-nums transition placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10";
  const labelCls = "mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-500";

  const body = (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_290px]">
      {/* Main Left Column: Header Details + Line-Item Ledger */}
      <div className="min-w-0 space-y-6">
        <section className="rounded-xl border border-slate-200/80 bg-white p-5">
          <div className="mb-4 flex items-baseline justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-[13px] font-semibold tracking-tight text-slate-900">Invoice</h2>
              <p className="mt-0.5 text-[12px] text-slate-500">Header details and agency candidate assignment.</p>
            </div>
          </div>

          {/* Row 1: Invoice No *, Issue Date *, Company */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label htmlFor="ai-invoice-no" className={labelCls}>
                Invoice No <span className="text-red-600">*</span>
              </label>
              <input
                id="ai-invoice-no"
                name="invoice_no"
                type="text"
                required
                defaultValue={values.invoiceNo}
                className={inputCls}
              />
            </div>

            <div>
              <label htmlFor="ai-issue-date" className={labelCls}>
                Issue Date <span className="text-red-600">*</span>
              </label>
              <DefaultDateTimeInput
                id="ai-issue-date"
                name="issue_date"
                type="date"
                required
                defaultValue={values.issueDate}
                autoFill={!isEdit && !values.issueDate}
                className={inputCls}
              />
            </div>

            <div>
              <label htmlFor="ai-company" className={labelCls}>
                Company
              </label>
              <select id="ai-company" name="companier_id" defaultValue={values.companierId} className={inputCls}>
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
            <div>
              <label htmlFor="ai-owner-name" className={labelCls}>
                Owner Name
              </label>
              <input
                id="ai-owner-name"
                name="owner_name"
                type="text"
                defaultValue={values.ownerName}
                placeholder="Owner name"
                className={inputCls}
              />
            </div>

            <div>
              <label htmlFor="ai-service" className={labelCls}>
                Service
              </label>
              <select id="ai-service" name="service" defaultValue={values.service || "New"} className={inputCls}>
                {AGENCY_INVOICE_SERVICE_OPTIONS.map((service) => (
                  <option key={service} value={service}>
                    {service}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="ai-status" className={labelCls}>
                Status
              </label>
              <select id="ai-status" name="status" defaultValue={values.status || "A"} className={inputCls}>
                {AGENCY_INVOICE_STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Row 3: Country + Candidates */}
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
            <div ref={countryBoxRef} className="relative">
              <label htmlFor="ai-country" className={labelCls}>
                Country
              </label>
              <button
                id="ai-country"
                type="button"
                aria-expanded={countryDropdownOpen}
                onClick={() => setCountryDropdownOpen((prev) => !prev)}
                className={`${inputCls} flex items-center justify-between gap-2 text-left`}
              >
                <span className="truncate">
                  {selectedCountries.length === 0
                    ? "— Select Countries —"
                    : selectedCountries.length === 1
                      ? countryById.get(selectedCountries[0]!)?.label ?? "1 country selected"
                      : `${selectedCountries.length} countries selected`}
                </span>
                <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
              </button>

              {countryDropdownOpen ? (
                <div className="absolute left-0 right-0 z-30 mt-1.5 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
                  <div className="flex items-center gap-2 border-b border-slate-100 p-2">
                    <input
                      type="text"
                      value={countrySearch}
                      onChange={(e) => setCountrySearch(e.target.value)}
                      placeholder="Filter countries..."
                      className="h-8 w-full rounded-md border border-slate-200 bg-slate-50/50 px-2.5 text-[12.5px] text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none"
                    />
                    {selectedCountries.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => setSelectedCountries([])}
                        className="shrink-0 rounded-md px-2 py-1 text-[11.5px] font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                      >
                        Clear
                      </button>
                    ) : null}
                  </div>
                  <div className="max-h-52 overflow-y-auto p-1.5">
                    {filteredCountries.length === 0 ? (
                      <p className="px-2.5 py-2 text-[12px] text-slate-400">No countries match filter.</p>
                    ) : (
                      filteredCountries.map((country) => {
                        const checked = selectedCountrySet.has(country.id);
                        return (
                          <label
                            key={country.id}
                            className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px] text-slate-700 transition hover:bg-slate-50"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleCountry(country.id)}
                              className="h-3.5 w-3.5 rounded border-slate-300 text-red-600 focus:ring-red-500/20"
                            />
                            <span className="truncate">{country.label}</span>
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>
              ) : null}
            </div>

            <div className="md:col-span-2">
              <label htmlFor="ai-candidates-select" className={labelCls}>
                Candidates
              </label>
              <div className="flex flex-col divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-slate-50/40 transition focus-within:border-slate-400 focus-within:bg-white focus-within:ring-2 focus-within:ring-slate-900/10 sm:flex-row sm:divide-x sm:divide-y-0">
                <input
                  type="text"
                  value={candidateSearch}
                  onChange={(e) => setCandidateSearch(e.target.value)}
                  placeholder="Filter candidates..."
                  className="h-10 w-full bg-transparent px-3 text-[13px] text-slate-900 placeholder:text-slate-400 focus:outline-none sm:w-[42%]"
                />
                <select
                  id="ai-candidates-select"
                  value=""
                  onChange={(e) => addCandidate(e.target.value)}
                  className="h-10 w-full bg-transparent px-3 text-[13px] text-slate-900 focus:outline-none sm:w-[58%]"
                >
                  <option value="">
                    {availableCandidates.length === 0
                      ? candidates.length === 0
                        ? "No candidates found for this agency"
                        : needle
                          ? "No candidates match filter"
                          : "All candidates selected"
                      : `Select candidate to add (${availableCandidates.length})`}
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

          {selectedCountries.length > 0 || selectedCandidates.length > 0 ? (
            <div className="mt-3 flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
              {selectedCountries.map((cid) => (
                <span
                  key={`chip-country-${cid}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[12px] font-medium text-slate-700"
                >
                  <span>{countryById.get(cid)?.label ?? `Country #${cid}`}</span>
                  <button
                    type="button"
                    onClick={() => removeCountry(cid)}
                    aria-label={`Remove country ${cid}`}
                    className="rounded-full p-0.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
              {selectedCandidates.map((cid) => (
                <span
                  key={cid}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[12px] font-medium text-slate-700"
                >
                  <span>{candidateById.get(cid)?.label ?? `Candidate #${cid}`}</span>
                  <button
                    type="button"
                    onClick={() => removeCandidate(cid)}
                    aria-label={`Remove candidate ${cid}`}
                    className="rounded-full p-0.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          ) : null}
        </section>

        {/* Invoice Details Line-Item Ledger */}
        <section className="overflow-hidden rounded-xl border border-slate-200/80 bg-white">
          <div className="flex items-baseline justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
            <div>
              <h2 className="text-[13px] font-semibold tracking-tight text-slate-900">Invoice Details</h2>
              <p className="mt-0.5 text-[12px] text-slate-500">
                Editable quantity &amp; unit price with live VAT calculation.
              </p>
            </div>
          </div>

          <div className="min-w-0 overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-left text-[13px]">
              <thead className="sticky top-0 z-10 bg-slate-50">
                <tr className="border-b border-slate-200/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="min-w-[240px] whitespace-nowrap px-4 py-2.5 text-left">Description</th>
                  <th className="w-24 whitespace-nowrap px-2.5 py-2.5 text-right">Qty</th>
                  <th className="w-28 whitespace-nowrap px-2.5 py-2.5 text-right">Price</th>
                  <th className="w-28 whitespace-nowrap px-3 py-2.5 text-right">Subtotal</th>
                  <th className="w-20 whitespace-nowrap px-2.5 py-2.5 text-right">VAT %</th>
                  <th className="w-28 whitespace-nowrap px-3 py-2.5 text-right">VAT</th>
                  <th className="w-28 whitespace-nowrap px-4 py-2.5 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {computedLines.map(({ line, calc }, index) => (
                  <tr key={line.description} className="transition-colors hover:bg-slate-50/80">
                    <td className="px-4 py-2 font-medium text-slate-800">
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
                        className="h-9 w-full rounded-md border border-slate-200 bg-slate-50/50 px-2 text-right text-[12.5px] text-slate-900 tabular-nums transition focus:border-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10"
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
                        className="h-9 w-full rounded-md border border-slate-200 bg-slate-50/50 px-2 text-right text-[12.5px] text-slate-900 tabular-nums transition focus:border-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                      />
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2 text-right text-[12.5px] text-slate-600 tabular-nums">
                      {formatMoney(calc.subTotal)}
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-right text-[12px] text-slate-500 tabular-nums">
                      {line.vatRate}%
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2 text-right text-[12.5px] text-slate-600 tabular-nums">
                      {formatMoney(calc.vatAmount)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2 text-right text-[12.5px] font-semibold text-slate-900 tabular-nums">
                      {formatMoney(calc.lineTotal)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Right Summary Rail */}
      <aside className="lg:sticky lg:top-0 lg:self-start">
        <div className="rounded-xl border border-slate-200/80 bg-white p-5">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Invoice Summary</h3>

          <dl className="mt-4 space-y-2.5 text-[13px]">
            <div className="flex items-center justify-between text-slate-600">
              <dt>Candidates</dt>
              <dd className="font-medium text-slate-900 tabular-nums">{selectedCandidates.length}</dd>
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <dt>Active Items</dt>
              <dd className="font-medium text-slate-900 tabular-nums">{activeLineCount}</dd>
            </div>
            <div className="border-t border-slate-100 pt-2.5 flex items-center justify-between text-slate-600">
              <dt>Subtotal</dt>
              <dd className="font-medium text-slate-900 tabular-nums">{formatMoney(totals.subTotal)}</dd>
            </div>
            <div className="flex items-center justify-between text-slate-600">
              <dt>VAT Total</dt>
              <dd className="font-medium text-slate-900 tabular-nums">{formatMoney(totals.vatAmount)}</dd>
            </div>
            <div className="border-t border-slate-200 pt-3 flex items-baseline justify-between">
              <dt className="text-[12px] font-semibold uppercase tracking-wider text-slate-700">Grand Total</dt>
              <dd className="text-xl font-bold tracking-tight text-slate-900 tabular-nums">
                {formatMoney(totals.grandTotal)}
              </dd>
            </div>
          </dl>

          {selectedCandidates.length > 0 || candidateSearch ? (
            <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
              {selectedCandidates.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setSelectedCandidates([])}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[12px] font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                >
                  Clear candidates
                </button>
              ) : null}
              {candidateSearch ? (
                <button
                  type="button"
                  onClick={() => setCandidateSearch("")}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[12px] font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                >
                  Reset filter
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </aside>
    </div>
  );

  const shell = (
    <BreadFormShell
      action={action}
      initialError={error}
      className={modal ? "form-modal-form min-w-0" : "record-card create-form"}
      bodyClassName={modal ? "form-modal-body min-w-0 bg-slate-50/50 p-5 sm:p-6" : "record-card-body"}
      alertClassName={modal ? "record-alert form-modal-alert" : "record-alert mb-4"}
      footerClassName={modal ? "form-modal-footer border-t border-slate-200/80 bg-white" : "record-footer"}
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
      panelClassName="!w-[98vw] !max-w-[1680px] !h-[92vh] !max-h-[92vh] rounded-2xl border border-slate-200/80 bg-white shadow-2xl"
    >
      {shell}
    </FormModal>
  );
}
