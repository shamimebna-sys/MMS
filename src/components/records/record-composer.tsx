import { FormModal } from "@/components/records/form-modal";
import { AgencyInvoiceForm } from "@/components/records/agency-invoice-form";
import { BreadForm, saveAgencyInvoiceStateAction, saveTicketInvoiceStateAction } from "@/components/records/bread-form";
import { LicensePositionsEditor } from "@/components/records/license-positions-editor";
import { TicketInvoiceForm } from "@/components/records/ticket-invoice-form";
import { keepIdempotencyKey } from "@/lib/payment-idempotency";
import { alignCandidateCreateFields } from "@/components/records/candidate-sections";
import {
  isPaymentRequestPrefillSlug,
  loadBreadForm,
  prefillPaymentRequestFields,
  prefillTicketInvoiceMoneyReceiptFields,
  type FormField,
} from "@/server/bread-form";
import { isAgencyUser } from "@/lib/agency-invoice";
import { loadCandidateHistories } from "@/server/candidate-history";
import { isTicketInvoiceMoneyReceiptSlug } from "@/lib/ticket-invoice-money-receipts";
import { requireUser } from "@/server/current-user";
import { loadAgencyInvoiceFormData } from "@/server/agency-invoice-form";
import { loadLicensePositionEditorData } from "@/server/license-positions";
import { loadTicketInvoiceFormData } from "@/server/ticket-invoice-form";

function preset(fields: FormField[], name: string, raw: string | undefined) {
  if (!raw || !/^\d+$/.test(raw)) return;
  const existing = fields.find((field) => field.name === name);
  if (existing) {
    existing.value = raw;
    existing.input = "hidden";
    return;
  }
  fields.push({ name, label: name, input: "hidden", required: false, multiple: false, options: [], value: raw });
}

function hide(fields: FormField[], name: string, raw: string) {
  const existing = fields.find((field) => field.name === name);
  if (existing) {
    existing.value = raw;
    existing.input = "hidden";
    return;
  }
  fields.push({ name, label: name, input: "hidden", required: false, multiple: false, options: [], value: raw });
}

export async function RecordComposer({
  slug,
  mode,
  id,
  invoice,
  ticketInvoice,
  candidate,
  companier,
  idempotencyKey,
  error,
  closeHref,
}: {
  slug: string;
  mode: "add" | "edit";
  id?: number;
  invoice?: string;
  ticketInvoice?: string;
  candidate?: string;
  companier?: string;
  idempotencyKey?: string;
  error?: string;
  closeHref: string;
}) {
  if (mode === "edit" && (slug === "candidates" || slug === "candidate")) return null;
  const user = await requireUser();
  if ((slug === "invoices" || slug === "invoice") && isAgencyUser(user)) {
    const agencyInvoiceData = await loadAgencyInvoiceFormData(user, mode === "edit" ? (id ?? null) : null);
    if (agencyInvoiceData) {
      return (
        <AgencyInvoiceForm
          data={agencyInvoiceData}
          backHref={closeHref}
          action={saveAgencyInvoiceStateAction}
          error={error}
          modal
        />
      );
    }
  }
  if (slug === "ticket-invoices" || slug === "ticket_invoices") {
    const ticketData = await loadTicketInvoiceFormData(user, mode === "edit" ? (id ?? null) : null);
    if (ticketData) {
      return (
        <TicketInvoiceForm
          data={ticketData}
          backHref={closeHref}
          action={saveTicketInvoiceStateAction}
          error={error}
          modal
        />
      );
    }
  }
  const form = await loadBreadForm(slug, mode, mode === "edit" ? (id ?? null) : null, user);
  if (form && mode === "add") {
    preset(form.fields, "invoice_id", invoice);
    preset(form.fields, "ticket_invoice_id", ticketInvoice);
    if (isTicketInvoiceMoneyReceiptSlug(slug) && ticketInvoice) {
      await prefillTicketInvoiceMoneyReceiptFields(form.fields, ticketInvoice);
    }
    preset(form.fields, "candidate_id", candidate);
    if (isPaymentRequestPrefillSlug(slug) && candidate) {
      await prefillPaymentRequestFields(form.fields, candidate, user);
    }
    if (companier && /^\d+$/.test(companier)) {
      form.fields = form.fields.filter((field) => field.name !== "companier_id");
      preset(form.fields, "companier_id", companier);
    }
    if (slug === "payments" || slug === "payment") hide(form.fields, "idempotency_key", keepIdempotencyKey(idempotencyKey));
  }
  if (form && mode === "add" && (slug === "candidates" || slug === "candidate")) {
    form.fields = alignCandidateCreateFields(form.fields);
  }
  const isEdit = mode === "edit";
  const title = form?.title ?? "Record";
  if (!form || form.fields.length === 0) {
    return (
      <FormModal
        title={isEdit ? `Edit ${title}` : `Add ${title}`}
        description={isEdit ? "This record has no fields that can be edited." : "This module has no fields that can be added."}
        closeHref={closeHref}
        panelClassName={isEdit ? undefined : "create-form"}
      >
        <div className="form-modal-form">
          <div className="form-modal-body">
            <p className="text-[13px] text-[var(--rc-muted)]">
              {isEdit ? "This record has no fields that can be edited." : "This module has no fields that can be added."}
            </p>
          </div>
          <div className="form-modal-footer">
            <a href={closeHref} className="listing-btn">
              Close
            </a>
          </div>
        </div>
      </FormModal>
    );
  }
  const isLicense = slug === "licenses" || slug === "license";
  const isCandidateEdit = isEdit && id != null && (slug === "candidates" || slug === "candidate");
  const [licensePositionsData, candidateHistories] = await Promise.all([
    form && isLicense ? loadLicensePositionEditorData(isEdit ? (id ?? null) : null) : Promise.resolve(null),
    form && isCandidateEdit ? loadCandidateHistories(id) : Promise.resolve(null),
  ]);

  return (
    <BreadForm
      slug={form.slug}
      id={isEdit ? id : undefined}
      title={form.title}
      fields={form.fields}
      backHref={closeHref}
      error={error}
      modal
      replacementHistory={candidateHistories?.replacements}
      extraSection={
        licensePositionsData ? (
          <LicensePositionsEditor
            options={licensePositionsData.options}
            initialRows={licensePositionsData.initialRows}
          />
        ) : undefined
      }
    />
  );
}
