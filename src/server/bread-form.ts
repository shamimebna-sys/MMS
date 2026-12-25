import { canMutateTable, recordScope, type AccessUser } from "@/lib/auth/permissions";
import { assertLegacySnapshotPreserved, isLegacySnapshotTable } from "@/lib/legacy-snapshots";
import { hashPassword } from "@/lib/auth/password";
import { assignedPassportField, retainPassportHistory } from "@/lib/candidate-passport";
import { allocateAgentCode, AGENT_CODE_EDIT_HINT } from "@/lib/agent-code";
import { allocateEmployeeCode, EMPLOYEE_CODE_EDIT_HINT } from "@/lib/employee-code";
import { allocateEmployerCode, EMPLOYER_CODE_EDIT_HINT } from "@/lib/employer-code";
import { allocateTeacherCode, TEACHER_CODE_EDIT_HINT } from "@/lib/teacher-code";
import { formatExamGroupIds, parseExamGroupIds } from "@/lib/exam-groups";
import { assignLegacyCandidateCode, CANDIDATE_CODE_AGENT_MESSAGE, lockedAgentPrefix } from "@/lib/legacy-candidate-code";
import { pool } from "@/lib/db";
import {
  acceptedIdempotencyKey,
  decideSubmission,
  fingerprintAssigned,
  IdempotencyConflictError,
  IdempotentReplay,
  isUniqueViolation,
  newIdempotencyKey,
  sha256Hex,
  submissionOwnedBy,
} from "@/lib/payment-idempotency";
import { writeAudit } from "@/server/audit";
import {
  COMPANY_STATUS_SELECT_OPTIONS,
  detectClassGroupChange,
  detectReplacementEvent,
  normalizeCompanyStatus,
  normalizeOptionalId,
  validateCandidateCompanyReplacement,
} from "@/lib/candidate-company-status";
import { recordCandidateClassGroupChange, recordCandidateReplacement } from "@/server/candidate-history";
import { readPaymentFacts, syncPaymentChange, withPgTransaction } from "@/server/payment-ledger";
import { readStoredFingerprint } from "@/server/payment-idempotency";
import { newInvoiceNo } from "@/server/wallet";
import { validateCurrencyExchangeRate } from "@/lib/currency-rate";
import {
  COMPANY_CONTACT_TYPE,
  DUPLICATE_COMPANY_EMAIL_MESSAGE,
  INDIVIDUAL_CONTACT_TYPES,
  normalizeCompanyContactType,
  normalizeCompanyEmail,
  validateCompanyContactType,
} from "@/lib/company-contact-type";
import { applyPaymentBalance, type SqlClient } from "@/lib/payment-ledger";
import { arcDataType, arcFieldRows, isArcSlug } from "@/lib/arc-records";
import { immigrationRecipeDataType, immigrationRecipeFieldRows, isImmigrationRecipeSlug } from "@/lib/immigration-recipes";
import { isMoneyReceiptSlug, moneyReceiptDataType, moneyReceiptFieldRows } from "@/lib/money-receipts";
import {
  SUB_AGENT_PAYMENT_STATUS_DEFAULT,
  isSubAgentPaymentRequestSlug,
  subAgentPaymentAmountError,
  subAgentPaymentRequestDataType,
  subAgentPaymentRequestFieldRows,
} from "@/lib/sub-agent-payment-requests";
import { classScheduleDataType, classScheduleFieldRows, isClassScheduleSlug } from "@/lib/class-schedules";
import { euroToBdtRateDataType, euroToBdtRateFieldRows, isEuroToBdtRateSlug } from "@/lib/euro-to-bdt-rates";
import { currencyDataType, currencyFieldRows, isCurrencySlug } from "@/lib/currencies";
import { isSettingsSlug } from "@/lib/settings";
import { isTicketInvoiceMoneyReceiptSlug, TICKET_INVOICE_MONEY_RECEIPT_FIELDS, ticketInvoiceMoneyReceiptDataType, ticketInvoiceMoneyReceiptFieldRows } from "@/lib/ticket-invoice-money-receipts";
import { assertCandidatePositionQuota, normalizeCompanyEntityType, parseLicensePositionsPayload, replaceLicensePositions } from "@/server/license-positions";
import { quoteIdent, resolveResource, visibilitySql, type ResourceDef, type ScopeMode } from "@/server/resources";
import { releaseStoredUploads, storeUpload } from "@/server/uploads";
import { dropDuplicateUserRoleText } from "@/server/user-role-field";

const RECORD_COMMITTED = new WeakSet<object>();

export class UploadDeniedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UploadDeniedError";
  }
}

function markRecordCommitted(error: unknown): void {
  if (typeof error === "object" && error !== null) RECORD_COMMITTED.add(error);
}

function recordWasCommitted(error: unknown): boolean {
  return typeof error === "object" && error !== null && RECORD_COMMITTED.has(error);
}

const IDENT = /^[a-z_][a-z0-9_]*$/;

function isCredentialField(field: { name: string; input: string }): boolean {
  return field.input === "password" || field.name.toLowerCase().includes("password");
}

export type FormChoice = { value: string; label: string };

export type FormField = {
  name: string;
  label: string;
  input: "text" | "textarea" | "number" | "date" | "time" | "email" | "password" | "checkbox" | "select" | "file" | "hidden";
  required: boolean;
  multiple: boolean;
  options: FormChoice[];
  value: string;
  readOnly?: boolean;
  /** Shown only while the control value is empty. Not submitted. */
  placeholder?: string;
  /** Short note under the control. Not submitted. */
  hint?: string;
  maxLength?: number;
  /** null omits the file filter. Undefined keeps the shared file default. */
  accept?: string | null;
};

type FieldRow = {
  field: string;
  type: string;
  display_name: string;
  required: number;
  details: string | null;
};

type RelDetails = {
  table?: string;
  type?: string;
  column?: string;
  key?: string;
  label?: string;
  pivot_table?: string;
  options?: Record<string, string> | string[];
  default?: string;
};

const TICKET_INVOICE_MONEY_RECEIPT_REQUIRED_FIELDS = new Set(
  TICKET_INVOICE_MONEY_RECEIPT_FIELDS.filter((field) => field.required && field.field !== "id").map((field) => field.field),
);

function todayIsoDate(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export async function prefillTicketInvoiceMoneyReceiptFields(
  fields: FormField[],
  ticketInvoiceRaw: string | undefined,
): Promise<void> {
  if (!ticketInvoiceRaw || !/^\d+$/.test(ticketInvoiceRaw)) return;
  const ticketInvoiceId = Number(ticketInvoiceRaw);
  const [nextNoRes, invoiceRes] = await Promise.all([
    pool.query<{ next_no: string }>(
      `SELECT (COALESCE(MAX(CASE WHEN btrim(COALESCE(receipt_no, '')) ~ '^[0-9]+$' THEN btrim(receipt_no)::bigint ELSE 0 END), 0) + 1)::text AS next_no
       FROM ticket_invoice_money_receipts`,
    ),
    pool.query<{ received_from: string | null; total: string | number | null }>(
      `SELECT COALESCE(NULLIF(btrim(t.bill_to_name), ''), c.name, a.name, cand.name, '') AS received_from,
              t.total
       FROM ticket_invoices t
       LEFT JOIN companiers c ON c.id = t.companier_id
       LEFT JOIN agenciers a ON a.id = t.agencier_id
       LEFT JOIN candidates cand ON cand.id = t.candidate_id
       WHERE t.id = $1
       LIMIT 1`,
      [ticketInvoiceId],
    ),
  ]);
  const nextNo = (nextNoRes.rows[0]?.next_no ?? "1").trim();
  const invoice = invoiceRes.rows[0];
  const rawTotal = invoice?.total != null ? Number(invoice.total) : NaN;
  const amount = Number.isFinite(rawTotal) ? String(Math.round(rawTotal * 100) / 100) : "";
  const receivedFrom = (invoice?.received_from ?? "").trim();

  const defaults: Record<string, string> = {
    receipt_no: nextNo,
    amount,
    received_from: receivedFrom,
    received_for: "Air Ticket",
    receipt_date: todayIsoDate(),
    payment_method: "Cash",
  };

  for (const field of fields) {
    const fallback = defaults[field.name];
    if (!fallback) continue;
    if (field.name === "payment_method") {
      if (!field.value || field.value.trim().toUpperCase() === "CASH") {
        field.value = fallback;
      }
      continue;
    }
    if (!field.value.trim()) {
      field.value = fallback;
    }
  }
}

export function isPaymentRequestPrefillSlug(slug: string): boolean {
  return (
    slug === "payment-requests" ||
    slug === "payment_requests" ||
    slug === "sub-agent-payment-requests" ||
    slug === "sub_agent_payment_requests"
  );
}

export async function prefillPaymentRequestFields(
  fields: FormField[],
  candidateRaw: string | undefined,
  viewer?: AccessUser | null,
): Promise<void> {
  if (!candidateRaw || !/^\d+$/.test(candidateRaw)) return;
  const candidateId = Number(candidateRaw);
  const candidatesResource = resolveResource("candidates");
  const params: unknown[] = [candidateId];
  const visibility =
    candidatesResource && viewer
      ? ` AND c.id IN (SELECT id FROM candidates WHERE ${visibilitySql(candidatesResource, viewer, params)})`
      : "";
  const result = await pool.query<{
    agent_id: number | null;
    sub_agent_id: number | null;
    class_group_id: number | null;
    fee_amount: string | number | null;
  }>(
    `SELECT c.agent_id,
            c.sub_agent_id,
            c.class_group_id,
            cg.fee_amount
     FROM candidates c
     LEFT JOIN class_groups cg ON cg.id = c.class_group_id
     WHERE c.id = $1
       AND c.deleted_at IS NULL${visibility}
     LIMIT 1`,
    params,
  );
  const row = result.rows[0];
  if (!row) return;

  const rawFee = row.fee_amount != null ? Number(row.fee_amount) : NaN;
  const formattedAmount =
    Number.isFinite(rawFee) && rawFee > 0 ? String(Math.round(rawFee * 100) / 100) : "";

  const defaults: Record<string, string> = {
    agent_id: row.agent_id != null ? String(row.agent_id) : "",
    sub_agent_id: row.sub_agent_id != null ? String(row.sub_agent_id) : "",
    group_id: row.class_group_id != null ? String(row.class_group_id) : "",
    amount: formattedAmount,
  };

  for (const field of fields) {
    const fallback = defaults[field.name];
    if (!fallback) continue;
    if (field.name === "amount") {
      const existingNum = Number(field.value.trim());
      if (!field.value.trim() || !Number.isFinite(existingNum) || existingNum <= 0) {
        field.value = fallback;
      }
      continue;
    }
    if (!field.value.trim()) {
      field.value = fallback;
    }
  }
}

function safe(value: string | undefined): string | null {
  if (!value || !IDENT.test(value)) return null;
  return value;
}

function detailsOf(raw: string | null): RelDetails {
  if (!raw) return {};
  try {
    return JSON.parse(raw) as RelDetails;
  } catch {
    return {};
  }
}

function choices(details: RelDetails): FormChoice[] {
  const options = details.options;
  if (Array.isArray(options)) return options.map((option) => ({ value: String(option), label: String(option) }));
  if (options && typeof options === "object") {
    return Object.entries(options)
      .filter(([value]) => value !== "")
      .map(([value, label]) => ({ value, label: String(label) }));
  }
  return [];
}

async function columnTypes(table: string): Promise<Map<string, string>> {
  const result = await pool.query(
    `SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1`,
    [table],
  );
  return new Map(result.rows.map((row: { column_name: string; data_type: string }) => [row.column_name, row.data_type]));
}

async function columnSet(table: string): Promise<Set<string>> {
  const types = await columnTypes(table);
  return new Set(types.keys());
}

type ColumnCatalog = Map<string, Map<string, string>>;

/** Tables this form load may check. The catalog built from them is local to the call. */
function formMetadataTables(table: string, rows: FieldRow[]): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  const add = (name: string) => {
    if (seen.has(name)) return;
    seen.add(name);
    names.push(name);
  };
  add(table);
  for (const row of rows) {
    if (row.type !== "relationship") continue;
    const details = detailsOf(row.details);
    if (details.type !== "belongsTo" && !(table === "announcements" && details.type === "belongsToMany")) continue;
    const related = safe(details.table);
    const column = safe(details.column);
    if (!related || (details.type === "belongsTo" && !column)) continue;
    add(related);
  }
  return names;
}

