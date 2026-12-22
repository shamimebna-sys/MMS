import { ArrowLeft, Upload } from "lucide-react";
import type { ReactNode } from "react";
import { FileValue } from "@/components/media/file-value";
import { storedFiles } from "@/lib/media";
import { BreadFormShell, type FormActionState } from "@/components/records/bread-form-shell";
import { CreateSectionHeading } from "@/components/records/create-section";
import { DigitPhoneInput } from "@/components/records/digit-phone-input";
import { DefaultDateTimeInput } from "@/components/records/default-date-time-input";
import { arrangeCandidateFields } from "@/components/records/candidate-sections";
import { CandidateCompanyLicenseFields } from "@/components/records/candidate-company-license-fields";
import { CandidateCompanyReplacementFields } from "@/components/records/candidate-company-replacement-fields";
import { CandidateAgentSubAgentFields } from "@/components/records/candidate-agent-subagent-fields";
import { CandidateRelationsGroup } from "@/components/records/candidate-relations-group";
import type { CandidateReplacementHistoryEntry } from "@/server/candidate-history";
import { CompanyTypeContactFields } from "@/components/records/company-type-contact-fields";
import { arrangeEmployeeCreateFields } from "@/components/records/employee-sections";
import { EmployerForm } from "@/components/records/employer-form";
import { FileDropzone } from "@/components/records/file-dropzone";
import { FormModal } from "@/components/records/form-modal";
import { MultiSelectDropdown } from "@/components/records/multi-select-dropdown";
import { arrangeRecordFields, recordSectionCopy } from "@/components/records/form-sections";
import { PassportInput } from "@/components/records/passport-input";
import { arrangePaymentCreateFields } from "@/components/records/payment-sections";
import { arrangeTeacherFields } from "@/components/records/teacher-sections";
import { RecordSaveButton } from "@/components/records/record-save-button";
import { RoleSelect } from "@/components/records/role-select";
import { UserAccountForm } from "@/components/records/user-account-form";
import { acceptedIdempotencyKey } from "@/lib/payment-idempotency";
import { readBreadFormTarget, submitBreadForm, type FormField } from "@/server/bread-form";
import { saveTicketInvoiceForm } from "@/server/ticket-invoice-form";
import { saveAgencyInvoiceForm } from "@/server/agency-invoice-form";
import { requestIp, requireUser } from "@/server/current-user";
import { redirect, unstable_rethrow } from "next/navigation";

const LONG_LIST = 8;

function isCandidateCreate(slug: string, id?: number): boolean {
  return id == null && (slug === "candidates" || slug === "candidate");
}

function isEmployeeCreate(slug: string, id?: number): boolean {
  return id == null && (slug === "employees" || slug === "employee");
}

function isAgentCreate(slug: string, id?: number): boolean {
  return id == null && (slug === "agents" || slug === "agent");
}

function isPaymentCreate(slug: string, id?: number): boolean {
  return id == null && (slug === "payments" || slug === "payment");
}

function isTeacherRecord(slug: string): boolean {
  return slug === "teachers" || slug === "teacher";
}

const AGENT_REQUIRED_FIELDS = new Set(["name", "email"]);

