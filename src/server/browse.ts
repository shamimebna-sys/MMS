import { hasGrant, type AccessUser } from "@/lib/auth/permissions";
import { isSettingsSlug } from "@/lib/settings";
import { arcDataType, arcFieldRows, isArcSlug } from "@/lib/arc-records";
import { isMoneyReceiptSlug, moneyReceiptDataType, moneyReceiptFieldRows } from "@/lib/money-receipts";
import { isSubAgentPaymentRequestSlug, subAgentPaymentRequestDataType, subAgentPaymentRequestFieldRows } from "@/lib/sub-agent-payment-requests";
import { classScheduleDataType, classScheduleFieldRows, isClassScheduleSlug } from "@/lib/class-schedules";
import { euroToBdtRateDataType, euroToBdtRateFieldRows, isEuroToBdtRateSlug } from "@/lib/euro-to-bdt-rates";
import { currencyDataType, currencyFieldRows, isCurrencySlug } from "@/lib/currencies";
import { isTicketInvoiceMoneyReceiptSlug, ticketInvoiceMoneyReceiptDataType, ticketInvoiceMoneyReceiptFieldRows } from "@/lib/ticket-invoice-money-receipts";
import { IMMIGRATION_RECIPE_SQL_FILTER, immigrationRecipeDataType, immigrationRecipeFieldRows, isImmigrationRecipeSlug } from "@/lib/immigration-recipes";
import { normalizeCompanyContactType } from "@/lib/company-contact-type";
import { pool } from "@/lib/db";
import { statusLabel } from "@/lib/utils";
import { assertCanRead, quoteIdent, resolveResource, visibilitySql, type ResourceDef, type ScopeMode } from "@/server/resources";

export const BREAD_PAGE_SIZE = 10;

export function breadPageSize(value: string | undefined): number {
  const size = Number(value);
  return size === 25 || size === 50 || size === 100 ? size : BREAD_PAGE_SIZE;
}

type RelDetails = {
  table?: string;
  type?: string;
  column?: string;
  key?: string;
  label?: string;
  pivot_table?: string;
};

type FieldRow = {
  field: string;
  type: string;
  display_name: string;
  details: string | null;
};

export type BreadColumn = { key: string; label: string };

export type BreadList = {
  title: string;
  slug: string;
  table: string;
  columns: BreadColumn[];
  rows: Array<{ id: number; cells: Record<string, string> }>;
  total: number;
  page: number;
  pageSize: number;
};

export type BreadRecord = {
  title: string;
  slug: string;
  table: string;
  id: number;
  fields: Array<{ label: string; value: string }>;
};

const IDENT = /^[a-z_][a-z0-9_]*$/;

function safe(identifier: string | undefined): string | null {
  if (!identifier || !IDENT.test(identifier)) return null;
  return identifier;
}

function singular(table: string): string {
  if (table.endsWith("ies")) return `${table.slice(0, -3)}y`;
  if (table.endsWith("s")) return table.slice(0, -1);
  return table;
}

function labelExpr(alias: string, label: string | undefined, columns: Set<string>): string {
  const quoted = (column: string) => `${alias}.${quoteIdent(column)}`;
  const pair = (code: string, name: string) =>
    `trim(both ' ' FROM concat_ws(' ', CASE WHEN ${quoted(code)} IS NULL OR btrim(${quoted(code)}::text) = '' THEN NULL ELSE '(' || ${quoted(code)}::text || ')' END, ${quoted(name)}::text))`;
  if ((label === "agent_details_info" || label === "teacher_info" || label === "candidate_details_info" || label === "group_info" || label === "sub_agent_details_info") && columns.has("code") && columns.has("name")) {
    return pair("code", "name");
  }
  if (label && columns.has(label)) return `${quoted(label)}::text`;
  for (const fallback of ["display_name", "name", "title", "full_name", "code"]) {
    if (columns.has(fallback)) return `${quoted(fallback)}::text`;
  }
  return `${alias}.id::text`;
}