async function loadColumnCatalog(tables: string[]): Promise<ColumnCatalog> {
  const catalog: ColumnCatalog = new Map(tables.map((table) => [table, new Map()]));
  if (tables.length === 0) return catalog;
  const result = await pool.query(
    `SELECT table_name, column_name, data_type
     FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = ANY($1::text[])`,
    [tables],
  );
  for (const row of result.rows as { table_name: string; column_name: string; data_type: string }[]) {
    catalog.get(row.table_name)?.set(row.column_name, row.data_type);
  }
  return catalog;
}

function columnNames(catalog: ColumnCatalog, table: string): Set<string> {
  return new Set(catalog.get(table)?.keys() ?? []);
}

function scopeFor(table: string, columns: Set<string>): ResourceDef {
  const existing = resolveResource(table) ?? resolveResource(table.replace(/_/g, "-"));
  if (existing) return existing;
  let scope: ScopeMode = { mode: "reference" };
  if (table === "sub_agents" && columns.has("agent_id")) {
    scope = { mode: "column", candidate: "id", agent: "agent_id", subAgent: "id", agencier: "agent_id", companier: "agent_id" };
  } else if (columns.has("candidate_id")) scope = { mode: "candidate-child", column: "candidate_id" };
  return { slug: table, table, title: table, group: "", columns: ["id"], search: [], softDelete: columns.has("deleted_at"), scope };
}

async function typeOf(slug: string): Promise<{ id: number; slug: string; table: string; title: string; synthetic?: boolean } | null> {
  const result = await pool.query(
    `SELECT id, slug, name, display_name_singular FROM data_types
     WHERE slug = $1 OR name = $1 OR slug = replace($1, '_', '-') OR name = replace($1, '-', '_')
     LIMIT 1`,
    [slug],
  );
  const row = result.rows[0] as { id: number; slug: string; name: string; display_name_singular: string } | undefined;
  if (row) return { id: row.id, slug: row.slug, table: row.name, title: row.display_name_singular };
  if (isArcSlug(slug)) return arcDataType("form");
  if (isMoneyReceiptSlug(slug)) return moneyReceiptDataType("form");
  if (isSubAgentPaymentRequestSlug(slug)) return subAgentPaymentRequestDataType("form");
  if (isClassScheduleSlug(slug)) return classScheduleDataType("form");
  if (isEuroToBdtRateSlug(slug)) return euroToBdtRateDataType("form");
  if (isCurrencySlug(slug)) return currencyDataType("form");
  if (isTicketInvoiceMoneyReceiptSlug(slug)) return ticketInvoiceMoneyReceiptDataType("form");
  if (isImmigrationRecipeSlug(slug)) return immigrationRecipeDataType("form");
  return null;
}

function inputFor(type: string): FormField["input"] {
  if (type === "text_area" || type === "rich_text_box" || type === "markdown_editor" || type === "code_editor") return "textarea";
  if (type === "number") return "number";
  if (type === "date") return "date";
  if (type === "time") return "time";
  if (type === "email") return "email";
  if (type === "password") return "password";
  if (type === "image" || type === "file" || type === "multiple_images") return "file";
  if (type === "select_dropdown" || type === "radio_btn" || type === "relationship") return "select";
  return "text";
}

const AGENT_CANDIDATE_ADD = new Set([
  "code", "name", "nationality", "blood_group", "status", "class_group_id", "agent_id", "sub_agent_id",
  "father_name", "mother_name", "gender", "dob", "bid", "nid", "passport_no", "passport_issue_date", "passport_expire_date",
  "nid_file_path", "passport_file_path", "cv_file_path", "present_address_house", "permanent_address_house",
  "full_photo_file_path", "half_photo_file_path", "basic_info_career", "basic_info_special", "other_skills", "agencier_id", "companier_id",
  "applied_position_id", "applied_position_source",
  "remarks", "email", "secondary_email", "mobile", "secondary_mobile", "emergency_mobile",
]);

const AGENT_REQUIRED = new Set(["name", "passport_no", "email", "mobile"]);

export function shapeAgentCandidateForm(fields: FormField[]): FormField[] {
  const matched = fields
    .filter((field) => AGENT_CANDIDATE_ADD.has(field.name))
    .map((field) => ({ ...field, required: AGENT_REQUIRED.has(field.name) }));
  const covered = new Set(matched.filter((field) => field.input === "select").map((field) => field.name));
  const kept = matched.filter((field) => field.input === "select" || !covered.has(field.name));
  kept.push(
    { name: "password", label: "Password", input: "password", required: false, multiple: false, options: [], value: "" },
    { name: "password_confirmation", label: "Re-Password", input: "password", required: false, multiple: false, options: [], value: "" },
  );
  return kept;
}

async function relatedChoices(
  table: string,
  label: string | undefined,
  selected: string,
  restrict?: { column: "id" | "agent_id"; value: number },
  knownColumns?: Set<string>,
): Promise<FormChoice[]> {
  const columns = knownColumns ?? (await columnSet(table));
  const fancy = (label === "agent_details_info" || label === "teacher_info" || label === "candidate_details_info" || label === "group_info" || label === "sub_agent_details_info") && columns.has("code") && columns.has("name");
  const labelColumn = label && columns.has(label) ? label : ["name", "title", "display_name", "full_name", "code"].find((column) => columns.has(column));
  const labelSql = fancy
    ? `trim(both ' ' FROM concat_ws(' ', CASE WHEN NULLIF(btrim(code::text), '') IS NULL THEN NULL ELSE '(' || btrim(code::text) || ')' END, NULLIF(btrim(name::text), '')))`
    : labelColumn
      ? `${quoteIdent(labelColumn)}::text`
      : "id::text";
  const where = restrict ? `WHERE ${quoteIdent(restrict.column)} = $1` : "";
  const rows = await pool.query(
    `SELECT id::text AS value, COALESCE(${labelSql}::text, id::text) AS label FROM ${quoteIdent(table)} ${where} ORDER BY 2 NULLS LAST LIMIT 500`,
    restrict ? [restrict.value] : [],
  );
  const options = (rows.rows as FormChoice[]).map((row) => ({
    value: row.value,
    label: String(row.label ?? "").replace(/\s+null$/i, "").trim() || String(row.value),
  }));
  if (selected && !options.some((option) => option.value === selected)) options.unshift({ value: selected, label: selected });
  return options;
}

function shiftPlaceholders(sql: string, offset: number): string {
  return sql.replace(/\$(\d+)/g, (_match, number: string) => `$${offset + Number(number)}`);
}

async function findAgencyAgentForViewer(viewer: AccessUser | undefined): Promise<{ id: number; label: string } | null> {
  if (!viewer || (viewer.roleName !== "Agency" && viewer.roleName !== "Agencier")) return null;
  if (viewer.agentId != null && viewer.agentId > 0) {
    const res = await pool.query<{ id: number; code: string | null; name: string | null }>(
      `SELECT id, code, name FROM agents WHERE id = $1 AND deleted_at IS NULL LIMIT 1`,
      [viewer.agentId],
    );
    const row = res.rows[0];
    if (row) {
      const code = String(row.code ?? "").trim();
      const name = String(row.name ?? "").trim() || viewer.name || `Agent #${row.id}`;
      return { id: Number(row.id), label: code ? `(${code}) ${name}` : name };
    }
  }
  if (viewer.agencierId == null || viewer.agencierId <= 0) return null;
  const agRes = await pool.query<{ id: number; code: string | null; name: string | null; email: string | null }>(
    `SELECT id, code, name, email FROM agenciers WHERE id = $1 AND deleted_at IS NULL LIMIT 1`,
    [viewer.agencierId],
  );
  const ag = agRes.rows[0];
  const agName = String(ag?.name ?? "").trim() || viewer.name || `Agency #${viewer.agencierId}`;
  const agEmail = String(ag?.email ?? "").trim();
  const agCode = String(ag?.code ?? "").trim();
  const match = await pool.query<{ id: number; code: string | null; name: string | null }>(
    `SELECT id, code, name
     FROM agents
     WHERE deleted_at IS NULL
       AND (
         ($1 <> '' AND LOWER(btrim(COALESCE(email, ''))) = LOWER($1))
         OR ($2 <> '' AND LOWER(btrim(COALESCE(name, ''))) = LOWER($2))
       )
     ORDER BY id ASC
     LIMIT 1`,
    [agEmail, agName],
  );
  if (match.rows[0]) {
    const row = match.rows[0];
    const code = String(row.code ?? "").trim();
    const name = String(row.name ?? "").trim() || agName;
    return { id: Number(row.id), label: code ? `(${code}) ${name}` : name };
  }
  return { id: 0, label: agCode ? `(${agCode}) ${agName}` : agName };
}