function FormSections({
  slug,
  recordId,
  isEdit,
  premium = false,
  employeeCreate = false,
  replacementHistory,
  sections,
}: {
  slug: string;
  recordId?: number;
  isEdit: boolean;
  premium?: boolean;
  employeeCreate?: boolean;
  replacementHistory?: CandidateReplacementHistoryEntry[];
  sections: Array<{
    key: string;
    title: string;
    description: string;
    documents: boolean;
    items: Array<{ field: FormField; index: number }>;
  }>;
}) {
  return sections.map((section, sectionIndex) => {
    const isCandidateForm = slug === "candidates" || slug === "candidate";
    const companyStatusItem = isCandidateForm
      ? section.items.find((item) => item.field.name === "company_status")
      : undefined;
    const replacedByItem = isCandidateForm
      ? section.items.find((item) => item.field.name === "replaced_by_candidate_id")
      : undefined;
    const pairControlled = Boolean(companyStatusItem && replacedByItem);
    const companyFieldItem = isCandidateForm
      ? section.items.find((item) => item.field.name === "companier_id" && item.field.input === "select") ??
        section.items.find((item) => item.field.name === "companier_id")
      : undefined;
    const positionFieldItem = isCandidateForm
      ? section.items.find((item) => item.field.name === "position_id" && item.field.input === "select") ??
        section.items.find((item) => item.field.name === "position_id")
      : undefined;
    const companyLicenseControlled = Boolean(companyFieldItem && positionFieldItem);
    const agentFieldItem = isCandidateForm
      ? section.items.find((item) => item.field.name === "agent_id" && item.field.input === "select")
      : undefined;
    const subAgentFieldItem = isCandidateForm
      ? section.items.find((item) => item.field.name === "sub_agent_id" && item.field.input === "select")
      : undefined;
    const agentSubAgentControlled = Boolean(agentFieldItem && subAgentFieldItem);
    const isCompanyForm = slug === "companiers" || slug === "companier" || slug === "companies" || slug === "company";
    const companyTypeItem = isCompanyForm
      ? section.items.find((item) => item.field.name === "owner_name")
      : undefined;
    const contactTypeItem = isCompanyForm
      ? section.items.find((item) => item.field.name === "contact_type")
      : undefined;
    const companyContactPairControlled = Boolean(companyTypeItem && contactTypeItem);
    const renderStdField = (item: { field: FormField; index: number }) => (
      <RecordField
        key={`${item.field.name}-${item.index}`}
        slug={slug}
        field={item.field}
        isEdit={isEdit}
        fileInGrid={section.documents}
        premiumFile={premium}
        employeeCreate={employeeCreate}
      />
    );

    if (companyContactPairControlled && section.key === "identity" && companyTypeItem && contactTypeItem) {
      const otherIdentity = section.items.filter(
        (item) =>
          item.field.name !== "owner_name" &&
          item.field.name !== "contact_type" &&
          item.field.name !== "logo" &&
          item.field.name !== "id_no" &&
          item.field.name !== "id_file_path",
      );
      const logoItem = section.items.find((item) => item.field.name === "logo");
      const idItems = section.items.filter(
        (item) => item.field.name === "id_no" || item.field.name === "id_file_path",
      );
      if (isCandidateForm && companyLicenseControlled && pairControlled && companyFieldItem && positionFieldItem && companyStatusItem && replacedByItem) {
        const companyIdx = section.items.findIndex((i) => i.field.name === "companier_id");
        const statusIdx = section.items.findIndex((i) => i.field.name === "company_status");
        const skipNames = new Set([
          "companier_id",
          "position_id",
          "company_status",
          "replaced_by_candidate_id",
          ...(agentSubAgentControlled ? ["agent_id", "sub_agent_id"] : []),
        ]);
        const leading = section.items.slice(0, companyIdx).filter((i) => !skipNames.has(i.field.name));
        const between = section.items.slice(companyIdx + 1, statusIdx).filter((i) => !skipNames.has(i.field.name));
        const trailing = section.items.slice(statusIdx + 1).filter((i) => !skipNames.has(i.field.name));
        const leadingNodes = (
          <>
            {agentSubAgentControlled && agentFieldItem && subAgentFieldItem ? (
              <CandidateAgentSubAgentFields
                agentField={agentFieldItem.field}
                subAgentField={subAgentFieldItem.field}
              />
            ) : null}
            {leading.map(renderStdField)}
          </>
        );
        return (
          <section key={`${section.key}-${sectionIndex}`} className="record-section" data-accent={premium ? section.key : undefined}>
            {premium ? <CreateSectionHeading sectionKey={section.key} title={section.title} /> : <h2 className="record-section-title">{section.title}</h2>}
            <p className="record-section-copy">{section.description}</p>
            <div className="record-grid">
              <CandidateRelationsGroup
                candidateId={recordId}
                leadingNodes={leadingNodes}
                companyField={companyFieldItem.field}
                positionField={positionFieldItem.field}
                betweenNodes={between.map(renderStdField)}
                companyStatusField={companyStatusItem.field}
                replacedByField={replacedByItem.field}
                trailingNodes={trailing.map(renderStdField)}
              />
            </div>
          </section>
        );
      }

      return (
        <section key={`${section.key}-${sectionIndex}`} className="record-section" data-accent={premium ? section.key : undefined}>
          {premium ? <CreateSectionHeading sectionKey={section.key} title={section.title} /> : <h2 className="record-section-title">{section.title}</h2>}
          <p className="record-section-copy">{section.description}</p>
          <div className="record-grid">
            <CompanyTypeContactFields
              companyTypeField={companyTypeItem.field}
              contactTypeField={contactTypeItem.field}
              otherIdentityNodes={otherIdentity.map(renderStdField)}
              logoNode={logoItem ? renderStdField(logoItem) : null}
              individualIdNodes={idItems.map(renderStdField)}
            />
          </div>
        </section>
      );
    }

    if (isCandidateForm && companyLicenseControlled && pairControlled && companyFieldItem && positionFieldItem && companyStatusItem && replacedByItem) {
      const companyIdx = section.items.findIndex(
        (i) => i.field.name === "companier_id" && i.field.input === "select",
      );
      const effectiveCompanyIdx =
        companyIdx >= 0 ? companyIdx : section.items.findIndex((i) => i.field.name === "companier_id");
      const statusIdx = section.items.findIndex((i) => i.field.name === "company_status");
      const skipNames = new Set([
        "companier_id",
        "position_id",
        "company_status",
        "replaced_by_candidate_id",
        ...(agentSubAgentControlled ? ["agent_id", "sub_agent_id"] : []),
      ]);
      const leading = section.items.slice(0, effectiveCompanyIdx).filter((i) => !skipNames.has(i.field.name));
      const between = section.items.slice(effectiveCompanyIdx + 1, statusIdx).filter((i) => !skipNames.has(i.field.name));
      const trailing = section.items.slice(statusIdx + 1).filter((i) => !skipNames.has(i.field.name));
      const leadingNodes = (
        <>
          {agentSubAgentControlled && agentFieldItem && subAgentFieldItem ? (
            <CandidateAgentSubAgentFields
              agentField={agentFieldItem.field}
              subAgentField={subAgentFieldItem.field}
            />
          ) : null}
          {leading.map(renderStdField)}
        </>
      );
      return (
        <section key={`${section.key}-${sectionIndex}`} className="record-section" data-accent={premium ? section.key : undefined}>
          {premium ? <CreateSectionHeading sectionKey={section.key} title={section.title} /> : <h2 className="record-section-title">{section.title}</h2>}
          <p className="record-section-copy">{section.description}</p>
          <div className="record-grid">
            <CandidateRelationsGroup
              candidateId={recordId}
              leadingNodes={leadingNodes}
              companyField={companyFieldItem.field}
              positionField={positionFieldItem.field}
              betweenNodes={between.map(renderStdField)}
              companyStatusField={companyStatusItem.field}
              replacedByField={replacedByItem.field}
              trailingNodes={trailing.map(renderStdField)}
              replacementHistory={replacementHistory}
            />
          </div>
        </section>
      );
    }

    return (
      <section key={`${section.key}-${sectionIndex}`} className="record-section" data-accent={premium ? section.key : undefined}>
        {premium ? <CreateSectionHeading sectionKey={section.key} title={section.title} /> : <h2 className="record-section-title">{section.title}</h2>}
        <p className="record-section-copy">{section.description}</p>
        <div className="record-grid">
          {section.items.map(({ field, index }) => {
            if (companyLicenseControlled && field.name === "companier_id" && companyFieldItem && positionFieldItem) {
              if (isCandidateForm && companyLicenseControlled && pairControlled && companyFieldItem && positionFieldItem && companyStatusItem && replacedByItem) {
                const companyIdx = section.items.findIndex((i) => i.field.name === "companier_id");
                const statusIdx = section.items.findIndex((i) => i.field.name === "company_status");
                const skipNames = new Set(["companier_id", "position_id", "company_status", "replaced_by_candidate_id"]);
                const leading = section.items.slice(0, companyIdx).filter((i) => !skipNames.has(i.field.name));
                const between = section.items.slice(companyIdx + 1, statusIdx).filter((i) => !skipNames.has(i.field.name));
                const trailing = section.items.slice(statusIdx + 1).filter((i) => !skipNames.has(i.field.name));
                return (
                  <section key={`${section.key}-${sectionIndex}`} className="record-section" data-accent={premium ? section.key : undefined}>
                    {premium ? <CreateSectionHeading sectionKey={section.key} title={section.title} /> : <h2 className="record-section-title">{section.title}</h2>}
                    <p className="record-section-copy">{section.description}</p>
                    <div className="record-grid">
                      <CandidateRelationsGroup
                        candidateId={recordId}
                        leadingNodes={leading.map(renderStdField)}
                        companyField={companyFieldItem.field}
                        positionField={positionFieldItem.field}
                        betweenNodes={between.map(renderStdField)}
                        companyStatusField={companyStatusItem.field}
                        replacedByField={replacedByItem.field}
                        trailingNodes={trailing.map(renderStdField)}
                      />
                    </div>
                  </section>
                );
              }

              return (
                <CandidateCompanyLicenseFields
                  key={`company-license-${index}`}
                  companyField={companyFieldItem.field}
                  positionField={positionFieldItem.field}
                />
              );
            }
            if (companyLicenseControlled && field.name === "position_id") {
              return null;
            }
            if (pairControlled && field.name === "company_status" && companyStatusItem && replacedByItem) {
              if (isCandidateForm && companyLicenseControlled && pairControlled && companyFieldItem && positionFieldItem && companyStatusItem && replacedByItem) {
                const companyIdx = section.items.findIndex((i) => i.field.name === "companier_id");
                const statusIdx = section.items.findIndex((i) => i.field.name === "company_status");
                const skipNames = new Set(["companier_id", "position_id", "company_status", "replaced_by_candidate_id"]);
                const leading = section.items.slice(0, companyIdx).filter((i) => !skipNames.has(i.field.name));
                const between = section.items.slice(companyIdx + 1, statusIdx).filter((i) => !skipNames.has(i.field.name));
                const trailing = section.items.slice(statusIdx + 1).filter((i) => !skipNames.has(i.field.name));
                return (
                  <section key={`${section.key}-${sectionIndex}`} className="record-section" data-accent={premium ? section.key : undefined}>
                    {premium ? <CreateSectionHeading sectionKey={section.key} title={section.title} /> : <h2 className="record-section-title">{section.title}</h2>}
                    <p className="record-section-copy">{section.description}</p>
                    <div className="record-grid">
                      <CandidateRelationsGroup
                        candidateId={recordId}
                        leadingNodes={leading.map(renderStdField)}
                        companyField={companyFieldItem.field}
                        positionField={positionFieldItem.field}
                        betweenNodes={between.map(renderStdField)}
                        companyStatusField={companyStatusItem.field}
                        replacedByField={replacedByItem.field}
                        trailingNodes={trailing.map(renderStdField)}
                      />
                    </div>
                  </section>
                );
              }

              return (
                <CandidateCompanyReplacementFields
                  key={`company-replacement-${index}`}
                  companyStatusField={companyStatusItem.field}
                  replacedByField={replacedByItem.field}
                />
              );
            }
            if (pairControlled && field.name === "replaced_by_candidate_id") {
              return null;
            }
            return renderStdField({ field, index });
          })}
        </div>
      </section>
    );
  });
}