async function columnMap(): Promise<Map<string, Set<string>>> {
  const result = await pool.query(
    `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'`,
  );
  const map = new Map<string, Set<string>>();
  for (const row of result.rows as Array<{ table_name: string; column_name: string }>) {
    const set = map.get(row.table_name) ?? new Set<string>();
    set.add(row.column_name);
    map.set(row.table_name, set);
  }
  return map;
}

function scopeResource(table: string, columns: Set<string>): ResourceDef {
  const existing = resolveResource(table) ?? resolveResource(table.replace(/_/g, "-"));
  if (existing) return { ...existing, table, columns: ["id"], search: [] };
  let scope: ScopeMode = { mode: "reference" };
  if (table === "sub_agents" && columns.has("agent_id")) {
    scope = { mode: "column", candidate: "id", agent: "agent_id", subAgent: "id", agencier: "agent_id", companier: "agent_id" };
  } else if (columns.has("candidate_id")) scope = { mode: "candidate-child", column: "candidate_id" };
  else if (table === "notifications" && columns.has("user_id")) scope = { mode: "own-user", column: "user_id" };
  return { slug: table, table, title: table, group: "", columns: ["id"], search: [], softDelete: columns.has("deleted_at"), scope };
}

type SelectPiece = { key: string; label: string; sql: string; search?: string };

function piecesFor(fields: FieldRow[], table: string, columns: Map<string, Set<string>>): { selects: SelectPiece[]; joins: string[] } {
  const own = columns.get(table) ?? new Set<string>();
  const selects: SelectPiece[] = [];
  const joins: string[] = [];
  let joinIndex = 0;
  for (const field of fields) {
    if (field.type === "hidden" || field.type === "password") continue;
    const key = `c${selects.length}`;
    if (field.type === "relationship") {
      let details: RelDetails = {};
      try {
        details = field.details ? (JSON.parse(field.details) as RelDetails) : {};
      } catch {
        details = {};
      }
      const related = safe(details.table);
      const relatedColumns = related ? columns.get(related) : undefined;
      if (!related || !relatedColumns) continue;
      const label = labelExpr(`j${joinIndex}`, details.label, relatedColumns);
      if (details.type === "belongsTo") {
        const column = safe(details.column);
        const keyColumn = safe(details.key) ?? "id";
        if (!column || !own.has(column) || !relatedColumns.has(keyColumn)) continue;
        const alias = `j${joinIndex}`;
        joins.push(`LEFT JOIN ${quoteIdent(related)} ${alias} ON ${alias}.${quoteIdent(keyColumn)}::text = t.${quoteIdent(column)}::text`);
        selects.push({ key, label: field.display_name, sql: `COALESCE(${label}, '')` });
        joinIndex += 1;
        continue;
      }
      if (details.type === "belongsToMany") {
        const pivot = safe(details.pivot_table);
        const pivotColumns = pivot ? columns.get(pivot) : undefined;
        const local = pivotColumns?.has(`${singular(table)}_id`) ? `${singular(table)}_id` : null;
        const foreign = pivotColumns?.has(`${singular(related)}_id`) ? `${singular(related)}_id` : safe(details.column);
        if (!pivot || !pivotColumns || !local || !foreign || !pivotColumns.has(foreign) || !relatedColumns.has("id")) continue;
        selects.push({
          key,
          label: field.display_name,
          sql: `COALESCE((SELECT string_agg(${labelExpr("r", details.label, relatedColumns)}, ', ') FROM ${quoteIdent(pivot)} p JOIN ${quoteIdent(related)} r ON r.id::text = p.${quoteIdent(foreign)}::text WHERE p.${quoteIdent(local)}::text = t.id::text), '')`,
        });
        continue;
      }
      continue;
    }
    const column = safe(field.field);
    if (!column || !own.has(column)) continue;
    const quoted = `t.${quoteIdent(column)}`;
    const sql =
      field.type === "date" || field.type === "timestamp"
        ? `COALESCE(to_char(${quoted}, 'YYYY-MM-DD'), '')`
        : `COALESCE(${quoted}::text, '')`;
    const searchable = ["text", "email", "number", "select_dropdown", "text_area", "mobile"].includes(field.type);
    selects.push({ key, label: field.display_name, sql, search: searchable ? quoted : undefined });
  }
  return { selects, joins };
}