async function resolveOrCreateAgencyAgentId(db: SqlClient, user: AccessUser): Promise<number | null> {
  if (user.roleName !== "Agency" && user.roleName !== "Agencier") return null;
  if (user.agentId != null && user.agentId > 0) return user.agentId;
  if (user.agencierId == null || user.agencierId <= 0) return null;
  const agRes = await db.query<{
    id: number;
    name: string | null;
    email: string | null;
    mobile: string | null;
    phone: string | null;
    address: string | null;
  }>(
    `SELECT id, name, email, mobile, phone, address
     FROM agenciers
     WHERE id = $1 AND deleted_at IS NULL
     LIMIT 1`,
    [user.agencierId],
  );
  const ag = agRes.rows[0];
  const agName = String(ag?.name ?? "").trim() || user.name || `Agency #${user.agencierId}`;
  const agEmail = String(ag?.email ?? "").trim();
  const existing = await db.query<{ id: number }>(
    `SELECT id
     FROM agents
     WHERE deleted_at IS NULL
       AND (
         ($1 <> '' AND LOWER(btrim(COALESCE(email, ''))) = LOWER($1))
         OR ($2 <> '' AND LOWER(btrim(COALESCE(name, ''))) = LOWER($2))
       )
     ORDER BY id ASC
     LIMIT 1`,
    [agEmail, agName],
  );
  if (existing.rows[0]) return Number(existing.rows[0].id);

  const code = await allocateAgentCode(db);
  const inserted = await db.query<{ id: number }>(
    `INSERT INTO agents (code, name, email, mobile, phone, address, status, created_at, updated_at)
     VALUES ($1, $2, NULLIF($3, ''), NULLIF($4, ''), NULLIF($5, ''), NULLIF($6, ''), 'A', NOW(), NOW())
     RETURNING id`,
    [
      code,
      agName,
      agEmail,
      String(ag?.mobile ?? "").trim(),
      String(ag?.phone ?? "").trim(),
      String(ag?.address ?? "").trim(),
    ],
  );
  return inserted.rows[0] ? Number(inserted.rows[0].id) : null;
}