function isUsersRoleSelect(slug: string, field: FormField): boolean {
  return slug === "users" && field.name === "role_id" && field.input === "select";
}

function fieldControlId(slug: string, field: FormField): string {
  return `field-${isUsersRoleSelect(slug, field) ? "role_id" : field.name}`;
}

function searchableSelect(field: FormField): boolean {
  return field.input === "select" && (field.name === "role_id" || field.options.length >= LONG_LIST);
}

function RecordField({
  slug,
  field,
  isEdit,
  fileInGrid = false,
  premiumFile = false,
  employeeCreate = false,
}: {
  slug: string;
  field: FormField;
  isEdit: boolean;
  fileInGrid?: boolean;
  premiumFile?: boolean;
  employeeCreate?: boolean;
}) {
  const id = fieldControlId(slug, field);
  const wide =
    field.input === "textarea" ||
    (field.input === "file" && !fileInGrid) ||
    ((slug === "exams" || slug === "exam") && field.name === "exam_link");
  const autoCodeRecord = slug === "employees" || slug === "employee" || slug === "agents" || slug === "agent" || isTeacherRecord(slug);
  const employeeCode = isEdit && autoCodeRecord && field.name === "code" && field.readOnly === true;
  const generatedCode = !isEdit && autoCodeRecord && field.name === "code" && field.readOnly === true;
  const isCandidateRecord = slug === "candidates" || slug === "candidate";
  const showRequiredStar = (field.required && field.name !== "code") || ((isTeacherRecord(slug) || isCandidateRecord) && field.name === "code");
  const hintId = field.hint ? `${id}-hint` : undefined;
  const fileClass = premiumFile ? "record-file create-drop" : "record-file";

  return (
    <div className={wide ? "record-span" : undefined}>
      <label htmlFor={id} className="record-label">
        {field.label}
        {showRequiredStar ? (
          <span className="record-required text-red-600 font-bold ml-1" aria-hidden="true">
            *
          </span>
        ) : null}
      </label>

      {field.input === "textarea" ? (
        <textarea id={id} name={field.name} defaultValue={field.value} required={field.required} rows={4} className="control" />
      ) : null}

      {field.input === "select" && field.multiple ? (
        <MultiSelectDropdown
          id={id}
          name={field.name}
          options={field.options}
          defaultValue={field.value}
          required={field.required}
          placeholder={field.required ? `Select ${field.label.toLowerCase()}...` : `— Select ${field.label.toLowerCase()} —`}
          searchPlaceholder={`Search ${field.label.toLowerCase()}...`}
        />
      ) : null}

      {field.input === "select" && !field.multiple && searchableSelect(field) ? (
        <>
          {field.readOnly ? <input type="hidden" name={field.name} value={field.value} /> : null}
          <RoleSelect
            id={id}
            name={field.readOnly ? `__${field.name}_readonly` : field.name}
            options={field.options}
            defaultValue={field.value}
            disabled={Boolean(field.readOnly)}
            required={field.required}
            emptyLabel={field.required ? "Select an option" : "— None —"}
            searchPlaceholder={`Search ${field.label.toLowerCase()}`}
            listLabel={field.label}
            emptyMessage={`No matching ${field.label.toLowerCase()}`}
            tone="brand"
          />
        </>
      ) : null}

      {field.input === "select" && !field.multiple && !searchableSelect(field) ? (
        <>
          {field.readOnly ? <input type="hidden" name={field.name} value={field.value} /> : null}
          <select
            id={id}
            name={field.readOnly ? `__${field.name}_readonly` : field.name}
            defaultValue={field.value}
            disabled={Boolean(field.readOnly)}
            required={field.required}
            className={`control${field.readOnly ? " cursor-not-allowed opacity-60" : ""}`}
          >
            <option value="">{field.required ? "Select an option" : "— None —"}</option>
            {field.options.map((option) => (
              <option key={`${field.name}-${option.value}`} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </>
      ) : null}

      {field.input === "checkbox" ? (
        <div className="record-check">
          <input
            id={id}
            type="checkbox"
            name={field.name}
            value="1"
            defaultChecked={field.value === "1" || field.value === "true" || field.value === "on"}
            className="h-4 w-4 rounded accent-[var(--rc-red)]"
          />
          <span>Enable</span>
        </div>
      ) : null}

      {field.input === "file" ? (
        employeeCreate ? (
          <div>
            {storedFiles(field.value).length > 0 ? (
              <div className="mb-3">
                <FileValue value={field.value} className="h-28 w-24 rounded-lg object-cover" />
              </div>
            ) : null}
            <FileDropzone
              id={id}
              name={field.name}
              accept={field.accept === null ? undefined : field.accept ?? "image/jpeg,image/png,image/webp,application/pdf"}
              required={field.required}
              helperText={field.accept === null ? null : field.accept === "image/*" ? "Image files" : "JPG, PNG, WEBP, or PDF"}
            />
          </div>
        ) : (
          <div className={fileClass}>
            {storedFiles(field.value).length > 0 ? (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <FileValue value={field.value} className="h-28 w-24 rounded-lg object-cover" />
                {isEdit ? (
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11.5px] font-medium text-rose-700 hover:bg-rose-100">
                    <input type="checkbox" name={`__clear_${field.name}`} value="1" className="h-3.5 w-3.5 accent-rose-600" />
                    <span>Remove</span>
                  </label>
                ) : null}
              </div>
            ) : null}
            {premiumFile ? (
              <span className="create-drop-mark" aria-hidden="true">
                <Upload className="h-3.5 w-3.5" />
              </span>
            ) : null}
            <input
              id={id}
              type="file"
              name={field.name}
              accept={field.accept === null ? undefined : field.accept ?? "image/jpeg,image/png,image/webp,application/pdf"}
              className="text-[12.5px] text-[var(--rc-heading)] file:mr-3 file:rounded-md file:border file:border-[var(--rc-line)] file:bg-[var(--rc-card)] file:px-3 file:py-1.5 file:text-[12px] file:font-medium file:text-[var(--rc-heading)]"
            />
            {premiumFile && field.accept !== null ? (
              <p className="create-drop-note">{field.accept === "image/*" ? "Image files" : "JPG, PNG, WEBP, or PDF"}</p>
            ) : null}
          </div>
        )
      ) : null}

      {field.input !== "textarea" && field.input !== "select" && field.input !== "checkbox" && field.input !== "file" ? (
        field.maxLength != null && field.name.endsWith("mobile") ? (
          <DigitPhoneInput id={id} name={field.name} defaultValue={field.value} required={field.required} maxLength={field.maxLength} />
        ) : field.name === "passport_no" ? (
          <PassportInput id={id} name={field.name} defaultValue={field.value} placeholder={field.placeholder} required={field.required} maxLength={field.maxLength} />
        ) : generatedCode ? (
          <div className="employee-code-field">
            <input id={id} type={field.input} name={field.name} defaultValue={field.value} placeholder={field.placeholder} required={field.required} readOnly aria-readonly="true" aria-describedby={hintId} maxLength={field.maxLength} autoComplete="off" className="control employee-code-generated" />
            <span className="employee-code-mark">Auto</span>
          </div>
        ) : field.input === "date" || field.input === "time" ? (
          <DefaultDateTimeInput
            id={id}
            type={field.input}
            name={field.name}
            defaultValue={field.value}
            autoFill={!isEdit && !field.value.trim()}
            placeholder={field.placeholder}
            required={field.required}
            readOnly={field.readOnly}
            aria-readonly={field.readOnly ? true : undefined}
            aria-describedby={hintId}
            className="control"
          />
        ) : (
          <input id={id} type={field.input} name={field.name} defaultValue={field.value} placeholder={field.placeholder} required={field.required} readOnly={field.readOnly} aria-readonly={field.readOnly ? true : undefined} aria-describedby={hintId} maxLength={field.maxLength} autoComplete={employeeCode || field.name === "username" ? "off" : field.input === "password" ? "new-password" : undefined} className={employeeCode ? "control employee-code-auto" : "control"} />
        )
      ) : null}

      {field.hint ? (
        <p id={hintId} className="record-hint">
          {field.hint}
        </p>
      ) : null}

      {field.input === "password" && isEdit && !field.required ? (
        <p className="record-hint">Leave this blank to keep the current password.</p>
      ) : null}
    </div>
  );
}

export function BreadForm({
  slug,
  id,
  title,
  fields,
  backHref,
  heading,
  stamp = false,
  embedded = false,
  modal = false,
  error,
  extraSection,
  replacementHistory,
}: {
  slug: string;
  id?: number;
  title: string;
  fields: FormField[];
  backHref: string;
  heading?: string;
  stamp?: boolean;
  embedded?: boolean;
  modal?: boolean;
  error?: string;
  extraSection?: ReactNode;
  replacementHistory?: CandidateReplacementHistoryEntry[];
}) {
  if (slug === "employers" || slug === "employer") {
    return (
      <EmployerForm
        slug={slug}
        id={id}
        title={title}
        fields={fields}
        backHref={backHref}
        action={saveBreadFormStateAction}
        error={error}
        modal={modal || !embedded}
      />
    );
  }
  if (slug === "users") {
    return (
      <UserAccountForm
        slug={slug}
        id={id}
        title={title}
        fields={fields}
        backHref={backHref}
        heading={heading}
        stamp={stamp}
        action={saveBreadFormStateAction}
        error={error}
        modal={modal || !embedded}
      />
    );
  }
  const isEdit = id != null;
  const pageHeading = heading ?? (isEdit ? `Edit ${title}` : `Add ${title}`);
  const pageSub = heading ? "Candidate file" : isEdit ? "Edit record" : "New record";
  const description = isEdit ? `Update the ${title.toLowerCase()} details and save when you are finished.` : `Fill in the details to add a new ${title.toLowerCase()}.`;
  const creatingCandidate = isCandidateCreate(slug, id);
  const creatingEmployee = isEmployeeCreate(slug, id);
  const creatingAgent = isAgentCreate(slug, id);
  const creatingPayment = isPaymentCreate(slug, id);
  const teacherRecord = isTeacherRecord(slug);
  const creatingTeacher = !isEdit && teacherRecord;
  const isCompanier = slug === "companiers" || slug === "companies" || slug === "company";
  const isDocumentType = slug === "document-types" || slug === "document_types";
  const creatingPremium = !isEdit || isCompanier || isDocumentType;
  const candidateForm = slug === "candidates" || slug === "candidate";
  const baseFormClass = creatingEmployee ? "record-card create-form employee-create" : creatingPremium ? "record-card create-form" : "record-card";
  const formClass = candidateForm ? `${baseFormClass} candidate-vibrant` : baseFormClass;
  const panelClass = creatingEmployee ? "create-form employee-create" : creatingPremium ? "create-form" : undefined;
  const employeeFields: FormField[] = creatingEmployee
    ? [
      ...fields,
      { name: "username", label: "Username", input: "text", required: false, multiple: false, options: [], value: "", placeholder: "employee@company.com", hint: "Used to sign in on the login page." },
      { name: "password", label: "Password", input: "password", required: false, multiple: false, options: [], value: "" },
      { name: "password_confirmation", label: "Re-Password", input: "password", required: false, multiple: false, options: [], value: "" },
    ]
    : creatingAgent
      ? [
        ...fields.map((field) =>
          AGENT_REQUIRED_FIELDS.has(field.name)
            ? { ...field, required: true, placeholder: field.name === "code" ? (field.placeholder ?? "#######") : field.placeholder }
            : field,
        ),
        { name: "username", label: "Username", input: "text", required: false, multiple: false, options: [], value: "", placeholder: "agent@company.com", hint: "Used to sign in on the login page." },
        { name: "password", label: "Password", input: "password", required: false, multiple: false, options: [], value: "" },
        { name: "password_confirmation", label: "Re-Password", input: "password", required: false, multiple: false, options: [], value: "" },
      ]
      : creatingTeacher
        ? [
          ...fields.map((field) => (field.name === "status" && !field.value ? { ...field, value: "A" } : field)),
          { name: "username", label: "Username", input: "text", required: false, multiple: false, options: [], value: "", placeholder: "teacher@company.com", hint: "Used to sign in on the login page." },
          { name: "password", label: "Password", input: "password", required: false, multiple: false, options: [], value: "" },
          { name: "password_confirmation", label: "Re-Password", input: "password", required: false, multiple: false, options: [], value: "" },
        ]
        : fields;
  const employeeArrangement = creatingEmployee ? arrangeEmployeeCreateFields(employeeFields) : null;
  const candidateArrangement = creatingCandidate ? arrangeCandidateFields(fields) : null;
  const paymentArrangement = creatingPayment ? arrangePaymentCreateFields(fields) : null;
  const teacherArrangement = teacherRecord ? arrangeTeacherFields(employeeFields) : null;
  const genericArrangement = creatingEmployee || creatingCandidate || creatingPayment || teacherRecord ? null : arrangeRecordFields(employeeFields);
  const hidden = (employeeArrangement ?? candidateArrangement ?? paymentArrangement ?? teacherArrangement ?? genericArrangement)!.hidden;
  const sections = employeeArrangement
    ? employeeArrangement.sections.map((section) => ({
      key: section.key,
      title: section.title,
      description: section.description,
      documents: section.items.some((item) => item.field.input === "file"),
      items: section.items,
    }))
    : candidateArrangement
      ? candidateArrangement.sections.map((section) => ({
        key: section.key,
        title: section.title,
        description: section.description,
        documents: section.key === "documents",
        items: section.items,
      }))
      : paymentArrangement
        ? paymentArrangement.sections
        : teacherArrangement
          ? teacherArrangement.sections
          : (slug === "exams" || slug === "exam"
              ? [...genericArrangement!.sections].sort((a, b) => {
                  const rank = (key: string) => (key === "details" ? 1 : key === "notes" ? 2 : 0);
                  const ra = rank(a.key);
                  const rb = rank(b.key);
                  if (ra !== 0 && rb !== 0) return ra - rb;
                  return 0;
                })
              : genericArrangement!.sections
            ).map((section) => ({
            key: section.key,
            documents: false,
            items: section.items,
            ...recordSectionCopy(section.key),
          }));
  const hiddenInputs = (
    <>
      <input type="hidden" name="slug" value={slug} />
      {id != null ? <input type="hidden" name="id" value={id} /> : null}
      {stamp ? <input type="hidden" name="stamp" value="Y" /> : null}
      <input type="hidden" name="return_to" value={backHref} />
      {hidden.map(({ field, index }) => (
        <input key={`${field.name}-${index}`} type="hidden" name={field.name} value={field.value} />
      ))}
    </>
  );

  const sheet = (
    <>
      <header className="record-header">
        <div className="min-w-0">
          <p className="record-kicker">{pageSub}</p>
          <h1 className="record-title">{pageHeading}</h1>
          <p className="record-lead">{description}</p>
        </div>
        <a href={backHref} className="listing-btn">
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </a>
      </header>
      <BreadFormShell
        action={saveBreadFormStateAction}
        initialError={error}
        className={formClass}
        bodyClassName="record-card-body"
        alertClassName="record-alert mb-4"
        footerClassName="record-footer"
        backHref={backHref}
        premium={creatingPremium || candidateForm}
        hiddenInputs={hiddenInputs}
      >
        <FormSections slug={slug} recordId={id} isEdit={isEdit} premium={creatingPremium || candidateForm} employeeCreate={creatingEmployee} replacementHistory={replacementHistory} sections={sections} />
        {extraSection}
      </BreadFormShell>
    </>
  );

  if (embedded) return sheet;
  if (!modal) return <section className="record-canvas">{sheet}</section>;

  return (
    <FormModal title={pageHeading} description={description} closeHref={backHref} panelClassName={panelClass}>
      <BreadFormShell
        action={saveBreadFormStateAction}
        initialError={error}
        className="form-modal-form"
        bodyClassName="form-modal-body"
        alertClassName="record-alert form-modal-alert"
        footerClassName="form-modal-footer"
        backHref={backHref}
        premium={creatingPremium || candidateForm}
        hiddenInputs={hiddenInputs}
      >
        <FormSections slug={slug} recordId={id} isEdit={isEdit} premium={creatingPremium || candidateForm} employeeCreate={creatingEmployee} replacementHistory={replacementHistory} sections={sections} />
        {extraSection}
      </BreadFormShell>
    </FormModal>
  );
}

const TRANSIENT_LIST_PARAMS = ["create", "edit", "error", "stamp", "idempotency_key", "page", "add_license", "edit_license"] as const;

export function postSaveListHref(slug: string, isEdit: boolean, returnTo: string | null): string {
  const basePath = `/records/${slug}`;
  let target = new URL(basePath, "http://mms.local");
  if (returnTo && returnTo.startsWith("/") && !returnTo.startsWith("//")) {
    try {
      const parsed = new URL(returnTo, "http://mms.local");
      if (
        parsed.origin === "http://mms.local" &&
        (parsed.pathname === basePath ||
          (slug === "payments" && /^\/records\/agents\/\d+\/payment$/.test(parsed.pathname)) ||
          (slug === "licenses" && /^\/records\/companiers(?:\/\d+)?$/.test(parsed.pathname)))
      ) {
        target = parsed;
      }
    } catch {
      // Fall back to the base list path when return_to is malformed.
    }
  }
  for (const key of TRANSIENT_LIST_PARAMS) target.searchParams.delete(key);
  target.searchParams.set("saved", isEdit ? "updated" : "created");
  const qs = target.searchParams.toString();
  return qs ? `${target.pathname}?${qs}` : target.pathname;
}

export async function saveBreadFormStateAction(
  _prevState: FormActionState | undefined,
  formData: FormData,
): Promise<FormActionState> {
  "use server";
  const user = await requireUser();
  const { slug, id, returnTo } = readBreadFormTarget(formData);
  try {
    await submitBreadForm(user, formData, await requestIp());
    redirect(postSaveListHref(slug, id != null, returnTo));
  } catch (error) {
    unstable_rethrow(error);
    return { error: error instanceof Error ? error.message : "Could not save." };
  }
}

export async function saveTicketInvoiceStateAction(
  _prevState: FormActionState | undefined,
  formData: FormData,
): Promise<FormActionState> {
  "use server";
  const user = await requireUser();
  const { id, returnTo } = readBreadFormTarget(formData);
  try {
    await saveTicketInvoiceForm(user, formData, await requestIp());
    redirect(postSaveListHref("ticket-invoices", id != null, returnTo));
  } catch (error) {
    unstable_rethrow(error);
    return { error: error instanceof Error ? error.message : "Could not save ticket invoice." };
  }
}

export async function saveAgencyInvoiceStateAction(
  _prevState: FormActionState | undefined,
  formData: FormData,
): Promise<FormActionState> {
  "use server";
  const user = await requireUser();
  const { id, returnTo } = readBreadFormTarget(formData);
  try {
    await saveAgencyInvoiceForm(user, formData, await requestIp());
    redirect(postSaveListHref("invoices", id != null, returnTo));
  } catch (error) {
    unstable_rethrow(error);
    return { error: error instanceof Error ? error.message : "Could not save invoice." };
  }
}

export async function saveBreadFormAction(formData: FormData): Promise<void> {
  "use server";
  const user = await requireUser();
  const { slug, id, stamp, returnTo } = readBreadFormTarget(formData);
  try {
    await submitBreadForm(user, formData, await requestIp());
    redirect(postSaveListHref(slug, id != null, returnTo));
  } catch (error) {
    unstable_rethrow(error);
    const message = error instanceof Error ? error.message : "Could not save.";
    const target = id == null ? `/records/${slug}/new` : `/records/${slug}/${id}`;
    const idempotencyKey = acceptedIdempotencyKey(String(formData.get("idempotency_key") ?? ""));
    redirect(`${target}?error=${encodeURIComponent(message)}${stamp ? "&stamp=Y" : ""}${idempotencyKey ? `&idempotency_key=${idempotencyKey}` : ""}`);
  }
}