type LoadedType = { id: number; slug: string; table: string; title: string; synthetic?: boolean };

async function loadType(slug: string): Promise<LoadedType | null> {
  const result = await pool.query(
    `SELECT id, slug, name, display_name_plural
     FROM data_types
     WHERE slug = $1 OR name = $1 OR slug = replace($1, '_', '-') OR name = replace($1, '-', '_')
     LIMIT 1`,
    [slug],
  );
  const row = result.rows[0] as { id: number; slug: string; name: string; display_name_plural: string } | undefined;
  if (row) return { id: row.id, slug: row.slug, table: row.name, title: row.display_name_plural };
  if (isArcSlug(slug)) return arcDataType("list");
  if (isMoneyReceiptSlug(slug)) return moneyReceiptDataType("list");
  if (isSubAgentPaymentRequestSlug(slug)) return subAgentPaymentRequestDataType("list");
  if (isClassScheduleSlug(slug)) return classScheduleDataType("list");
  if (isEuroToBdtRateSlug(slug)) return euroToBdtRateDataType("list");
  if (isCurrencySlug(slug)) return currencyDataType("list");
  if (isTicketInvoiceMoneyReceiptSlug(slug)) return ticketInvoiceMoneyReceiptDataType("list");
  if (isImmigrationRecipeSlug(slug)) return immigrationRecipeDataType("list");
  return null;
}

async function breadFields(type: LoadedType, flag: "browse" | "read"): Promise<FieldRow[]> {
  if (type.synthetic) {
    if (type.table === "invoice_money_receipts") return moneyReceiptFieldRows(flag);
    if (type.table === "sub_agent_payment_requests") return subAgentPaymentRequestFieldRows(flag);
    if (type.table === "class_schedules") return classScheduleFieldRows(flag);
    if (type.table === "euro_to_bdt_rates") return euroToBdtRateFieldRows(flag);
    if (type.table === "currencies") return currencyFieldRows(flag);
    if (type.table === "ticket_invoice_money_receipts") return ticketInvoiceMoneyReceiptFieldRows(flag);
    if (isImmigrationRecipeSlug(type.slug)) return immigrationRecipeFieldRows(flag);
    return arcFieldRows(flag);
  }
  const result = await pool.query(
    `SELECT field, type, display_name, details FROM data_rows WHERE data_type_id = $1 AND ${flag} = 1 ORDER BY "order", id`,
    [type.id],
  );
  const rows = result.rows as FieldRow[];
  if (type.table === "medicals" && flag === "browse") {
    return rows.filter((row) => row.field !== "country_id");
  }
  if (type.table === "licenses" && flag === "browse") {
    const order = new Map<string, number>([
      ["license_no", 0],
      ["status", 1],
      ["license_start_date", 2],
      ["license_expire_date", 3],
      ["license_belongsto_companier_relationship", 4],
      ["license_file_path", 5],
    ]);
    return rows
      .filter((row) => row.field !== "companier_id")
      .sort((a, b) => (order.get(a.field) ?? 999) - (order.get(b.field) ?? 999));
  }
  if (type.table === "manpower_trainings") {
    const order = new Map<string, number>([
      ["training_start_date", 0],
      ["training_end_date", 1],
      ["certificate_issue_date", 2],
      ["status", 3],
      ["certificate_file_path", 4],
      ["manpower_file_path", 5],
      ["finger_print_file_path", 6],
    ]);
    return rows
      .filter((row) => row.field !== "certificate_expire_date")
      .map((row) =>
        row.field === "traininig_end_date"
          ? { ...row, field: "training_end_date", display_name: "Training End Date" }
          : row,
      )
      .sort((a, b) => (order.get(a.field) ?? 999) - (order.get(b.field) ?? 999));
  }
  return rows;
}

function paymentStatusLabel(value: string): string {
  const code = value.trim().toUpperCase();
  if (code === "P") return "Pending";
  if (code === "A") return "Approved";
  if (code === "R") return "Rejected";
  return value.trim();
}