export async function loadBreadForm(slug: string, mode: "add" | "edit", id: number | null, viewer?: AccessUser | null): Promise<{ title: string; slug: string; fields: FormField[] } | null> {
  if (isSettingsSlug(slug)) {
    if (mode !== "edit" || id == null || !viewer) return null;
    const { loadSettingForm } = await import("@/server/settings");
    return loadSettingForm(viewer, id);
  }
  const type = await typeOf(slug);
  if (!type) return null;
  const flag = mode === "add" ? "add" : "edit";
  const fieldRows = type.synthetic
    ? type.table === "invoice_money_receipts"
      ? moneyReceiptFieldRows(flag)
      : type.table === "sub_agent_payment_requests"
        ? subAgentPaymentRequestFieldRows(flag)
        : type.table === "class_schedules"
          ? classScheduleFieldRows(flag)
          : type.table === "euro_to_bdt_rates"
            ? euroToBdtRateFieldRows(flag)
            : type.table === "currencies"
              ? currencyFieldRows(flag)
              : type.table === "ticket_invoice_money_receipts"
                ? ticketInvoiceMoneyReceiptFieldRows(flag)
                : isImmigrationRecipeSlug(type.slug)
                  ? immigrationRecipeFieldRows(flag)
                  : arcFieldRows(flag)
    : ((
      await pool.query(
        `SELECT field, type, display_name, required, details FROM data_rows WHERE data_type_id = $1 AND ${flag} = 1 ORDER BY "order", id`,
        [type.id],
      )
    ).rows as FieldRow[]);
  const catalog = await loadColumnCatalog(formMetadataTables(type.table, fieldRows));
  const columns = catalog.get(type.table) ?? new Map<string, string>();
  let current: Record<string, string> = {};
  if (id != null) {
    if (!viewer) return null;
    const names = [...columns.keys()].filter((name) => IDENT.test(name));
    const resource = scopeFor(type.table, new Set(columns.keys()));
    const params: unknown[] = [id];
    const visibility = visibilitySql(resource, viewer, params);
    const selected = await pool.query(
      `SELECT ${names.map((name) => `${quoteIdent(name)}::text AS ${quoteIdent(name)}`).join(", ")}
       FROM ${quoteIdent(type.table)}
       WHERE id = $1 AND id IN (SELECT id FROM ${quoteIdent(type.table)} WHERE ${visibility})`,
      params,
    );
    const row = selected.rows[0] as Record<string, string> | undefined;
    if (!row) return null;
    current = row;
  }
  const parentAgent = viewer?.roleName === "Sub Agent" && viewer.subAgentId != null
    ? await pool.query(`SELECT agent_id FROM sub_agents WHERE id = $1`, [viewer.subAgentId])
    : null;
  const parentAgentId = Number((parentAgent?.rows[0] as { agent_id?: number } | undefined)?.agent_id) || null;
  const fields: FormField[] = [];
  for (const row of fieldRows) {
    if (row.type === "hidden") continue;
    const details = detailsOf(row.details);
    if (row.type === "relationship") {
      const related = safe(details.table);
      if (type.table === "announcements" && details.type === "belongsToMany" && related === "class_groups") {
        let value = "";
        if (id != null) {
          const selectedGroups = await pool.query<{ class_group_id: string }>(
            `SELECT class_group_id::text AS class_group_id FROM announcement_class_groups WHERE announcement_id = $1 ORDER BY id`,
            [id],
          );
          value = selectedGroups.rows.map((item) => item.class_group_id).filter(Boolean).join(",");
        }
        fields.push({
          name: "class_group_ids",
          label: row.display_name,
          input: "select",
          required: row.required === 1,
          multiple: true,
          options: await relatedChoices(related, details.label, "", undefined, columnNames(catalog, related)),
          value,
        });
        continue;
      }
      const column = safe(details.column);
      if (!related || details.type !== "belongsTo" || !column || !columns.has(column)) continue;
      const value = (current[column] ?? "").trim();
      let restrict: { column: "id" | "agent_id"; value: number } | undefined;
      let fieldValue = value;
      let fieldReadOnly: boolean | undefined;
      let customOptions: FormChoice[] | undefined;
      if (viewer?.roleName === "Agent" && viewer.agentId != null) {
        if (column === "agent_id") {
          restrict = { column: "id", value: viewer.agentId };
          fieldReadOnly = true;
          if (mode === "add" || !fieldValue) fieldValue = String(viewer.agentId);
        } else if (column === "sub_agent_id") {
          restrict = { column: "agent_id", value: viewer.agentId };
        }
      }
      if (viewer?.roleName === "Sub Agent" && viewer.subAgentId != null) {
        if (column === "sub_agent_id") {
          restrict = { column: "id", value: viewer.subAgentId };
          fieldReadOnly = true;
          if (mode === "add" || !fieldValue) fieldValue = String(viewer.subAgentId);
        } else if (column === "agent_id" && parentAgentId != null) {
          restrict = { column: "id", value: parentAgentId };
          fieldReadOnly = true;
          if (mode === "add" || !fieldValue) fieldValue = String(parentAgentId);
        }
      }
      if (viewer?.roleName === "Company" && viewer.companierId != null && viewer.companierId > 0 && column === "companier_id") {
        restrict = { column: "id", value: viewer.companierId };
        fieldReadOnly = true;
        if (mode === "add" || !fieldValue) fieldValue = String(viewer.companierId);
      }
      if (type.table === "candidates" && (viewer?.roleName === "Agency" || viewer?.roleName === "Agencier")) {
        if (column === "agent_id") {
          const agencyAgent = await findAgencyAgentForViewer(viewer);
          if (agencyAgent) {
            fieldReadOnly = true;
            if (agencyAgent.id > 0) {
              restrict = { column: "id", value: agencyAgent.id };
              if (mode === "add" || !fieldValue) fieldValue = String(agencyAgent.id);
            } else {
              fieldValue = "__self__";
              customOptions = [{ value: "__self__", label: agencyAgent.label }];
            }
          }
        } else if (column === "agencier_id" && viewer.agencierId != null && viewer.agencierId > 0) {
          restrict = { column: "id", value: viewer.agencierId };
          fieldReadOnly = true;
          if (mode === "add" || !fieldValue) fieldValue = String(viewer.agencierId);
        }
      }
      const multiExamGroup = type.table === "exams" && column === "class_group_id";
      const normalizedValue = multiExamGroup ? parseExamGroupIds(fieldValue).join(",") : fieldValue;
      fields.push({
        name: column,
        label: row.display_name,
        input: "select",
        required: row.required === 1,
        multiple: multiExamGroup,
        options:
          customOptions ??
          (await relatedChoices(related, details.label, multiExamGroup ? "" : fieldValue, restrict, columnNames(catalog, related))),
        value: normalizedValue,
        readOnly: fieldReadOnly,
      });
      continue;
    }
    const rawColumn = safe(row.field);
    const column = type.table === "manpower_trainings" && rawColumn === "traininig_end_date" ? "training_end_date" : rawColumn;
    if (!column || !columns.has(column)) continue;
    if (type.table === "medicals" && column === "country_id" && fields.some((field) => field.name === "country_id" && field.input === "select")) continue;
    if (type.table === "manpower_trainings" && column === "certificate_expire_date") continue;
    const input = column.endsWith("_file_path") ? "file" : column === "passport_no" ? "text" : inputFor(row.type);
    let value = id == null ? String(details.default ?? "") : (current[column] ?? "");
    value = value.trim();
    if (column === "balance" && id == null && !value) value = "0";
    if (type.table === "candidates" && mode === "add" && column === "status") value = "A";
    if (type.table === "payments" && mode === "add" && column === "invoice_no" && !value) value = newInvoiceNo();
    if (input === "date" && value.length >= 10) value = value.slice(0, 10);
    if (input === "time") value = value.length >= 16 ? value.slice(11, 16) : value.slice(0, 5);
    fields.push({
      name: column,
      label: type.table === "manpower_trainings" && rawColumn === "traininig_end_date" ? "Training End Date" : row.display_name,
      input: type.table === "payments" && column === "invoice_no" ? "text" : input,
      required:
        row.required === 1 ||
        (type.table === "ticket_invoice_money_receipts" && TICKET_INVOICE_MONEY_RECEIPT_REQUIRED_FIELDS.has(column)),
      multiple: false,
      options: input === "select" ? choices(details) : [],
      value,
      readOnly: type.table === "payments" && mode === "add" && column === "invoice_no" ? true : undefined,
    });
  }
  if (type.table === "companiers" && columns.has("owner_name") && !fields.some((field) => field.name === "owner_name")) {
    fields.unshift({
      name: "owner_name",
      label: "Company Type",
      input: "select",
      required: true,
      multiple: false,
      options: [
        { value: "Company", label: "Company" },
        { value: "Individual", label: "Individual" },
      ],
      value: id == null ? "Company" : normalizeCompanyEntityType(current.owner_name),
    });
  }
  if (type.table === "candidates" && (columns.has("applied_position_id") || columns.has("applied_position"))) {
    const posRes = await pool.query<{ id: number; title: string | null }>(
      `SELECT id, title
       FROM positions
       WHERE btrim(COALESCE(title, '')) <> ''
         AND (status IS NULL OR btrim(status) <> 'I')
       ORDER BY title ASC, id ASC`,
    );
    const positionChoices: FormChoice[] = posRes.rows.map((p) => ({
      value: String(p.id),
      label: (p.title ?? "").trim(),
    }));
    let selectedPosId = (current.applied_position_id ?? "").trim();
    let appliedSource = (current.applied_position_source ?? "").trim();
    let jobPageHint: string | undefined;

    if (id != null) {
      const regRes = await pool.query<{ job_id: string | null; job_name: string | null }>(
        `SELECT al.metadata->>'jobId' AS job_id,
                g.name AS job_name
         FROM audit_logs al
         LEFT JOIN class_groups g ON g.id::text = al.metadata->>'jobId'
         WHERE al.entity_type = 'candidates'
           AND al.entity_id = $1
           AND al.action = 'register'
           AND NULLIF(btrim(al.metadata->>'jobId'), '') IS NOT NULL
         ORDER BY al.id DESC
         LIMIT 1`,
        [String(id)],
      );
      const regJobName = (regRes.rows[0]?.job_name ?? "").trim();
      if (regRes.rows.length > 0 && !appliedSource) {
        appliedSource = "job_page";
      }
      if (!selectedPosId) {
        const matchText = ((current.applied_position ?? "").trim() || regJobName).toLowerCase();
        if (matchText) {
          const matched = positionChoices.find((opt) => opt.label.toLowerCase() === matchText);
          if (matched) selectedPosId = matched.value;
        }
      }
      if (appliedSource === "job_page") {
        jobPageHint = regJobName
          ? `Already applied from job page (${regJobName}).`
          : "Already applied from job page.";
      }
    }

    if (columns.has("applied_position_id") && !fields.some((field) => field.name === "applied_position_id")) {
      fields.push({
        name: "applied_position_id",
        label: "Applied Position",
        input: "select",
        required: false,
        multiple: false,
        options: positionChoices,
        value: selectedPosId,
        hint: jobPageHint,
      });
    }
    if (columns.has("applied_position_source") && !fields.some((field) => field.name === "applied_position_source")) {
      fields.push({
        name: "applied_position_source",
        label: "Application Status",
        input: "select",
        required: false,
        multiple: false,
        options: [
          { value: "desired", label: "Wants to Apply (from Add Candidate)" },
          { value: "job_page", label: "Already Applied (from Job Page)" },
        ],
        value: appliedSource || (id == null ? "desired" : ""),
      });
    }
  }
  if (type.table === "companiers" && columns.has("contact_type") && !fields.some((field) => field.name === "contact_type")) {
    const entityType = id == null ? "Company" : normalizeCompanyEntityType(current.owner_name);
    const contactTypeField: FormField = {
      name: "contact_type",
      label: "Contact Type",
      input: "select",
      required: true,
      multiple: false,
      options:
        entityType === "Individual"
          ? INDIVIDUAL_CONTACT_TYPES.map((value) => ({ value, label: value }))
          : [{ value: COMPANY_CONTACT_TYPE, label: COMPANY_CONTACT_TYPE }],
      value: normalizeCompanyContactType(entityType, current.contact_type),
    };
    const ownerIdx = fields.findIndex((field) => field.name === "owner_name");
    if (ownerIdx >= 0) fields.splice(ownerIdx + 1, 0, contactTypeField);
    else fields.unshift(contactTypeField);
  }
  if (type.table === "companiers") {
    const pushIfMissing = (field: FormField) => {
      if (columns.has(field.name) && !fields.some((existing) => existing.name === field.name)) {
        fields.push(field);
      }
    };
    pushIfMissing({
      name: "id_no",
      label: "ID No",
      input: "text",
      required: false,
      multiple: false,
      options: [],
      value: current.id_no ?? "",
    });
    pushIfMissing({
      name: "id_file_path",
      label: "ID Upload",
      input: "file",
      required: false,
      multiple: false,
      options: [],
      value: current.id_file_path ?? "",
      accept: "image/jpeg,image/png,image/webp,application/pdf",
    });
    const rawLiabilityExpire = current.employer_liability_expire_date ?? "";
    pushIfMissing({
      name: "employer_liability_expire_date",
      label: "Expired Date",
      input: "date",
      required: false,
      multiple: false,
      options: [],
      value: rawLiabilityExpire.length >= 10 ? rawLiabilityExpire.slice(0, 10) : rawLiabilityExpire,
    });
    pushIfMissing({
      name: "employer_liability_file_path",
      label: "Upload",
      input: "file",
      required: false,
      multiple: false,
      options: [],
      value: current.employer_liability_file_path ?? "",
      accept: "image/jpeg,image/png,image/webp,application/pdf",
    });
    pushIfMissing({
      name: "rental_agreement_file_path",
      label: "Rental Agreement",
      input: "file",
      required: false,
      multiple: false,
      options: [],
      value: current.rental_agreement_file_path ?? "",
      accept: "image/jpeg,image/png,image/webp,application/pdf",
    });
  }
  if (type.table === "document_types" && columns.has("file_path") && !fields.some((field) => field.name === "file_path")) {
    fields.push({
      name: "file_path",
      label: "Document",
      input: "file",
      required: false,
      multiple: false,
      options: [],
      value: current.file_path ?? "",
      accept: "image/jpeg,image/png,image/webp,application/pdf",
    });
  }
  if (type.table === "licenses" && columns.has("ame") && !fields.some((field) => field.name === "ame")) {
    const ameField: FormField = {
      name: "ame",
      label: "A.M.E",
      input: "text",
      required: false,
      multiple: false,
      options: [],
      value: current.ame ?? "",
    };
    const licenseNoIdx = fields.findIndex((field) => field.name === "license_no");
    if (licenseNoIdx >= 0) fields.splice(licenseNoIdx + 1, 0, ameField);
    else fields.push(ameField);
  }
  if (type.table === "candidates" && columns.has("company_status")) {
    const companyStatusField: FormField = {
      name: "company_status",
      label: "Company Status",
      input: "select",
      required: false,
      multiple: false,
      options: COMPANY_STATUS_SELECT_OPTIONS,
      value: normalizeCompanyStatus(current.company_status),
    };
    const existingIdx = fields.findIndex((field) => field.name === "company_status");
    if (existingIdx >= 0) fields[existingIdx] = companyStatusField;
    else fields.push(companyStatusField);
  }
  if (type.table === "candidates" && columns.has("replaced_by_candidate_id")) {
    const existingReplacedIdx = fields.findIndex((field) => field.name === "replaced_by_candidate_id");
    if (existingReplacedIdx >= 0) {
      const existing = fields[existingReplacedIdx]!;
      fields[existingReplacedIdx] = {
        ...existing,
        options: id != null ? existing.options.filter((opt) => opt.value !== String(id)) : existing.options,
      };
    } else {
      const value = (current.replaced_by_candidate_id ?? "").trim();
      const rawOptions = await relatedChoices("candidates", "candidate_details_info", value, undefined, new Set(columns.keys()));
      fields.push({
        name: "replaced_by_candidate_id",
        label: "Replaced By",
        input: "select",
        required: false,
        multiple: false,
        options: id != null ? rawOptions.filter((opt) => opt.value !== String(id)) : rawOptions,
        value,
      });
    }
  }
  const editable = type.table === "candidates" && mode === "edit" ? fields.filter((field) => !isCredentialField(field)) : fields;
  const shaped =
    type.table === "users"
      ? dropDuplicateUserRoleText(editable)
      : type.table === "manpower_trainings"
        ? orderManpowerTrainingFields(editable)
        : editable;
  const presented =
    type.table === "employees"
      ? presentGeneratedCode(shaped, mode, EMPLOYEE_CODE_EDIT_HINT)
      : type.table === "employers"
        ? presentGeneratedCode(shaped, mode, EMPLOYER_CODE_EDIT_HINT)
        : type.table === "agents"
          ? presentGeneratedCode(shaped, mode, AGENT_CODE_EDIT_HINT)
          : type.table === "teachers"
            ? presentGeneratedCode(shaped, mode, TEACHER_CODE_EDIT_HINT)
            : shaped;
  return { title: type.title, slug: type.slug, fields: presented };
}

const MANPOWER_TRAINING_FIELD_ORDER = [
  "training_start_date",
  "training_end_date",
  "certificate_issue_date",
  "status",
  "certificate_file_path",
  "manpower_file_path",
  "finger_print_file_path",
] as const;

function orderManpowerTrainingFields(fields: FormField[]): FormField[] {
  const rank = new Map<string, number>(MANPOWER_TRAINING_FIELD_ORDER.map((name, index) => [name, index]));
  return [...fields].sort((a, b) => (rank.get(a.name) ?? 999) - (rank.get(b.name) ?? 999));
}

function presentGeneratedCode(fields: FormField[], mode: "add" | "edit", editHint: string): FormField[] {
  return fields.map((field) => {
    if (field.name !== "code") return field;
    if (mode === "add") {
      return {
        ...field,
        readOnly: true,
        required: false,
        value: "",
        placeholder: "#######",
      };
    }
    return { ...field, readOnly: true, required: false, hint: editHint };
  });
}

