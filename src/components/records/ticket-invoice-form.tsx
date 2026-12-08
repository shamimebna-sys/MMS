"use client";

import { useState } from "react";
import { BreadFormShell, type FormActionState } from "@/components/records/bread-form-shell";
import { DefaultDateTimeInput } from "@/components/records/default-date-time-input";
import { FormModal } from "@/components/records/form-modal";
import type { TicketInvoiceFormData, TicketInvoiceLineDraft } from "@/server/ticket-invoice-form";

function money(value: number): string {
  return (Number.isFinite(value) ? value : 0).toFixed(2);
}

function num(value: string): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export function TicketInvoiceForm({
  data,
  backHref,
  action,
  error,
  modal = true,
}: {
  data: TicketInvoiceFormData;
  backHref: string;
  action: (state: FormActionState | undefined, formData: FormData) => Promise<FormActionState>;
  error?: string;
  modal?: boolean;
}) {
  const { values, companies, agencies, candidates, currencies } = data;
  const isEdit = values.id != null;
  const [billTo, setBillTo] = useState(values.billTo);
  const [selectedCompanierId, setSelectedCompanierId] = useState(values.companierId);
  const [selectedAgencierId, setSelectedAgencierId] = useState(values.agencierId);
  const [selectedBillToCandidateId, setSelectedBillToCandidateId] = useState(values.candidateId);
  const [taxRate, setTaxRate] = useState(values.taxRate || "0");
  const [lines, setLines] = useState<TicketInvoiceLineDraft[]>(values.lines);

  const filteredCandidates = candidates.filter((candidate) => {
    if (billTo === "COMPANIER" && selectedCompanierId) {
      return candidate.companierId === selectedCompanierId;
    }
    if (billTo === "AGENCIER" && selectedAgencierId) {
      return candidate.agencierId === selectedAgencierId;
    }
    if (billTo === "CANDIDATE" && selectedBillToCandidateId) {
      return candidate.id === selectedBillToCandidateId;
    }
    return true;
  });

  const rowAmounts = lines.map((line) => num(line.quantity) * num(line.unitPrice));
  const subtotal = rowAmounts.reduce((sum, amount) => sum + amount, 0);
  const taxPercent = num(taxRate);
  const taxAmount = subtotal * (taxPercent / 100);
  const total = subtotal + taxAmount;

  function updateLine(index: number, patch: Partial<TicketInvoiceLineDraft>) {
    setLines((prev) => prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item)));
  }

  const heading = isEdit ? `Edit Ticket Invoice #${values.invoiceNo || values.id}` : "Add Ticket Invoice";
  const description = isEdit
    ? "Update ticket invoice details, billing information, and line items."
    : "Fill in the billing, ticket, and line-item details to create a new ticket invoice.";

  const hiddenInputs = (
    <>
      <input type="hidden" name="slug" value="ticket-invoices" />
      {values.id != null ? <input type="hidden" name="id" value={values.id} /> : null}
      <input type="hidden" name="return_to" value={backHref} />
    </>
  );

  const formContent = (
    <BreadFormShell
      action={action}
      initialError={error}
      className={modal ? "form-modal-form" : "record-card create-form"}
      bodyClassName={modal ? "form-modal-body" : "record-card-body"}
      alertClassName={modal ? "record-alert form-modal-alert" : "record-alert mb-4"}
      footerClassName={modal ? "form-modal-footer" : "record-footer"}
      backHref={backHref}
      premium={!isEdit}
      hiddenInputs={hiddenInputs}
    >
      <section className="record-section">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="record-field">
            <label htmlFor="ti-invoice-no" className="record-label">
              Invoice No <span className="record-required">*</span>
            </label>
            <input
              id="ti-invoice-no"
              name="invoice_no"
              type="text"
              required
              defaultValue={values.invoiceNo}
              className="control"
            />
          </div>
          <div className="record-field">
            <label htmlFor="ti-invoice-date" className="record-label">
              Invoice Date <span className="record-required">*</span>
            </label>
            <DefaultDateTimeInput
              id="ti-invoice-date"
              name="invoice_date"
              type="date"
              required
              defaultValue={values.invoiceDate}
              autoFill={!isEdit && !values.invoiceDate}
              className="control"
            />
          </div>
          <div className="record-field">
            <label htmlFor="ti-status" className="record-label">
              Status
            </label>
            <select id="ti-status" name="status" defaultValue={values.status} className="control">
              <option value="P">Pending</option>
              <option value="A">Approved</option>
              <option value="I">Inactive</option>
            </select>
          </div>
          <div className="record-field">
            <label htmlFor="ti-currency" className="record-label">
              Currency
            </label>
            <select id="ti-currency" name="currency" defaultValue={values.currency} className="control">
              {currencies.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="record-section">
          <h2 className="record-section-title">Billing Information</h2>
          <p className="record-section-copy">Select who this ticket invoice is billed to and any payment terms.</p>
          <div className="space-y-4">
            <div className="record-field">
              <label htmlFor="ti-bill-to" className="record-label">
                Bill To
              </label>
              <select
                id="ti-bill-to"
                name="bill_to"
                value={billTo}
                onChange={(event) => setBillTo(event.target.value as TicketInvoiceFormData["values"]["billTo"])}
                className="control"
              >
                <option value="COMPANIER">Company</option>
                <option value="AGENCIER">Agency</option>
                <option value="CANDIDATE">Candidate</option>
                <option value="OTHER">Other</option>
              </select>
            </div>

            {billTo === "COMPANIER" ? (
              <div className="record-field">
                <label htmlFor="ti-companier" className="record-label">
                  Company
                </label>
                <select
                  id="ti-companier"
                  name="companier_id"
                  value={selectedCompanierId}
                  onChange={(event) => setSelectedCompanierId(event.target.value)}
                  className="control"
                >
                  <option value="">None</option>
                  {companies.map((company) => (
                    <option key={company.id} value={company.id}>
                      {company.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : billTo === "AGENCIER" ? (
              <div className="record-field">
                <label htmlFor="ti-agencier" className="record-label">
                  Agency
                </label>
                <select
                  id="ti-agencier"
                  name="agencier_id"
                  value={selectedAgencierId}
                  onChange={(event) => setSelectedAgencierId(event.target.value)}
                  className="control"
                >
                  <option value="">None</option>
                  {agencies.map((agency) => (
                    <option key={agency.id} value={agency.id}>
                      {agency.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : billTo === "CANDIDATE" ? (
              <div className="record-field">
                <label htmlFor="ti-candidate" className="record-label">
                  Candidate
                </label>
                <select
                  id="ti-candidate"
                  name="candidate_id"
                  value={selectedBillToCandidateId}
                  onChange={(event) => setSelectedBillToCandidateId(event.target.value)}
                  className="control"
                >
                  <option value="">None</option>
                  {candidates.map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>
                      {candidate.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="record-field">
                <label htmlFor="ti-bill-to-name" className="record-label">
                  Bill To Name
                </label>
                <input
                  id="ti-bill-to-name"
                  name="bill_to_name"
                  type="text"
                  defaultValue={values.billToName}
                  placeholder="Enter billing recipient name"
                  className="control"
                />
              </div>
            )}

            <div className="record-field">
              <label htmlFor="ti-terms" className="record-label">
                Terms
              </label>
              <input
                id="ti-terms"
                name="bill_to_terms"
                type="text"
                defaultValue={values.billToTerms}
                placeholder="Payment terms"
                className="control"
              />
            </div>
          </div>
        </section>

        <section className="record-section">
          <h2 className="record-section-title">Ticket Information</h2>
          <p className="record-section-copy">Flight route, airline, ticket number, and schedule.</p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="record-field">
              <label htmlFor="ti-route-from" className="record-label">
                Route From
              </label>
              <input id="ti-route-from" name="route_from" type="text" defaultValue={values.routeFrom} className="control" />
            </div>
            <div className="record-field">
              <label htmlFor="ti-route-to" className="record-label">
                Route To
              </label>
              <input id="ti-route-to" name="route_to" type="text" defaultValue={values.routeTo} className="control" />
            </div>
            <div className="record-field">
              <label htmlFor="ti-airline" className="record-label">
                Airline
              </label>
              <input id="ti-airline" name="airline" type="text" defaultValue={values.airline} className="control" />
            </div>
            <div className="record-field">
              <label htmlFor="ti-ticket-no" className="record-label">
                Ticket No
              </label>
              <input id="ti-ticket-no" name="ticket_no" type="text" defaultValue={values.ticketNo} className="control" />
            </div>
            <div className="record-field">
              <label htmlFor="ti-flight-date" className="record-label">
                Flight Date
              </label>
              <DefaultDateTimeInput
                id="ti-flight-date"
                name="flight_date"
                type="date"
                defaultValue={values.flightDate}
                autoFill={!isEdit && !values.flightDate}
                className="control"
              />
            </div>
            <div className="record-field">
              <label htmlFor="ti-flight-time" className="record-label">
                Flight Time
              </label>
              <DefaultDateTimeInput
                id="ti-flight-time"
                name="flight_time"
                type="time"
                defaultValue={values.flightTime}
                autoFill={!isEdit && !values.flightTime}
                className="control"
              />
            </div>
          </div>
        </section>
      </div>

      <section className="record-section">
        <h2 className="record-section-title">Invoice Details</h2>
        <p className="record-section-copy">Add up to 10 ticket invoice line items. Row amounts and invoice totals update automatically.</p>
        <div className="overflow-x-auto rounded-lg border border-[var(--rc-line)] bg-[var(--rc-card)]">
          <table className="w-full min-w-[680px] border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-[var(--rc-line)] bg-[var(--rc-soft)] text-[11px] font-semibold uppercase tracking-wide text-[var(--rc-muted)]">
                <th className="w-12 px-3 py-2.5">SL</th>
                <th className="w-36 px-2.5 py-2.5">Type</th>
                <th className="px-2.5 py-2.5">Description</th>
                <th className="w-24 px-2.5 py-2.5">Quantity</th>
                <th className="w-32 px-2.5 py-2.5">Unit Price</th>
                <th className="w-32 px-3 py-2.5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line, index) => (
                <tr key={index} className="border-b border-[var(--rc-line)]/70">
                  <td className="px-3 py-2 font-medium text-[var(--rc-muted)]">{index + 1}.</td>
                  <td className="px-2.5 py-2">
                    <select
                      name={`line_type_${index}`}
                      value={line.type}
                      onChange={(event) =>
                        updateLine(index, {
                          type: event.target.value === "OTHER" ? "OTHER" : "CANDIDATE",
                          candidateId: "",
                          description: "",
                          passportNo: "",
                        })
                      }
                      aria-label={`Row ${index + 1} type`}
                      className="control h-9 text-[12.5px]"
                    >
                      <option value="CANDIDATE">Candidate</option>
                      <option value="OTHER">Other</option>
                    </select>
                  </td>
                  <td className="px-2.5 py-2">
                    {line.type === "CANDIDATE" ? (
                      <select
                        name={`line_candidate_${index}`}
                        value={line.candidateId}
                        onChange={(event) => updateLine(index, { candidateId: event.target.value })}
                        aria-label={`Row ${index + 1} candidate`}
                        className="control h-9 text-[12.5px]"
                      >
                        <option value="">Select Candidate</option>
                        {(line.candidateId && !filteredCandidates.some((c) => c.id === line.candidateId)
                          ? [
                              ...candidates.filter((c) => c.id === line.candidateId),
                              ...filteredCandidates,
                            ]
                          : filteredCandidates
                        ).map((candidate) => (
                          <option key={candidate.id} value={candidate.id}>
                            {candidate.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <input
                          name={`line_desc_${index}`}
                          type="text"
                          value={line.description}
                          onChange={(event) => updateLine(index, { description: event.target.value })}
                          placeholder="Full Name"
                          aria-label={`Row ${index + 1} full name`}
                          className="control h-9 text-[12.5px]"
                        />
                        <input
                          name={`line_passport_${index}`}
                          type="text"
                          value={line.passportNo}
                          onChange={(event) => updateLine(index, { passportNo: event.target.value })}
                          placeholder="Passport"
                          aria-label={`Row ${index + 1} passport`}
                          className="control h-9 text-[12.5px]"
                        />
                      </div>
                    )}
                  </td>
                  <td className="px-2.5 py-2">
                    <input
                      name={`line_qty_${index}`}
                      type="number"
                      min="0"
                      step="1"
                      value={line.quantity}
                      onChange={(event) => updateLine(index, { quantity: event.target.value })}
                      aria-label={`Row ${index + 1} quantity`}
                      className="control h-9 text-right text-[12.5px]"
                    />
                  </td>
                  <td className="px-2.5 py-2">
                    <input
                      name={`line_price_${index}`}
                      type="number"
                      min="0"
                      step="0.01"
                      value={line.unitPrice}
                      onChange={(event) => updateLine(index, { unitPrice: event.target.value })}
                      aria-label={`Row ${index + 1} unit price`}
                      className="control h-9 text-right text-[12.5px]"
                    />
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-[12.5px] font-medium text-[var(--rc-heading)]">
                    {money(rowAmounts[index] ?? 0)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-[var(--rc-line)] bg-[var(--rc-soft)]/60">
                <td colSpan={5} className="px-3 py-2 text-right font-medium text-[var(--rc-muted)]">
                  Subtotal
                </td>
                <td className="px-3 py-2 text-right font-mono font-semibold text-[var(--rc-heading)]">
                  {money(subtotal)}
                </td>
              </tr>
              <tr className="border-t border-[var(--rc-line)]/70 bg-[var(--rc-soft)]/60">
                <td colSpan={4} className="px-3 py-2 text-right font-medium text-[var(--rc-muted)]">
                  Tax Rate (%)
                </td>
                <td className="px-2.5 py-1.5">
                  <input
                    name="tax_rate"
                    type="number"
                    min="0"
                    step="0.01"
                    value={taxRate}
                    onChange={(event) => setTaxRate(event.target.value)}
                    aria-label="Tax Rate (%)"
                    className="control h-8 text-right text-[12.5px]"
                  />
                </td>
                <td className="px-3 py-2 text-right font-mono text-[12.5px] text-[var(--rc-muted)]">
                  {taxPercent.toFixed(2)}%
                </td>
              </tr>
              <tr className="border-t border-[var(--rc-line)]/70 bg-[var(--rc-soft)]/60">
                <td colSpan={5} className="px-3 py-2 text-right font-medium text-[var(--rc-muted)]">
                  Tax Amount
                </td>
                <td className="px-3 py-2 text-right font-mono font-medium text-[var(--rc-heading)]">
                  {money(taxAmount)}
                </td>
              </tr>
              <tr className="border-t border-[var(--rc-line)] bg-[var(--rc-soft)]">
                <td colSpan={5} className="px-3 py-2.5 text-right text-[13.5px] font-semibold text-[var(--rc-heading)]">
                  Total
                </td>
                <td className="px-3 py-2.5 text-right font-mono text-[14px] font-bold text-[var(--rc-heading)]">
                  {money(total)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    </BreadFormShell>
  );

  if (modal) {
    return (
      <FormModal
        title={heading}
        description={description}
        closeHref={backHref}
        panelClassName="create-form max-w-[1040px]"
      >
        {formContent}
      </FormModal>
    );
  }

  return <section className="record-canvas">{formContent}</section>;
}