function invoiceStatusLabel(value: string): string {
  const code = value.trim().toUpperCase();
  if (code === "A" || code === "ACTIVE") return "Active";
  if (code === "I" || code === "INACTIVE" || code === "C" || code === "CANCEL" || code === "CANCELLED" || code === "CANCELED") {
    return "Cancel";
  }
  return statusLabel(value);
}

function formatCleanAmount(value: string): string {
  if (!/^-?\d+\.\d+$/.test(value)) return value;
  return value.replace(/\.?0+$/, "");
}

function formatCell(label: string, value: unknown, table?: string): string {
  const text = value == null ? "" : String(value).trim();
  if (label === "Status" || label.endsWith(" Status")) {
    if (table === "invoices") return invoiceStatusLabel(text);
    return table === "payments" || table === "ticket_invoices" ? paymentStatusLabel(text) : statusLabel(text);
  }
  if (table === "ticket_invoices" && label.toLowerCase() === "total") return formatCleanAmount(text);
  if (table === "invoices" && label.toLowerCase() === "amount") {
    if (!text) return "—";
    const num = Number(text);
    return Number.isFinite(num)
      ? num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      : text;
  }
  if (label.toLowerCase() === "balance") {
    if (!text || text === "—") return "0";
    const cleaned = formatCleanAmount(text);
    return cleaned === "-0" ? "0" : cleaned;
  }
  return text;
}

function latestSavedOrderSql(alias: string, own: Set<string>): string {
  if (own.has("updated_at") && own.has("created_at")) {
    return `COALESCE(${alias}.updated_at, ${alias}.created_at) DESC NULLS LAST, ${alias}.id DESC`;
  }
  if (own.has("updated_at")) return `${alias}.updated_at DESC NULLS LAST, ${alias}.id DESC`;
  if (own.has("created_at")) return `${alias}.created_at DESC NULLS LAST, ${alias}.id DESC`;
  return `${alias}.id DESC`;
}