function coerce(value: string, dataType: string, input: FormField["input"]): string | number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (input === "checkbox") return trimmed === "1" || trimmed === "on" || trimmed === "true" ? 1 : 0;
  if (dataType === "integer" || dataType === "bigint" || dataType === "smallint") {
    const parsed = Number(trimmed);
    if (!Number.isInteger(parsed)) throw new Error("Enter a whole number.");
    return parsed;
  }
  if (dataType === "numeric" || dataType === "double precision" || dataType === "real") {
    if (!/^-?\d+(\.\d+)?$/.test(trimmed)) throw new Error("Enter a number.");
    return trimmed;
  }
  return trimmed;
}

async function assertCandidateVisible(user: AccessUser, candidateId: number): Promise<void> {
  if (!Number.isInteger(candidateId) || candidateId <= 0) throw new Error("You cannot use this candidate.");
  const resource = resolveResource("candidates");
  if (!resource) throw new Error("You cannot use this candidate.");
  const params: unknown[] = [candidateId];
  const visibility = visibilitySql(resource, user, params);
  const found = await pool.query(`SELECT 1 FROM candidates WHERE id = $1 AND ${visibility} LIMIT 1`, params);
  if ((found.rowCount ?? 0) === 0) throw new Error("You cannot use this candidate.");
}

async function createRecordUserLogin(
  db: SqlClient,
  options: {
    roleName: "Employee" | "Employer" | "Agent" | "Teacher";
    linkColumn: "employee_id" | "employer_id" | "agent_id" | "teacher_id";
    recordId: number;
    incoming: Record<string, string>;
  },
): Promise<void> {
  const username = (options.incoming.username ?? "").trim().toLowerCase();
  const password = (options.incoming.password ?? "").trim();
  const displayName = (options.incoming.name ?? "").trim() || username;
  if (!username || !password) return;
  const existing = await db.query(`SELECT 1 FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1`, [username]);
  if ((existing.rowCount ?? 0) > 0) throw new Error("Username is already taken.");
  const role = await db.query<{ id: number }>(`SELECT id FROM roles WHERE name = $1 LIMIT 1`, [options.roleName]);
  const roleId = role.rows[0]?.id ?? null;
  const hash = await hashPassword(password);
  try {
    const inserted = await db.query<{ id: number }>(
      `INSERT INTO users (role_id, name, email, password, ${quoteIdent(options.linkColumn)}, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, 'A', NOW(), NOW()) RETURNING id`,
      [roleId, displayName, username, hash, options.recordId],
    );
    const userId = Number(inserted.rows[0]?.id);
    if (roleId && userId) {
      await db.query(`INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [userId, roleId]);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("unique") || message.includes("users_email")) throw new Error("Username is already taken.");
    throw error;
  }
}

async function linkCandidateLogin(candidateId: number, incoming: Record<string, string>, agentId: number | null, subAgentId: number | null): Promise<void> {
  const email = (incoming.email ?? "").trim().toLowerCase();
  const name = (incoming.name ?? "").trim();
  const password = (incoming.password ?? "").trim();
  if (!email || !name || !password) return;
  const role = await pool.query(`SELECT id FROM roles WHERE name = 'Candidate' LIMIT 1`);
  const roleId = (role.rows[0] as { id: number } | undefined)?.id ?? null;
  const hash = await hashPassword(password);
  try {
    const inserted = await pool.query(
      `INSERT INTO users (role_id, name, email, password, candidate_id, agent_id, sub_agent_id, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'A', NOW(), NOW()) RETURNING id`,
      [roleId, name, email, hash, candidateId, agentId, subAgentId],
    );
    const userId = Number(inserted.rows[0]?.id);
    if (roleId && userId) await pool.query(`INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [userId, roleId]);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("unique") || message.includes("users_email")) throw new Error("This email is already registered.");
    throw error;
  }
}

type StoredAssignment = { column: string; value: unknown; relationship: boolean };

function blankAssignment(value: unknown): boolean {
  return value == null || value === "";
}

/**
 * One BREAD column can arrive as a raw field and again as a belongsTo relationship.
 * Both use the column name as the form key, so a normal submit has one posted value.
 * The relationship value replaces a raw value. A raw value does not replace a relationship value.
 * An empty duplicate does not clear a value already taken from the other row.
 * The first row is stored even when empty, so an optional field can still be cleared.
 */
export function mergeColumnAssignment(assignments: StoredAssignment[], column: string, value: unknown, relationship: boolean): void {
  const existing = assignments.find((item) => item.column === column);
  if (!existing) {
    assignments.push({ column, value, relationship });
    return;
  }
  if (blankAssignment(value)) return;
  if (blankAssignment(existing.value) || relationship || !existing.relationship) {
    existing.value = value;
    existing.relationship = existing.relationship || relationship;
  }
}