export async function listBread(
  user: AccessUser,
  slug: string,
  query: string,
  page: number,
  candidateId: number | null,
  pageSize = BREAD_PAGE_SIZE,
  examId: number | null = null,
  agentId: number | null = null,
  companierId: number | null = null,
): Promise<BreadList | null> {
  const size = pageSize === 25 || pageSize === 50 || pageSize === 100 ? pageSize : BREAD_PAGE_SIZE;
  if (slug === "media") return listMedia(user, page, size);
  if (slug === "settings") return listSettings(user, query, page, size);
  const type = await loadType(slug);
  if (!type) return null;
  const columns = await columnMap();
  const own = columns.get(type.table);
  if (!own) return null;
  const resource = scopeResource(type.table, own);
  assertCanRead(user, resource);
  const built = piecesFor(await breadFields(type, "browse"), type.table, columns);
  if (built.selects.length === 0) return null;
  if (type.table === "invoices") {
    if (own.has("country_ids")) {
      const countryPiece = built.selects.find((s) => s.label.trim().toLowerCase() === "country");
      if (countryPiece) {
        countryPiece.sql = `COALESCE(
          NULLIF((
            SELECT string_agg(COALESCE(NULLIF(btrim(c2.name), ''), '#' || c2.id::text), ', ' ORDER BY ord.pos)
            FROM unnest(string_to_array(COALESCE(NULLIF(btrim(t.country_ids), ''), NULLIF(t.country_id::text, '')), ',')) WITH ORDINALITY AS ord(val, pos)
            JOIN countries c2 ON c2.id::text = btrim(ord.val)
            WHERE btrim(ord.val) <> ''
          ), ''),
          ''
        )`;
      }
    }
    if (!built.selects.some((s) => s.label.toLowerCase() === "amount")) {
      const amountPiece: SelectPiece = {
        key: `c${built.selects.length}`,
        label: "Amount",
        sql: `(SELECT CASE WHEN COUNT(*) = 0 THEN '' ELSE COALESCE(SUM(COALESCE(il.total_amount, 0)), 0)::numeric(14,2)::text END FROM invoice_lines il WHERE il.invoice_id = t.id)`,
      };
      const statusIdx = built.selects.findIndex((s) => s.label.trim().toLowerCase() === "status");
      if (statusIdx >= 0) built.selects.splice(statusIdx + 1, 0, amountPiece);
      else built.selects.push(amountPiece);
    }
  }
  const params: unknown[] = [];
  const visibility = visibilitySql(resource, user, params);
  const clauses = [`t.id IN (SELECT id FROM ${quoteIdent(type.table)} WHERE ${visibility})`];
  if (own.has("deleted_at")) clauses.push(`t.deleted_at IS NULL`);
  if (candidateId != null && own.has("candidate_id")) {
    params.push(candidateId);
    clauses.push(`t.candidate_id = $${params.length}`);
  }
  if (examId != null && own.has("exam_id")) {
    params.push(examId);
    clauses.push(`t.exam_id = $${params.length}`);
  }
  if (agentId != null && own.has("agent_id")) {
    params.push(agentId);
    clauses.push(`t.agent_id = $${params.length}`);
  }
  if (companierId != null && own.has("companier_id")) {
    params.push(companierId);
    clauses.push(`t.companier_id = $${params.length}`);
  }
  if (isImmigrationRecipeSlug(type.slug) && own.has("document_type_id")) {
    clauses.push(IMMIGRATION_RECIPE_SQL_FILTER);
  }
  const term = query.trim();
  if (term) {
    const parts = built.selects.flatMap((piece) => {
      if (!piece.search) return [];
      params.push(`%${term}%`);
      return [`${piece.search}::text ILIKE $${params.length}`];
    });
    if (parts.length) clauses.push(`(${parts.join(" OR ")})`);
  }
  const where = clauses.join(" AND ");
  const safePage = Number.isFinite(page) && page > 0 ? Math.floor(page) : 1;
  const count = await pool.query(`SELECT COUNT(*)::int AS count FROM ${quoteIdent(type.table)} t WHERE ${where}`, params);
  const listParams = params.slice();
  listParams.push(size, (safePage - 1) * size);
  const orderSql =
    type.table === "agents"
      ? "t.id DESC"
      : type.table === "payments" && own.has("status")
        ? `CASE WHEN UPPER(btrim(COALESCE(t.status::text, ''))) IN ('A', 'APPROVED') THEN 1 ELSE 0 END ASC, ${latestSavedOrderSql("t", own)}`
        : latestSavedOrderSql("t", own);
  const listed = await pool.query(
    `SELECT t.id, ${built.selects.map((piece) => `${piece.sql} AS ${piece.key}`).join(", ")}
     FROM ${quoteIdent(type.table)} t
     ${built.joins.join("\n")}
     WHERE ${where}
     ORDER BY ${orderSql}
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams,
  );
  return {
    title: type.title,
    slug: type.slug,
    table: type.table,
    columns: built.selects.map((piece) => ({ key: piece.key, label: piece.label })),
    rows: (listed.rows as Array<Record<string, unknown>>).map((row) => ({
      id: Number(row.id),
      cells: Object.fromEntries(built.selects.map((piece) => [piece.key, formatCell(piece.label, row[piece.key], type.table)])),
    })),
    total: Number(count.rows[0]?.count ?? 0),
    page: safePage,
    pageSize: size,
  };
}

export async function readBread(user: AccessUser, slug: string, id: number): Promise<BreadRecord | null> {
  if (isSettingsSlug(slug)) {
    const { readSetting } = await import("@/server/settings");
    return readSetting(user, id);
  }
  const type = await loadType(slug);
  if (!type) return null;
  const columns = await columnMap();
  const own = columns.get(type.table);
  if (!own?.has("id")) return null;
  const resource = scopeResource(type.table, own);
  assertCanRead(user, resource);
  const modeRows = await breadFields(type, "read");
  const fields = modeRows.filter((field) => field.type !== "password");
  const built = piecesFor(fields.length ? fields : modeRows, type.table, columns);
  const params: unknown[] = [id];
  const visibility = visibilitySql(resource, user, params);
  const deleted = own.has("deleted_at") ? " AND t.deleted_at IS NULL" : "";
  const select = built.selects.length ? `, ${built.selects.map((piece) => `${piece.sql} AS ${piece.key}`).join(", ")}` : "";
  const result = await pool.query(
    `SELECT t.id ${select}
     FROM ${quoteIdent(type.table)} t
     ${built.joins.join("\n")}
     WHERE t.id = $1 AND t.id IN (SELECT id FROM ${quoteIdent(type.table)} WHERE ${visibility})${deleted}`,
    params,
  );
  const row = result.rows[0] as Record<string, unknown> | undefined;
  if (!row) return null;
  const fieldsList = built.selects.map((piece) => ({
    label: piece.label,
    value: formatCell(piece.label, row[piece.key], type.table),
  }));
  if (type.table === "document_types" && own.has("file_path") && !fieldsList.some((f) => f.label.toLowerCase() === "document" || f.label.toLowerCase() === "file")) {
    const docRes = await pool.query<{ file_path: string | null }>(
      `SELECT file_path FROM document_types WHERE id = $1 LIMIT 1`,
      [id],
    );
    fieldsList.push({
      label: "Document",
      value: formatCell("Document", docRes.rows[0]?.file_path ?? "", type.table),
    });
  }
  if (type.table === "licenses" && own.has("ame") && !fieldsList.some((f) => f.label.toLowerCase() === "a.m.e")) {
    const extraRes = await pool.query<{ ame: string | null }>(
      `SELECT ame FROM licenses WHERE id = $1 LIMIT 1`,
      [id],
    );
    const ameVal = extraRes.rows[0]?.ame ?? "";
    const licenseNoIdx = fieldsList.findIndex((f) => f.label.toLowerCase() === "license no");
    const ameField = { label: "A.M.E", value: formatCell("A.M.E", ameVal, type.table) };
    if (licenseNoIdx >= 0) fieldsList.splice(licenseNoIdx + 1, 0, ameField);
    else fieldsList.unshift(ameField);
  }
  if (type.table === "companiers") {
    const compSelects = [
      own.has("code") ? "c.code" : "NULL::text AS code",
      own.has("owner_name") ? "c.owner_name" : "NULL::text AS owner_name",
      own.has("contact_type") ? "c.contact_type" : "NULL::text AS contact_type",
      own.has("id_no") ? "c.id_no" : "NULL::text AS id_no",
      own.has("id_file_path") ? "c.id_file_path" : "NULL::text AS id_file_path",
      own.has("license_no") ? "c.license_no" : "NULL::text AS license_no",
      own.has("vat_no") ? "c.vat_no" : "NULL::text AS vat_no",
      own.has("owner_mobile") ? "c.owner_mobile" : "NULL::text AS owner_mobile",
      own.has("owner_email") ? "c.owner_email" : "NULL::text AS owner_email",
      own.has("employer_liability_expire_date")
        ? "to_char(c.employer_liability_expire_date, 'YYYY-MM-DD') AS employer_liability_expire_date"
        : "NULL::text AS employer_liability_expire_date",
      own.has("employer_liability_file_path") ? "c.employer_liability_file_path" : "NULL::text AS employer_liability_file_path",
      own.has("rental_agreement_file_path") ? "c.rental_agreement_file_path" : "NULL::text AS rental_agreement_file_path",
      own.has("country_id") ? "ct.name AS country_name" : "NULL::text AS country_name",
    ];
    const compJoin = own.has("country_id") ? "LEFT JOIN countries ct ON ct.id = c.country_id" : "";
    const compRes = await pool.query<Record<string, unknown>>(
      `SELECT ${compSelects.join(", ")} FROM companiers c ${compJoin} WHERE c.id = $1 LIMIT 1`,
      [id],
    );
    const compRow = compRes.rows[0];
    if (compRow) {
      const entityType =
        String(compRow.owner_name ?? "").trim().toLowerCase() === "individual" ? "Individual" : "Company";
      const contactType = normalizeCompanyContactType(
        entityType,
        compRow.contact_type != null ? String(compRow.contact_type) : "",
      );
      const isCompany = entityType === "Company";
      const showIndividualId =
        !isCompany && (contactType === "Domestic" || contactType === "Agriculture Labour");

      if (!isCompany) {
        for (let i = fieldsList.length - 1; i >= 0; i--) {
          if (fieldsList[i]?.label.toLowerCase() === "logo") {
            fieldsList.splice(i, 1);
          }
        }
      }

      const hasLabel = (label: string) => fieldsList.some((f) => f.label.toLowerCase() === label.toLowerCase());
      const pushIfMissing = (label: string, val: unknown) => {
        if (!hasLabel(label)) {
          fieldsList.push({ label, value: formatCell(label, val, type.table) });
        }
      };

      if (!hasLabel("Contact Type")) {
        const contactField = { label: "Contact Type", value: formatCell("Contact Type", contactType, type.table) };
        const nameIdx = fieldsList.findIndex((f) => f.label.toLowerCase() === "name");
        if (nameIdx >= 0) fieldsList.splice(nameIdx + 1, 0, contactField);
        else fieldsList.unshift(contactField);
      }

      if (showIndividualId) {
        if (own.has("id_no")) pushIfMissing("ID No", compRow.id_no);
        if (own.has("id_file_path")) pushIfMissing("ID Upload", compRow.id_file_path);
      }

      if (own.has("employer_liability_expire_date")) {
        pushIfMissing("Employer Liability Expired Date", compRow.employer_liability_expire_date);
      }
      if (own.has("employer_liability_file_path")) {
        pushIfMissing("Employer Liability Upload", compRow.employer_liability_file_path);
      }
      if (own.has("rental_agreement_file_path")) {
        pushIfMissing("Rental Agreement", compRow.rental_agreement_file_path);
      }

      const optionalExtras: Array<[string, unknown]> = [
        ["Code", compRow.code],
        ["Country", compRow.country_name],
        ["License No", compRow.license_no],
        ["VAT No", compRow.vat_no],
        ["Owner Mobile", compRow.owner_mobile],
        ["Owner Email", compRow.owner_email],
      ];
      for (const [label, val] of optionalExtras) {
        if (val != null && String(val).trim() !== "") {
          pushIfMissing(label, val);
        }
      }
    }
  }
  return {
    title: type.title,
    slug: type.slug,
    table: type.table,
    id,
    fields: fieldsList,
  };
}

/**
 * Module and row gate for `/records/candidates/[id]`.
 * The detail page does not render this projection, so the field catalog and joins are skipped.
 * Returns null when the candidates data type does not point at the candidates table, or when
 * `id` / `deleted_at` are absent. The caller then keeps the general `readBread` gate.
 * A boolean uses the same `assertCanRead` and the same visibility plus soft-delete predicate as `readBread`.
 */
export async function readCandidateDetailAccess(user: AccessUser, id: number): Promise<boolean | null> {
  const type = await loadType("candidates");
  if (!type || type.table !== "candidates") return null;
  const columns = await pool.query(
    `SELECT column_name
     FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = $1 AND column_name IN ('id', 'deleted_at')`,
    [type.table],
  );
  const names = new Set((columns.rows as Array<{ column_name: string }>).map((row) => row.column_name));
  if (!names.has("id") || !names.has("deleted_at")) return null;
  const resource = resolveResource(type.table);
  if (!resource) return null;
  assertCanRead(user, resource);
  const params: unknown[] = [id];
  const visibility = visibilitySql(resource, user, params);
  const result = await pool.query(
    `SELECT t.id
     FROM ${quoteIdent(type.table)} t
     WHERE t.id = $1 AND t.id IN (SELECT id FROM ${quoteIdent(type.table)} WHERE ${visibility}) AND t.deleted_at IS NULL
     LIMIT 1`,
    params,
  );
  return Boolean(result.rows[0]);
}

async function listSettings(user: AccessUser, query: string, page: number, pageSize: number): Promise<BreadList> {
  if (!hasGrant(user, "browse_settings")) throw new Error("You do not have access to this module.");
  const safePage = Number.isFinite(page) && page > 0 ? Math.floor(page) : 1;
  const params: unknown[] = [];
  let where = "TRUE";
  if (query.trim()) {
    params.push(`%${query.trim()}%`);
    where = `(key ILIKE $1 OR display_name ILIKE $1 OR COALESCE(value, '') ILIKE $1)`;
  }
  const count = await pool.query(`SELECT COUNT(*)::int AS count FROM settings WHERE ${where}`, params);
  const listParams = params.slice();
  listParams.push(pageSize, (safePage - 1) * pageSize);
  const rows = await pool.query(
    `SELECT id, key, display_name, COALESCE("group", '') AS grp, COALESCE(value, '') AS value
     FROM settings WHERE ${where} ORDER BY "group", "order", id
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams,
  );
  return {
    title: "Settings",
    slug: "settings",
    table: "settings",
    columns: [
      { key: "key", label: "Key" },
      { key: "display_name", label: "Display Name" },
      { key: "grp", label: "Group" },
      { key: "value", label: "Value" },
    ],
    rows: (rows.rows as Array<Record<string, unknown>>).map((row) => ({
      id: Number(row.id),
      cells: { key: String(row.key ?? ""), display_name: String(row.display_name ?? ""), grp: String(row.grp ?? ""), value: String(row.value ?? "") },
    })),
    total: Number(count.rows[0]?.count ?? 0),
    page: safePage,
    pageSize,
  };
}