export async function saveBreadRecord(user: AccessUser, slug: string, id: number | null, incoming: Record<string, string>, ip: string | null): Promise<number> {
  if (isSettingsSlug(slug)) {
    if (id == null) throw new Error("You cannot add a setting.");
    const { saveSettingValue } = await import("@/server/settings");
    return saveSettingValue(user, id, incoming.value ?? "");
  }
  const type = await typeOf(slug);
  if (!type) throw new Error("Unknown module.");
  assertLegacySnapshotPreserved(type.table);
  const mode = id == null ? "add" : "edit";
  const panelAddingCandidate = false;
  const creatingCandidate = id == null && type.table === "candidates";
  const editingCandidate = mode === "edit" && type.table === "candidates";
  const creatingEmployee = id == null && type.table === "employees";
  const editingEmployee = mode === "edit" && type.table === "employees";
  const creatingEmployer = id == null && type.table === "employers";
  const editingEmployer = mode === "edit" && type.table === "employers";
  const creatingAgent = id == null && type.table === "agents";
  const editingAgent = mode === "edit" && type.table === "agents";
  const creatingTeacher = id == null && type.table === "teachers";
  const editingTeacher = mode === "edit" && type.table === "teachers";
  if (!canMutateTable(user, type.table, mode === "add" ? "add" : "edit")) throw new Error("You cannot save this record.");
  const username = (incoming.username ?? "").trim();
  const password = (incoming.password ?? "").trim();
  const passwordConfirmation = (incoming.password_confirmation ?? "").trim();
  if (panelAddingCandidate && (password || passwordConfirmation) && password !== passwordConfirmation) {
    throw new Error("Re-Password does not match.");
  }
  const hasPasswordInput = Boolean(password || passwordConfirmation);
  const creatingAccount = (creatingEmployee || creatingEmployer || creatingAgent || creatingTeacher) && Boolean(username && hasPasswordInput);
  if ((creatingEmployee || creatingEmployer || creatingAgent || creatingTeacher) && hasPasswordInput) {
    if (!username) throw new Error("Username is required to create a login account.");
    if (!password) throw new Error("Password is required to create a login account.");
    if (password !== passwordConfirmation) throw new Error("Re-Password does not match.");
  }
  const form = await loadBreadForm(slug, mode, id, user);
  if (!form) throw new Error(mode === "edit" ? "You cannot edit this record." : "This module has no form.");
  const types = await columnTypes(type.table);
  const columns = new Set(types.keys());
  const assignments: StoredAssignment[] = [];
  for (const field of form.fields) {
    if (panelAddingCandidate && !AGENT_CANDIDATE_ADD.has(field.name)) continue;
    if (editingCandidate && isCredentialField(field)) continue;
    if (!columns.has(field.name)) continue;
    if ((creatingCandidate || editingCandidate || creatingEmployee || editingEmployee || creatingEmployer || editingEmployer || creatingAgent || editingAgent || creatingTeacher || editingTeacher) && field.name === "code") continue;
    const raw = incoming[field.name] ?? "";
    if (field.input === "password" || field.input === "file") {
      if (!raw) {
        if (field.input === "file" && incoming[`__clear_${field.name}`] === "1") {
          mergeColumnAssignment(assignments, field.name, "[]", false);
          continue;
        }
        if (field.required && id == null && field.input === "password") throw new Error(`${field.label} is required.`);
        continue;
      }
      mergeColumnAssignment(assignments, field.name, field.input === "password" ? await hashPassword(raw) : raw, false);
      continue;
    }
    const required = panelAddingCandidate
      ? AGENT_REQUIRED.has(field.name)
      : creatingAgent && (field.name === "name" || field.name === "email")
        ? true
        : field.required;
    if (required && !raw.trim() && field.input !== "checkbox") throw new Error(`${field.label} is required.`);
    if (type.table === "sub_agent_payment_requests" && field.name === "amount") {
      const amountError = subAgentPaymentAmountError(raw);
      if (amountError) throw new Error(amountError);
    }
    const rawValue =
      field.name === "passport_no"
        ? raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "")
        : field.name === "balance" && !raw.trim()
          ? "0"
          : type.table === "payments" && id == null && field.name === "invoice_no" && !raw.trim()
            ? newInvoiceNo()
            : raw;
    const coerced =
      type.table === "exams" && field.name === "class_group_id"
        ? formatExamGroupIds(rawValue)
        : coerce(field.input === "checkbox" ? rawValue || "0" : rawValue, types.get(field.name) ?? "text", field.input);
    mergeColumnAssignment(assignments, field.name, coerced, field.input === "select");
  }
  const scope = recordScope(user);
  if (scope.kind === "agent" && columns.has("agent_id")) {
    const found = assignments.find((item) => item.column === "agent_id");
    if (found) found.value = scope.agentId;
    else assignments.push({ column: "agent_id", value: scope.agentId, relationship: true });
  }
  if (scope.kind === "agencier" && type.table === "candidates") {
    if (columns.has("agencier_id")) {
      const foundAgencier = assignments.find((item) => item.column === "agencier_id");
      if (foundAgencier) foundAgencier.value = scope.agencierId;
      else assignments.push({ column: "agencier_id", value: scope.agencierId, relationship: true });
    }
    if (columns.has("agent_id")) {
      const poolSqlDirect: SqlClient = {
        query: async (sql, values) => {
          const result = await pool.query(sql, values);
          return { rows: result.rows, rowCount: result.rowCount };
        },
      };
      const resolvedAgentId = await resolveOrCreateAgencyAgentId(poolSqlDirect, user);
      if (resolvedAgentId != null) {
        const foundAgent = assignments.find((item) => item.column === "agent_id");
        if (foundAgent) foundAgent.value = resolvedAgentId;
        else assignments.push({ column: "agent_id", value: resolvedAgentId, relationship: true });
      }
    }
  }
  if (scope.kind === "subAgent" && columns.has("sub_agent_id")) {
    const existing = assignments.find((item) => item.column === "sub_agent_id");
    if (existing) existing.value = scope.subAgentId;
    else assignments.push({ column: "sub_agent_id", value: scope.subAgentId, relationship: true });
    if (columns.has("agent_id")) {
      const parent = await pool.query(`SELECT agent_id FROM sub_agents WHERE id = $1`, [scope.subAgentId]);
      const parentAgentId = Number((parent.rows[0] as { agent_id?: number } | undefined)?.agent_id) || null;
      if (parentAgentId != null) {
        const agentField = assignments.find((item) => item.column === "agent_id");
        if (agentField) agentField.value = parentAgentId;
        else assignments.push({ column: "agent_id", value: parentAgentId, relationship: true });
      }
    }
  }
  if (id == null && type.table === "companiers" && columns.has("created_by_user_id")) {
    mergeColumnAssignment(assignments, "created_by_user_id", user.id, false);
  }
  if (type.table === "candidates" && columns.has("applied_position_id")) {
    const posIdAssignment = assignments.find((item) => item.column === "applied_position_id");
    const rawPosId = posIdAssignment?.value;
    const numericPosId =
      typeof rawPosId === "number" && Number.isInteger(rawPosId) && rawPosId > 0
        ? rawPosId
        : typeof rawPosId === "string" && /^[1-9]\d*$/.test(rawPosId.trim())
          ? Number(rawPosId.trim())
          : null;
    if (posIdAssignment) posIdAssignment.value = numericPosId;
    if (columns.has("applied_position")) {
      if (numericPosId != null) {
        const posRow = await pool.query<{ title: string | null }>(
          `SELECT title FROM positions WHERE id = $1 LIMIT 1`,
          [numericPosId],
        );
        const title = (posRow.rows[0]?.title ?? "").trim() || null;
        mergeColumnAssignment(assignments, "applied_position", title, false);
      } else if (posIdAssignment) {
        mergeColumnAssignment(assignments, "applied_position", null, false);
      }
    }
    if (columns.has("applied_position_source") && numericPosId != null) {
      const srcAssignment = assignments.find((item) => item.column === "applied_position_source");
      if (!srcAssignment || !srcAssignment.value) {
        mergeColumnAssignment(assignments, "applied_position_source", "desired", false);
      }
    }
  }
  if (id == null && type.table === "sub_agent_payment_requests" && columns.has("status") && !assignments.some((item) => item.column === "status")) {
    assignments.push({ column: "status", value: SUB_AGENT_PAYMENT_STATUS_DEFAULT, relationship: false });
  }
  if (isImmigrationRecipeSlug(type.slug) && columns.has("document_type_id")) {
    const existingDocType = assignments.find((item) => item.column === "document_type_id");
    if (!existingDocType || !existingDocType.value) {
      const docTypeRes = await pool.query<{ id: number }>(
        `SELECT id
         FROM document_types
         WHERE LOWER(btrim(COALESCE(name, ''))) IN ('immigration receipt', 'immigration recipe')
         ORDER BY id ASC
         LIMIT 1`,
      );
      let docTypeId = docTypeRes.rows[0]?.id;
      if (!docTypeId) {
        const createdDocType = await pool.query<{ id: number }>(
          `INSERT INTO document_types (name, status, created_at, updated_at)
           VALUES ('IMMIGRATION RECIPE', 'A', NOW(), NOW())
           RETURNING id`,
        );
        docTypeId = createdDocType.rows[0]?.id;
      }
      if (docTypeId) {
        if (existingDocType) existingDocType.value = docTypeId;
        else assignments.push({ column: "document_type_id", value: docTypeId, relationship: false });
      }
    }
  }
  const now = new Date();
  if (columns.has("updated_at") && !assignments.some((item) => item.column === "updated_at")) {
    assignments.push({ column: "updated_at", value: now, relationship: false });
  }
  if (id == null && columns.has("created_at") && !assignments.some((item) => item.column === "created_at")) {
    assignments.push({ column: "created_at", value: now, relationship: false });
  }
  for (const column of ["invoice_id", "ticket_invoice_id", "candidate_id", "exam_id", "agent_id", "companier_id"]) {
    if (!columns.has(column) || assignments.some((item) => item.column === column)) continue;
    const raw = (incoming[column] ?? "").trim();
    if (!/^\d+$/.test(raw)) continue;
    assignments.push({ column, value: Number(raw), relationship: false });
  }
  if (type.table === "companiers" && columns.has("contact_type")) {
    const ownerAssignment = assignments.find((item) => item.column === "owner_name");
    const entityType = normalizeCompanyEntityType(
      ownerAssignment?.value != null ? String(ownerAssignment.value) : incoming.owner_name,
    );
    const contactAssignment = assignments.find((item) => item.column === "contact_type");
    const contactCheck = validateCompanyContactType(
      entityType,
      contactAssignment?.value != null ? String(contactAssignment.value) : incoming.contact_type,
    );
    if (!contactCheck.ok) throw new Error(contactCheck.error);
    if (contactAssignment) contactAssignment.value = contactCheck.contactType;
    else assignments.push({ column: "contact_type", value: contactCheck.contactType, relationship: false });
  }
  if (type.table === "companiers" && columns.has("email")) {
    const emailAssignment = assignments.find((item) => item.column === "email");
    const rawEmail = emailAssignment?.value != null ? String(emailAssignment.value) : incoming.email ?? "";
    const normalizedEmail = normalizeCompanyEmail(rawEmail);
    if (emailAssignment) {
      emailAssignment.value = normalizedEmail || null;
    }
    if (normalizedEmail) {
      const deletedClause = columns.has("deleted_at") ? " AND deleted_at IS NULL" : "";
      const dupRes = await pool.query<{ id: number }>(
        `SELECT id
         FROM companiers
         WHERE LOWER(TRIM(COALESCE(email, ''))) = $1${deletedClause}
           AND ($2::int IS NULL OR id <> $2::int)
         LIMIT 1`,
        [normalizedEmail, id],
      );
      if (dupRes.rows.length > 0) {
        throw new Error(DUPLICATE_COMPANY_EMAIL_MESSAGE);
      }
    }
  }
  if (type.table === "payments") {
    const currencyAssignment = assignments.find((item) => item.column === "currency_id");
    const rateAssignment = assignments.find((item) => item.column === "exchange_rate");
    const rateCheck = validateCurrencyExchangeRate({
      currencyId: currencyAssignment?.value != null ? String(currencyAssignment.value) : null,
      exchangeRate: rateAssignment?.value != null ? String(rateAssignment.value) : incoming.exchange_rate ?? null,
    });
    if (!rateCheck.ok) throw new Error(rateCheck.error);
    if (columns.has("exchange_rate")) {
      if (rateAssignment) rateAssignment.value = rateCheck.exchangeRate;
      else assignments.push({ column: "exchange_rate", value: rateCheck.exchangeRate, relationship: false });
    }
  }
  const hasCandidateCompanyStatusInput =
    type.table === "candidates" &&
    (assignments.some((item) => item.column === "company_status" || item.column === "replaced_by_candidate_id") ||
      "company_status" in incoming ||
      "replaced_by_candidate_id" in incoming);
  if (hasCandidateCompanyStatusInput) {
    const statusAssignment = assignments.find((item) => item.column === "company_status");
    const replacedAssignment = assignments.find((item) => item.column === "replaced_by_candidate_id");
    const check = validateCandidateCompanyReplacement({
      candidateId: id,
      companyStatus: statusAssignment?.value != null ? String(statusAssignment.value) : incoming.company_status ?? null,
      replacedByCandidateId:
        replacedAssignment?.value != null ? String(replacedAssignment.value) : incoming.replaced_by_candidate_id ?? null,
    });
    if (!check.ok) throw new Error(check.error);
    if (columns.has("company_status")) {
      if (statusAssignment) statusAssignment.value = check.companyStatus;
      else assignments.push({ column: "company_status", value: check.companyStatus, relationship: false });
    }
    if (columns.has("replaced_by_candidate_id")) {
      if (replacedAssignment) replacedAssignment.value = check.replacedByCandidateId;
      else assignments.push({ column: "replaced_by_candidate_id", value: check.replacedByCandidateId, relationship: false });
    }
  }
  const trackCandidateGroupChange =
    type.table === "candidates" && id != null && assignments.some((item) => item.column === "class_group_id");
  const trackCandidateReplacement =
    type.table === "candidates" &&
    assignments.some((item) => item.column === "company_status" || item.column === "replaced_by_candidate_id");
  let previousCandidateState: {
    class_group_id: number | null;
    company_status: string | null;
    replaced_by_candidate_id: number | null;
    companier_id: number | null;
    position_id: number | null;
  } | null = null;
  if (type.table === "candidates" && id != null && (trackCandidateGroupChange || trackCandidateReplacement)) {
    try {
      const prevRes = await pool.query<{
        class_group_id: number | null;
        company_status: string | null;
        replaced_by_candidate_id: number | null;
        companier_id: number | null;
        position_id: number | null;
      }>(
        `SELECT class_group_id, company_status, replaced_by_candidate_id, companier_id, position_id
         FROM candidates
         WHERE id = $1
         LIMIT 1`,
        [id],
      );
      previousCandidateState = prevRes.rows[0] ?? null;
    } catch {
      previousCandidateState = null;
    }
  }
  const fileHashes = new Map<string, string>();
  for (const field of form.fields) {
    if (field.input !== "file") continue;
    const hash = (incoming[`__sha256_${field.name}`] ?? "").trim();
    if (hash) fileHashes.set(field.name, hash);
  }
  let paymentKey: string | null = null;
  if (type.table === "payments" && id == null && columns.has("idempotency_key")) {
    paymentKey = acceptedIdempotencyKey(incoming.idempotency_key) ?? newIdempotencyKey();
    const existingKey = assignments.find((item) => item.column === "idempotency_key");
    if (existingKey) existingKey.value = paymentKey;
    else assignments.push({ column: "idempotency_key", value: paymentKey, relationship: false });
  }
  const paymentFingerprint = paymentKey ? fingerprintAssigned(assignments, fileHashes) : "";
  const paymentColumns = assignments.map((item) => item.column);
  const paymentFiles = new Set(fileHashes.keys());
  const allocateCandidateCode = creatingCandidate && columns.has("code");
  const allocateEmployeeCodeOnCreate = creatingEmployee && columns.has("code");
  const allocateEmployerCodeOnCreate = creatingEmployer && columns.has("code");
  const allocateAgentCodeOnCreate = creatingAgent && columns.has("code");
  const allocateTeacherCodeOnCreate = creatingTeacher && columns.has("code");
  const candidateAgentId = allocateCandidateCode ? assignedId(assignments, "agent_id") : null;
  if (allocateCandidateCode && candidateAgentId == null) throw new Error(CANDIDATE_CODE_AGENT_MESSAGE);
  if (assignments.length === 0) throw new Error("Nothing to save.");
  const candidateLink = assignments.find((item) => item.column === "candidate_id");
  if (candidateLink && candidateLink.value != null && candidateLink.value !== "") {
    const candidateId = typeof candidateLink.value === "number" ? candidateLink.value : Number(candidateLink.value);
    if (!Number.isInteger(candidateId)) throw new Error("You cannot use this candidate.");
    await assertCandidateVisible(user, candidateId);
  }
  const params = assignments.map((item) => item.value);
  const poolSql: SqlClient = {
    query: async (sql, values) => {
      const result = await pool.query(sql, values);
      return { rows: result.rows, rowCount: result.rowCount };
    },
  };
  const persist = async (db: SqlClient): Promise<number> => {
    if (id == null) {
      const inserted = await db.query<{ id: number }>(
        `INSERT INTO ${quoteIdent(type.table)} (${assignments.map((item) => quoteIdent(item.column)).join(", ")})
         VALUES (${assignments.map((_, index) => `$${index + 1}`).join(", ")}) RETURNING id`,
        params,
      );
      return Number(inserted.rows[0]?.id);
    }
    const resource = scopeFor(type.table, columns);
    const visibilityParams: unknown[] = [];
    const visibility = visibilitySql(resource, user, visibilityParams);
    params.push(id, ...visibilityParams);
    const idIndex = assignments.length + 1;
    const updated = await db.query(
      `UPDATE ${quoteIdent(type.table)} SET ${assignments.map((item, index) => `${quoteIdent(item.column)} = $${index + 1}`).join(", ")}
       WHERE id = $${idIndex} AND id IN (SELECT id FROM ${quoteIdent(type.table)} WHERE ${shiftPlaceholders(visibility, idIndex)})`,
      params,
    );
    if ((updated.rowCount ?? 0) === 0) throw new Error("You cannot edit this record.");
    return id;
  };
  let recordCommitted = false;
  const passportField = type.table === "candidates" ? assignedPassportField(assignments) : null;
  const syncLicensePositions = type.table === "licenses" && incoming.license_positions_present === "1";
  const parsedLicensePositions = syncLicensePositions
    ? parseLicensePositionsPayload(incoming.license_positions_json)
    : [];
  const candidateCompanierId = type.table === "candidates" ? assignedId(assignments, "companier_id") : null;
  const candidatePositionId = type.table === "candidates" ? assignedId(assignments, "position_id") : null;
  const candidateStatusValue = type.table === "candidates" ? assignedText(assignments, "status") : null;
  const candidateCompanyStatusValue = type.table === "candidates" ? assignedText(assignments, "company_status") : null;
  const candidateReplacedById = type.table === "candidates" ? assignedId(assignments, "replaced_by_candidate_id") : null;
  const isCandidateReplacement =
    type.table === "candidates" &&
    normalizeCompanyStatus(candidateCompanyStatusValue) === "Replace" &&
    candidateReplacedById != null;
  const candidateNeedsQuotaCheck =
    type.table === "candidates" &&
    (candidateCompanierId != null || candidatePositionId != null);
  const candidateNeedsTx =
    type.table === "candidates" &&
    (allocateCandidateCode ||
      Boolean(passportField && (id != null || passportField.passport)) ||
      candidateNeedsQuotaCheck ||
      isCandidateReplacement);
  try {
    const saved =
      type.table === "payments"
        ? await withPgTransaction(async (db) => {
          if (paymentKey) {
            const replayId = await heldPaymentId(db, user.id, paymentKey, paymentFingerprint, paymentColumns, paymentFiles);
            if (replayId != null) throw new IdempotentReplay(replayId);
          }
          const before = id == null ? null : await readPaymentFacts(db, id, true);
          const savedId = await persist(db);
          await syncPaymentChange(db, before, savedId);
          return savedId;
        })
        : candidateNeedsTx
          ? await withPgTransaction(async (db) => {
            if (candidateNeedsQuotaCheck) {
              const replacedById = assignedId(assignments, "replaced_by_candidate_id");
              await assertCandidatePositionQuota(db, {
                companierId: candidateCompanierId,
                positionId: candidatePositionId,
                candidateId: id,
                replacedByCandidateId: replacedById,
                status: candidateStatusValue,
              });
            }
            if (passportField && (id != null || passportField.passport)) await retainPassportHistory(db, passportField.passport, id);
            if (allocateCandidateCode && candidateAgentId != null) await lockedAgentPrefix(db, candidateAgentId);
            const savedId = await persist(db);
            if (allocateCandidateCode && candidateAgentId != null) await assignLegacyCandidateCode(db, savedId, candidateAgentId);
            if (isCandidateReplacement && candidateReplacedById != null && candidateReplacedById !== savedId) {
              await db.query(
                `UPDATE candidates
                 SET companier_id = NULL,
                     position_id = NULL,
                     company_status = 'Replaced'
                 WHERE id = $1 AND deleted_at IS NULL`,
                [candidateReplacedById],
              );
              await db.query(
                `UPDATE candidates
                 SET company_status = 'Active'
                 WHERE id = $1 AND deleted_at IS NULL`,
                [savedId],
              );
            }
            return savedId;
          })
          : allocateEmployeeCodeOnCreate
            ? await withPgTransaction(async (db) => {
              const code = await allocateEmployeeCode(db);
              assignments.push({ column: "code", value: code, relationship: false });
              params.push(code);
              const employeeId = await persist(db);
              if (creatingAccount) {
                await createRecordUserLogin(db, { roleName: "Employee", linkColumn: "employee_id", recordId: employeeId, incoming });
              }
              return employeeId;
            })
            : allocateEmployerCodeOnCreate
              ? await withPgTransaction(async (db) => {
                const code = await allocateEmployerCode(db);
                assignments.push({ column: "code", value: code, relationship: false });
                params.push(code);
                const employerId = await persist(db);
                if (creatingAccount) {
                  await createRecordUserLogin(db, { roleName: "Employer", linkColumn: "employer_id", recordId: employerId, incoming });
                }
                return employerId;
              })
              : allocateAgentCodeOnCreate
                ? await withPgTransaction(async (db) => {
                  const code = await allocateAgentCode(db);
                  assignments.push({ column: "code", value: code, relationship: false });
                  params.push(code);
                  const agentId = await persist(db);
                  if (creatingAccount) {
                    await createRecordUserLogin(db, { roleName: "Agent", linkColumn: "agent_id", recordId: agentId, incoming });
                  }
                  return agentId;
                })
                : allocateTeacherCodeOnCreate
                  ? await withPgTransaction(async (db) => {
                    const code = await allocateTeacherCode(db);
                    assignments.push({ column: "code", value: code, relationship: false });
                    params.push(code);
                    const teacherId = await persist(db);
                    if (creatingAccount) {
                      await createRecordUserLogin(db, { roleName: "Teacher", linkColumn: "teacher_id", recordId: teacherId, incoming });
                    }
                    return teacherId;
                  })
                  : type.table === "announcements"
                    ? await withPgTransaction(async (db) => {
                      const announcementId = await persist(db);
                      const groupIds = parsePositiveIntList(incoming.class_group_ids);
                      await syncAnnouncementClassGroups(db, announcementId, groupIds, id != null);
                      if (id == null) {
                        const status = String(assignedText(assignments, "status") ?? "").trim().toUpperCase();
                        if (status === "A") {
                          await notifyAnnouncementCandidates(db, {
                            topic: assignedText(assignments, "topic"),
                            message: assignedText(assignments, "message"),
                            groupIds,
                          });
                        }
                      }
                      return announcementId;
                    })
                    : syncLicensePositions
                      ? await withPgTransaction(async (db) => {
                        const licenseId = await persist(db);
                        await replaceLicensePositions(db, licenseId, parsedLicensePositions);
                        return licenseId;
                      })
                      : await persist(poolSql);
    recordCommitted = true;
    if (id == null && panelAddingCandidate && password) await linkCandidateLogin(saved, incoming, user.agentId, user.subAgentId);
    await writeAudit({
      userId: user.id,
      action: id == null ? "create" : "update",
      entityType: type.table,
      entityId: String(saved),
      ip,
    });
    if (type.table === "candidates") {
      if (trackCandidateGroupChange && previousCandidateState) {
        const afterGroupId = normalizeOptionalId(assignments.find((item) => item.column === "class_group_id")?.value);
        if (detectClassGroupChange(previousCandidateState.class_group_id, afterGroupId)) {
          await recordCandidateClassGroupChange({
            candidateId: saved,
            fromClassGroupId: normalizeOptionalId(previousCandidateState.class_group_id),
            toClassGroupId: afterGroupId,
            actorId: user.id,
            actorName: user.name || "User",
            ip,
          });
        }
      }
      if (trackCandidateReplacement) {
        const afterCompanyStatus = assignedText(assignments, "company_status");
        const afterReplacedById = normalizeOptionalId(
          assignments.find((item) => item.column === "replaced_by_candidate_id")?.value,
        );
        const prevSnapshot = previousCandidateState
          ? {
            companyStatus: previousCandidateState.company_status,
            replacedByCandidateId: previousCandidateState.replaced_by_candidate_id,
          }
          : null;
        if (
          afterReplacedById != null &&
          detectReplacementEvent(prevSnapshot, {
            companyStatus: afterCompanyStatus,
            replacedByCandidateId: afterReplacedById,
          })
        ) {
          const companierId =
            assignedId(assignments, "companier_id") ?? normalizeOptionalId(previousCandidateState?.companier_id);
          const positionId =
            assignedId(assignments, "position_id") ?? normalizeOptionalId(previousCandidateState?.position_id);
          await recordCandidateReplacement({
            replacedCandidateId: afterReplacedById,
            replacementCandidateId: saved,
            previousCompanyStatus: previousCandidateState?.company_status ?? null,
            previousReplacementCandidateId: normalizeOptionalId(previousCandidateState?.replaced_by_candidate_id),
            companierId,
            positionId,
            actorId: user.id,
            actorName: user.name || "User",
            ip,
          });
        }
      }
    }
    return saved;
  } catch (error) {
    if (error instanceof IdempotentReplay) throw error;
    if (paymentKey && isUniqueViolation(error)) {
      const replayId = await heldPaymentId(poolSql, user.id, paymentKey, paymentFingerprint, paymentColumns, paymentFiles);
      if (replayId != null) throw new IdempotentReplay(replayId);
      throw error;
    }
    if (recordCommitted) markRecordCommitted(error);
    throw error;
  }
}

function assignedId(assignments: StoredAssignment[], column: string): number | null {
  const found = assignments.find((item) => item.column === column);
  if (!found || found.value == null || found.value === "") return null;
  const parsed = typeof found.value === "number" ? found.value : Number(found.value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) return null;
  return parsed;
}

function ownerNumber(value: unknown): number | null {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : null;
}

async function heldPaymentId(
  db: SqlClient,
  userId: number,
  key: string,
  fingerprint: string,
  columns: string[],
  fileColumns: ReadonlySet<string>,
): Promise<number | null> {
  const held = await db.query<{ id: number; created_by: unknown; user_id: unknown }>(
    `SELECT id, created_by, user_id FROM payments WHERE idempotency_key = $1 FOR UPDATE`,
    [key],
  );
  const row = held.rows[0];
  if (!row) return null;
  if (!submissionOwnedBy({ createdBy: ownerNumber(row.created_by), userId: ownerNumber(row.user_id) }, userId)) {
    throw new IdempotencyConflictError();
  }
  const stored = await readStoredFingerprint(db, Number(row.id), columns, fileColumns);
  if (decideSubmission({ fingerprint: stored }, fingerprint) === "conflict") throw new IdempotencyConflictError();
  return Number(row.id);
}

const SLUG = /^[a-z0-9_-]{1,80}$/;