const MEDIA_SOURCES = [
  { label: "Announcement", table: "announcements", column: "file_path" },
  { label: "Document", table: "candidate_documents", column: "file_path" },
  { label: "Medical", table: "medicals", column: "document_file_path" },
  { label: "Page", table: "pages", column: "image" },
  { label: "Post", table: "posts", column: "image" },
] as const;

function shiftPlaceholders(sql: string, offset: number): string {
  return sql.replace(/\$(\d+)/g, (_match, number: string) => `$${offset + Number(number)}`);
}

function canReadResource(user: AccessUser, resource: ResourceDef): boolean {
  try {
    assertCanRead(user, resource);
    return true;
  } catch (error) {
    if (error instanceof Error && error.message === "You do not have access to this module.") return false;
    throw error;
  }
}

function mediaColumns(): BreadColumn[] {
  return [
    { key: "source", label: "Source" },
    { key: "file", label: "File" },
  ];
}

async function listMedia(user: AccessUser, page: number, pageSize: number): Promise<BreadList> {
  if (!hasGrant(user, "browse_media")) throw new Error("You do not have access to this module.");
  const safePage = Number.isFinite(page) && page > 0 ? Math.floor(page) : 1;
  const params: unknown[] = [];
  const parts: string[] = [];
  for (const source of MEDIA_SOURCES) {
    const resource = resolveResource(source.table);
    if (!resource || !canReadResource(user, resource)) continue;
    const local: unknown[] = [];
    const visibility = visibilitySql(resource, user, local);
    if (visibility === "FALSE") continue;
    const table = quoteIdent(source.table);
    const column = quoteIdent(source.column);
    const scoped = shiftPlaceholders(visibility, params.length);
    params.push(...local);
    parts.push(
      `SELECT '${source.label}' AS source, id, ${column} AS file FROM ${table} WHERE COALESCE(${column}, '') <> '' AND id IN (SELECT id FROM ${table} WHERE ${scoped})`,
    );
  }
  const listed: Array<{ source: string; id: number; file: string }> = [];
  let total = 0;
  if (parts.length) {
    const source = parts.join("\nUNION ALL\n");
    const count = await pool.query(`SELECT COUNT(*)::int AS count FROM (${source}) files`, params);
    const listParams = params.slice();
    listParams.push(pageSize, (safePage - 1) * pageSize);
    const rows = await pool.query(
      `SELECT source, id, file FROM (${source}) files ORDER BY source, id DESC LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
      listParams,
    );
    total = Number(count.rows[0]?.count ?? 0);
    listed.push(...(rows.rows as Array<{ source: string; id: number; file: string }>));
  }
  return {
    title: "Media",
    slug: "media",
    table: "media",
    columns: mediaColumns(),
    rows: listed.map((row) => ({
      id: Number(row.id),
      cells: { source: row.source, file: row.file },
    })),
    total,
    page: safePage,
    pageSize,
  };
}