export function readBreadFormTarget(formData: FormData): { slug: string; id: number | null; stamp: boolean; returnTo: string | null } {
  const slug = String(formData.get("slug") ?? "");
  const rawId = String(formData.get("id") ?? "");
  const id = rawId && /^\d+$/.test(rawId) ? Number(rawId) : null;
  const rawReturnTo = formData.get("return_to");
  const returnTo = typeof rawReturnTo === "string" && rawReturnTo.trim() ? rawReturnTo.trim() : null;
  return { slug, id, stamp: String(formData.get("stamp") ?? "") === "Y", returnTo };
}

/** A submitted owner id is only a lookup key. Empty means a new record. Anything else is refused. */
export function parseUploadRecordId(value: unknown): number | null {
  if (value == null || value === "") return null;
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value) || value <= 0) throw new UploadDeniedError("You cannot edit this record.");
    return value;
  }
  if (typeof value !== "string") throw new UploadDeniedError("You cannot edit this record.");
  const raw = value.trim();
  if (!raw) return null;
  if (!/^[1-9]\d*$/.test(raw)) throw new UploadDeniedError("You cannot edit this record.");
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) throw new UploadDeniedError("You cannot edit this record.");
  return parsed;
}

async function assertRecordInScope(user: AccessUser, table: string, id: number): Promise<void> {
  const columns = await columnSet(table);
  const resource = scopeFor(table, columns);
  const params: unknown[] = [id];
  const visibility = visibilitySql(resource, user, params);
  const found = await pool.query(
    `SELECT 1 FROM ${quoteIdent(table)} WHERE id = $1 AND id IN (SELECT id FROM ${quoteIdent(table)} WHERE ${visibility}) LIMIT 1`,
    params,
  );
  if ((found.rowCount ?? 0) === 0) throw new UploadDeniedError("You cannot edit this record.");
}

/**
 * Module permission and record scope for a save.
 * Call this before storeUpload. The record id is checked against the caller's scope.
 */
export async function assertCanSaveUpload(user: AccessUser, slug: string, id: number | null): Promise<{ slug: string; table: string }> {
  if (user.status && user.status !== "A") throw new UploadDeniedError("You cannot save this record.");
  const key = slug.trim();
  if (!SLUG.test(key)) throw new UploadDeniedError("Unknown module.");
  if (id != null && (!Number.isSafeInteger(id) || id <= 0)) throw new UploadDeniedError("You cannot edit this record.");
  const type = await typeOf(key);
  if (!type) throw new UploadDeniedError("Unknown module.");
  if (isLegacySnapshotTable(type.table)) {
    throw new UploadDeniedError("Historical agency and company snapshots cannot be changed or removed.");
  }
  const adding = id == null;
  if (!canMutateTable(user, type.table, adding ? "add" : "edit")) {
    throw new UploadDeniedError("You cannot save this record.");
  }
  if (id != null) await assertRecordInScope(user, type.table, id);
  return { slug: type.slug, table: type.table };
}

/** Authorize, store files, then save. A save that does not commit removes the new files. */
function assignedText(assignments: StoredAssignment[], column: string): string {
  const found = assignments.find((item) => item.column === column);
  return found?.value == null ? "" : String(found.value).trim();
}

function parsePositiveIntList(raw: string | undefined): number[] {
  if (!raw) return [];
  const seen = new Set<number>();
  for (const part of raw.split(",")) {
    const trimmed = part.trim();
    if (!/^\d+$/.test(trimmed)) continue;
    const n = Number(trimmed);
    if (n > 0) seen.add(n);
  }
  return [...seen];
}

async function syncAnnouncementClassGroups(db: SqlClient, announcementId: number, groupIds: number[], isUpdate: boolean): Promise<void> {
  if (isUpdate) {
    await db.query(`DELETE FROM announcement_class_groups WHERE announcement_id = $1`, [announcementId]);
  }
  if (groupIds.length === 0) return;
  await db.query(
    `INSERT INTO announcement_class_groups (announcement_id, class_group_id, created_at, updated_at)
     SELECT $1, unnest($2::int[]), NOW(), NOW()`,
    [announcementId, groupIds],
  );
}

async function notifyAnnouncementCandidates(
  db: SqlClient,
  options: { topic: string; message: string; groupIds: number[] },
): Promise<void> {
  const title = options.topic || "New Announcement";
  const body = options.message || title;
  if (options.groupIds.length > 0) {
    await db.query(
      `INSERT INTO notifications (user_id, title, message, redirect_url, is_seen, group_id, created_at, updated_at)
       SELECT DISTINCT ON (u.id) u.id, $1, $2, '/candidate/notices', 'N', c.class_group_id, NOW(), NOW()
       FROM candidates c
       JOIN users u ON u.candidate_id = c.id
       WHERE c.deleted_at IS NULL
         AND btrim(COALESCE(c.status, '')) = 'A'
         AND c.class_group_id = ANY($3::int[])
       ORDER BY u.id`,
      [title, body, options.groupIds],
    );
    return;
  }
  await db.query(
    `INSERT INTO notifications (user_id, title, message, redirect_url, is_seen, group_id, created_at, updated_at)
     SELECT DISTINCT ON (u.id) u.id, $1, $2, '/candidate/notices', 'N', c.class_group_id, NOW(), NOW()
     FROM candidates c
     JOIN users u ON u.candidate_id = c.id
     WHERE c.deleted_at IS NULL
       AND btrim(COALESCE(c.status, '')) = 'A'
     ORDER BY u.id`,
    [title, body],
  );
}

export async function submitBreadForm(user: AccessUser, formData: FormData, ip: string | null): Promise<number> {
  const { slug, id } = readBreadFormTarget(formData);
  const incoming: Record<string, string> = {};
  const files: Array<{ field: string; file: File }> = [];
  for (const [key, value] of formData.entries()) {
    if (key === "slug" || key === "id" || key === "return_to") continue;
    if (typeof value === "string") {
      if (key === "class_group_ids" || key === "class_group_id") {
        incoming[key] = incoming[key] ? `${incoming[key]},${value}` : value;
      } else {
        incoming[key] = value;
      }
    } else if (value instanceof File && value.size > 0) files.push({ field: key, file: value });
  }
  const storedIds: string[] = [];
  try {
    if (files.length > 0) {
      const target = await assertCanSaveUpload(user, slug, id);
      const ownerId = id == null ? undefined : String(id);
      for (const file of files) {
        const bytes = Buffer.from(await file.file.arrayBuffer());
        const stored = await storeUpload({
          bytes,
          originalName: file.file.name,
          declaredType: file.file.type,
          ownerTable: target.slug,
          ownerId,
          createdBy: user.id,
        });
        storedIds.push(stored.id);
        if (target.table === "payments") incoming[`__sha256_${file.field}`] = sha256Hex(bytes);
        incoming[file.field] = `/api/files/${stored.id}`;
      }
    }
    return await saveBreadRecord(user, slug, id, incoming, ip);
  } catch (error) {
    if (!recordWasCommitted(error)) await releaseStoredUploads(storedIds);
    if (error instanceof IdempotentReplay) return error.paymentId;
    throw error;
  }
}

export async function deleteBreadRecord(user: AccessUser, slug: string, id: number, ip: string | null): Promise<string> {
  if (isSettingsSlug(slug)) throw new Error("You cannot delete this setting.");
  const type = await typeOf(slug);
  if (!type) throw new Error("Unknown module.");
  assertLegacySnapshotPreserved(type.table);
  if (!canMutateTable(user, type.table, "delete")) throw new Error("You cannot delete this record.");
  const columns = await columnSet(type.table);
  const resource = scopeFor(type.table, columns);
  const params: unknown[] = [id];
  const visibility = visibilitySql(resource, user, params);
  const where = `id = $1 AND id IN (SELECT id FROM ${quoteIdent(type.table)} WHERE ${visibility})`;
  if (type.table === "payments") {
    await withPgTransaction(async (db) => {
      const before = await readPaymentFacts(db, id, true);
      const removed = await db.query<{ id: number }>(`DELETE FROM ${quoteIdent(type.table)} WHERE ${where} RETURNING id`, params);
      const count = removed.rows.length > 0 ? removed.rows.length : (removed.rowCount ?? 0);
      if (count === 0) throw new Error("You cannot delete this record.");
      await applyPaymentBalance(db, before, null);
    });
    await writeAudit({ userId: user.id, action: "delete", entityType: type.table, entityId: String(id), ip });
    return type.slug;
  }
  const result = columns.has("deleted_at")
    ? await pool.query(`UPDATE ${quoteIdent(type.table)} SET deleted_at = NOW() WHERE ${where} AND deleted_at IS NULL`, params)
    : await pool.query(`DELETE FROM ${quoteIdent(type.table)} WHERE ${where}`, params);
  if (result.rowCount === 0) throw new Error("You cannot delete this record.");
  await writeAudit({ userId: user.id, action: "delete", entityType: type.table, entityId: String(id), ip });
  return type.slug;
}
