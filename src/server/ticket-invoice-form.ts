import { canMutateTable, type AccessUser } from "@/lib/auth/permissions";
import { pool } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { resolveResource, visibilitySql } from "@/server/resources";
import { loadTicketInvoiceLines } from "@/server/ticket-invoice-lines";

export type TicketInvoiceEntityOption = {
  id: string;
  label: string;
  code: string;
  email: string;
  mobile: string;
  address: string;
};

export type TicketInvoiceCandidateOption = {
  id: string;
  label: string;
  name: string;
  passportNo: string;
  companierId: string;
  agencierId: string;
};

export type TicketInvoiceCurrencyOption = {
  value: string;
  label: string;
};

export type TicketInvoiceLineDraft = {
  type: "CANDIDATE" | "OTHER";
  candidateId: string;
  description: string;
  passportNo: string;
  quantity: string;
  unitPrice: string;
};

export type TicketInvoiceFormValues = {
  id: number | null;
  invoiceNo: string;
  invoiceDate: string;
  status: string;
  currency: string;
  billTo: "COMPANIER" | "AGENCIER" | "CANDIDATE" | "OTHER";
  companierId: string;
  agencierId: string;
  candidateId: string;
  billToName: string;
  billToTerms: string;
  routeFrom: string;
  routeTo: string;
  airline: string;
  ticketNo: string;
  flightDate: string;
  flightTime: string;
  taxRate: string;
  lines: TicketInvoiceLineDraft[];
};

export type TicketInvoiceFormData = {
  values: TicketInvoiceFormValues;
  companies: TicketInvoiceEntityOption[];
  agencies: TicketInvoiceEntityOption[];
  candidates: TicketInvoiceCandidateOption[];
  currencies: TicketInvoiceCurrencyOption[];
};

export const TICKET_INVOICE_ROW_COUNT = 10;

function text(value: unknown): string {
  return value == null ? "" : String(value).trim();
}

function cleanNum(value: unknown, fallback = ""): string {
  const raw = text(value);
  if (!raw) return fallback;
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return String(num);
}

function todayIso(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function emptyLine(): TicketInvoiceLineDraft {
  return { type: "CANDIDATE", candidateId: "", description: "", passportNo: "", quantity: "", unitPrice: "" };
}

function normalizeBillTo(raw: string): TicketInvoiceFormValues["billTo"] {
  const upper = raw.trim().toUpperCase();
  if (upper === "AGENCIER" || upper === "AGENCY") return "AGENCIER";
  if (upper === "CANDIDATE") return "CANDIDATE";
  if (upper === "OTHER") return "OTHER";
  return "COMPANIER";
}

function normalizeStatus(raw: string): string {
  const upper = raw.trim().toUpperCase();
  if (upper === "A" || upper === "APPROVED") return "A";
  if (upper === "I" || upper === "R" || upper === "INACTIVE" || upper === "REJECTED") return "I";
  return "P";
}

export function calculateTicketInvoiceTotals(
  lines: Array<{ quantity: number; unitPrice: number }>,
  taxRate: number,
): { subtotal: number; taxRate: number; taxAmount: number; total: number } {
  const subtotal = lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0);
  const safeTaxRate = Number.isFinite(taxRate) && taxRate >= 0 ? taxRate : 0;
  const taxAmount = subtotal * (safeTaxRate / 100);
  const total = subtotal + taxAmount;
  return {
    subtotal: Math.round(subtotal * 100) / 100,
    taxRate: Math.round(safeTaxRate * 100) / 100,
    taxAmount: Math.round(taxAmount * 100) / 100,
    total: Math.round(total * 100) / 100,
  };
}

export async function loadTicketInvoiceFormData(
  user: AccessUser,
  id: number | null,
): Promise<TicketInvoiceFormData | null> {
  const mode = id == null ? "add" : "edit";
  if (!canMutateTable(user, "ticket_invoices", mode)) return null;

  const [companiesRes, agenciesRes, candidatesRes, currenciesRes, nextNoRes] = await Promise.all([
    pool.query(
      `SELECT id, COALESCE(name, '') AS name, COALESCE(code, '') AS code, COALESCE(email, '') AS email, COALESCE(mobile, '') AS mobile, COALESCE(address, '') AS address
       FROM companiers
       WHERE deleted_at IS NULL
       ORDER BY name NULLS LAST, id DESC
       LIMIT 1000`,
    ),
    pool.query(
      `SELECT id, COALESCE(name, '') AS name, COALESCE(code, '') AS code, COALESCE(email, '') AS email, COALESCE(mobile, '') AS mobile, COALESCE(address, '') AS address
       FROM agenciers
       WHERE deleted_at IS NULL
       ORDER BY name NULLS LAST, id DESC
       LIMIT 1000`,
    ),
    pool.query(
      id == null
        ? `SELECT id, COALESCE(name, '') AS name, COALESCE(code, '') AS code, COALESCE(passport_no, '') AS passport_no,
                  companier_id, agencier_id
           FROM candidates
           WHERE deleted_at IS NULL
             AND btrim(COALESCE(status, 'A')) = 'A'
           ORDER BY id DESC
           LIMIT 2000`
        : `SELECT id, COALESCE(name, '') AS name, COALESCE(code, '') AS code, COALESCE(passport_no, '') AS passport_no,
                  companier_id, agencier_id
           FROM candidates
           WHERE deleted_at IS NULL
             AND (
               btrim(COALESCE(status, 'A')) = 'A'
               OR id IN (SELECT candidate_id FROM ticket_invoice_lines WHERE ticket_invoice_id = $1 AND candidate_id IS NOT NULL)
               OR id IN (SELECT candidate_id FROM ticket_invoices WHERE id = $1 AND candidate_id IS NOT NULL)
             )
           ORDER BY id DESC
           LIMIT 2000`,
      id == null ? [] : [id],
    ),
    pool.query(`SELECT full_name, symbol FROM currencies WHERE btrim(COALESCE(status, 'A')) = 'A' ORDER BY id`),
    id == null
      ? pool.query(
          `SELECT COALESCE(MAX(CASE WHEN btrim(COALESCE(invoice_no, '')) ~ '^[0-9]+$' THEN btrim(invoice_no)::bigint ELSE 0 END), 0) + 1 AS next_no
           FROM ticket_invoices`,
        )
      : Promise.resolve({ rows: [] }),
  ]);

  const companies: TicketInvoiceEntityOption[] = (companiesRes.rows as Array<Record<string, unknown>>).map((row) => {
    const code = text(row.code);
    const name = text(row.name);
    return {
      id: String(row.id),
      label: code ? `(${code}) ${name}` : name || `Company #${row.id}`,
      code,
      email: text(row.email),
      mobile: text(row.mobile),
      address: text(row.address),
    };
  });

  const agencies: TicketInvoiceEntityOption[] = (agenciesRes.rows as Array<Record<string, unknown>>).map((row) => {
    const code = text(row.code);
    const name = text(row.name);
    return {
      id: String(row.id),
      label: code ? `(${code}) ${name}` : name || `Agency #${row.id}`,
      code,
      email: text(row.email),
      mobile: text(row.mobile),
      address: text(row.address),
    };
  });

  const candidates: TicketInvoiceCandidateOption[] = (candidatesRes.rows as Array<Record<string, unknown>>).map((row) => {
    const name = text(row.name);
    const passportNo = text(row.passport_no);
    const label = name && passportNo ? `${name} (${passportNo})` : name || passportNo || `Candidate #${row.id}`;
    return {
      id: String(row.id),
      label,
      name,
      passportNo,
      companierId: row.companier_id != null ? String(row.companier_id) : "",
      agencierId: row.agencier_id != null ? String(row.agencier_id) : "",
    };
  });

  const currencies: TicketInvoiceCurrencyOption[] = (currenciesRes.rows as Array<Record<string, unknown>>)
    .map((row) => {
      const full = text(row.full_name).toUpperCase();
      const symbol = text(row.symbol);
      if (!full) return null;
      return { value: full, label: symbol ? `${full} (${symbol})` : full };
    })
    .filter((item): item is TicketInvoiceCurrencyOption => item !== null);
  if (currencies.length === 0) {
    currencies.push({ value: "EURO", label: "EURO (€)" }, { value: "TAKA", label: "TAKA (৳)" });
  }

  let values: TicketInvoiceFormValues = {
    id: null,
    invoiceNo: String((nextNoRes.rows[0] as { next_no?: unknown } | undefined)?.next_no ?? "1"),
    invoiceDate: todayIso(),
    status: "P",
    currency: currencies.some((c) => c.value === "EURO") ? "EURO" : (currencies[0]?.value ?? "EURO"),
    billTo: "COMPANIER",
    companierId: "",
    agencierId: "",
    candidateId: "",
    billToName: "",
    billToTerms: "",
    routeFrom: "",
    routeTo: "",
    airline: "",
    ticketNo: "",
    flightDate: "",
    flightTime: "",
    taxRate: "0",
    lines: Array.from({ length: TICKET_INVOICE_ROW_COUNT }, emptyLine),
  };

  if (id != null) {
    const resource = resolveResource("ticket_invoices");
    if (!resource) return null;
    const params: unknown[] = [id];
    const visibility = visibilitySql(resource, user, params);
    const res = await pool.query(
      `SELECT id, invoice_no, to_char(invoice_date, 'YYYY-MM-DD') AS invoice_date,
              btrim(COALESCE(status, 'P')) AS status, COALESCE(currency, 'EURO') AS currency,
              COALESCE(bill_to, 'COMPANIER') AS bill_to,
              companier_id, agencier_id, candidate_id,
              COALESCE(bill_to_name, '') AS bill_to_name, COALESCE(bill_to_terms, '') AS bill_to_terms,
              COALESCE(route_from, '') AS route_from, COALESCE(route_to, '') AS route_to,
              COALESCE(airline, '') AS airline, COALESCE(ticket_no, '') AS ticket_no,
              to_char(flight_date, 'YYYY-MM-DD') AS flight_date, COALESCE(flight_time, '') AS flight_time,
              tax_rate
       FROM ticket_invoices
       WHERE id = $1 AND id IN (SELECT id FROM ticket_invoices WHERE ${visibility})
       LIMIT 1`,
      params,
    );
    const row = res.rows[0] as Record<string, unknown> | undefined;
    if (!row) return null;

    const storedLines = await loadTicketInvoiceLines(id);
    const mappedLines: TicketInvoiceLineDraft[] = storedLines
      .filter((line) => line.candidateId || line.name || line.passportNo || Number(line.quantity || 0) > 0 || Number(line.unitPrice || 0) > 0)
      .slice(0, TICKET_INVOICE_ROW_COUNT)
      .map((line) => ({
        type: line.isCandidate.toUpperCase() === "OTHER" || !line.candidateId ? "OTHER" : "CANDIDATE",
        candidateId: line.candidateId,
        description: line.name,
        passportNo: line.passportNo,
        quantity: cleanNum(line.quantity),
        unitPrice: cleanNum(line.unitPrice),
      }));
    while (mappedLines.length < TICKET_INVOICE_ROW_COUNT) mappedLines.push(emptyLine());

    values = {
      id: Number(row.id),
      invoiceNo: text(row.invoice_no),
      invoiceDate: text(row.invoice_date) || todayIso(),
      status: normalizeStatus(text(row.status)),
      currency: text(row.currency).toUpperCase() || "EURO",
      billTo: normalizeBillTo(text(row.bill_to)),
      companierId: row.companier_id != null ? String(row.companier_id) : "",
      agencierId: row.agencier_id != null ? String(row.agencier_id) : "",
      candidateId: row.candidate_id != null ? String(row.candidate_id) : "",
      billToName: text(row.bill_to_name),
      billToTerms: text(row.bill_to_terms),
      routeFrom: text(row.route_from),
      routeTo: text(row.route_to),
      airline: text(row.airline),
      ticketNo: text(row.ticket_no),
      flightDate: text(row.flight_date),
      flightTime: text(row.flight_time),
      taxRate: cleanNum(row.tax_rate, "0"),
      lines: mappedLines,
    };
  }

  return { values, companies, agencies, candidates, currencies };
}

function positiveIntOrNull(raw: unknown): number | null {
  const s = text(raw);
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

function nonNegativeNumber(raw: unknown): number {
  const s = text(raw);
  if (!s) return 0;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export async function saveTicketInvoiceForm(
  user: AccessUser,
  formData: FormData,
  ip: string | null,
): Promise<number> {
  const rawId = text(formData.get("id"));
  const id = rawId && /^\d+$/.test(rawId) ? Number(rawId) : null;
  const mode = id == null ? "add" : "edit";
  if (!canMutateTable(user, "ticket_invoices", mode)) {
    throw new Error("You do not have permission to save ticket invoices.");
  }

  const invoiceNo = text(formData.get("invoice_no"));
  const invoiceDate = text(formData.get("invoice_date"));
  if (!invoiceNo) throw new Error("Invoice No is required.");
  if (!invoiceDate) throw new Error("Invoice Date is required.");

  const status = normalizeStatus(text(formData.get("status")) || "P");
  const currency = text(formData.get("currency")).toUpperCase() || "EURO";
  const billTo = normalizeBillTo(text(formData.get("bill_to")));

  const companierId = billTo === "COMPANIER" ? positiveIntOrNull(formData.get("companier_id")) : null;
  const agencierId = billTo === "AGENCIER" ? positiveIntOrNull(formData.get("agencier_id")) : null;
  const candidateId = billTo === "CANDIDATE" ? positiveIntOrNull(formData.get("candidate_id")) : null;
  let billToName = text(formData.get("bill_to_name"));
  let billToCode = "";
  let billToEmail = "";
  let billToMobile = "";
  let billToAddress = "";
  const billToTerms = text(formData.get("bill_to_terms")) || null;

  const routeFrom = text(formData.get("route_from")) || null;
  const routeTo = text(formData.get("route_to")) || null;
  const airline = text(formData.get("airline")) || null;
  const ticketNo = text(formData.get("ticket_no")) || null;
  const flightDate = text(formData.get("flight_date")) || null;
  const flightTime = text(formData.get("flight_time")) || null;

  type ParsedLine = {
    isCandidate: "CANDIDATE" | "OTHER";
    candidateId: number | null;
    name: string;
    passportNo: string;
    quantity: number;
    unitPrice: number;
    totalAmount: number;
  };

  const parsedLines: ParsedLine[] = [];
  for (let i = 0; i < TICKET_INVOICE_ROW_COUNT; i += 1) {
    const typeRaw = text(formData.get(`line_type_${i}`)).toUpperCase();
    const isCandidate: "CANDIDATE" | "OTHER" = typeRaw === "OTHER" ? "OTHER" : "CANDIDATE";
    const lineCandidateId = isCandidate === "CANDIDATE" ? positiveIntOrNull(formData.get(`line_candidate_${i}`)) : null;
    const desc = text(formData.get(`line_desc_${i}`));
    const passportNo = isCandidate === "OTHER" ? text(formData.get(`line_passport_${i}`)) : "";
    const qty = nonNegativeNumber(formData.get(`line_qty_${i}`));
    const price = nonNegativeNumber(formData.get(`line_price_${i}`));
    if (!lineCandidateId && !desc && !passportNo && qty === 0 && price === 0) continue;
    parsedLines.push({
      isCandidate,
      candidateId: lineCandidateId,
      name: desc,
      passportNo,
      quantity: qty,
      unitPrice: price,
      totalAmount: Math.round(qty * price * 100) / 100,
    });
  }

  const totals = calculateTicketInvoiceTotals(parsedLines, nonNegativeNumber(formData.get("tax_rate")));

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    if (companierId != null) {
      const entity = await client.query(
        `SELECT COALESCE(name, '') AS name, COALESCE(code, '') AS code, COALESCE(email, '') AS email, COALESCE(mobile, '') AS mobile, COALESCE(address, '') AS address FROM companiers WHERE id = $1 LIMIT 1`,
        [companierId],
      );
      const r = entity.rows[0] as Record<string, string> | undefined;
      if (r) {
        billToName = r.name || billToName;
        billToCode = r.code;
        billToEmail = r.email;
        billToMobile = r.mobile;
        billToAddress = r.address;
      }
    } else if (agencierId != null) {
      const entity = await client.query(
        `SELECT COALESCE(name, '') AS name, COALESCE(code, '') AS code, COALESCE(email, '') AS email, COALESCE(mobile, '') AS mobile, COALESCE(address, '') AS address FROM agenciers WHERE id = $1 LIMIT 1`,
        [agencierId],
      );
      const r = entity.rows[0] as Record<string, string> | undefined;
      if (r) {
        billToName = r.name || billToName;
        billToCode = r.code;
        billToEmail = r.email;
        billToMobile = r.mobile;
        billToAddress = r.address;
      }
    } else if (candidateId != null) {
      const entity = await client.query(
        `SELECT COALESCE(name, '') AS name, COALESCE(code, '') AS code, COALESCE(email, '') AS email, COALESCE(mobile, '') AS mobile FROM candidates WHERE id = $1 LIMIT 1`,
        [candidateId],
      );
      const r = entity.rows[0] as Record<string, string> | undefined;
      if (r) {
        billToName = r.name || billToName;
        billToCode = r.code;
        billToEmail = r.email;
        billToMobile = r.mobile;
      }
    }

    const lineCandIds = parsedLines.map((l) => l.candidateId).filter((v): v is number => v != null);
    if (lineCandIds.length > 0) {
      const candRes = await client.query(
        `SELECT id, COALESCE(name, '') AS name, COALESCE(passport_no, '') AS passport_no FROM candidates WHERE id = ANY($1::int[])`,
        [lineCandIds],
      );
      const byId = new Map<number, { name: string; passportNo: string }>();
      for (const row of candRes.rows as Array<{ id: number; name: string; passport_no: string }>) {
        byId.set(Number(row.id), { name: text(row.name), passportNo: text(row.passport_no) });
      }
      for (const line of parsedLines) {
        if (line.candidateId != null) {
          const found = byId.get(line.candidateId);
          if (found) {
            line.name = found.name || line.name;
            line.passportNo = found.passportNo;
          }
        }
      }
    }

    let savedId: number;
    if (id == null) {
      const inserted = await client.query<{ id: number }>(
        `INSERT INTO ticket_invoices (
           invoice_no, invoice_date, status, currency, bill_to,
           companier_id, agencier_id, candidate_id,
           bill_to_name, bill_to_code, bill_to_email, bill_to_mobile, bill_to_address, bill_to_terms,
           route_from, route_to, airline, ticket_no, flight_date, flight_time,
           subtotal, tax_rate, tax_amount, total,
           created_by, created_at, updated_at
         ) VALUES (
           $1, $2, $3, $4, $5,
           $6, $7, $8,
           $9, $10, $11, $12, $13, $14,
           $15, $16, $17, $18, $19, $20,
           $21, $22, $23, $24,
           $25, NOW(), NOW()
         ) RETURNING id`,
        [
          invoiceNo,
          invoiceDate,
          status,
          currency,
          billTo,
          companierId,
          agencierId,
          candidateId,
          billToName || null,
          billToCode || null,
          billToEmail || null,
          billToMobile || null,
          billToAddress || null,
          billToTerms,
          routeFrom,
          routeTo,
          airline,
          ticketNo,
          flightDate,
          flightTime,
          totals.subtotal,
          totals.taxRate,
          totals.taxAmount,
          totals.total,
          user.id,
        ],
      );
      savedId = Number(inserted.rows[0].id);
    } else {
      const resource = resolveResource("ticket_invoices");
      if (!resource) throw new Error("Ticket Invoices module is not configured.");
      const scopeParams: unknown[] = [
        invoiceNo,
        invoiceDate,
        status,
        currency,
        billTo,
        companierId,
        agencierId,
        candidateId,
        billToName || null,
        billToCode || null,
        billToEmail || null,
        billToMobile || null,
        billToAddress || null,
        billToTerms,
        routeFrom,
        routeTo,
        airline,
        ticketNo,
        flightDate,
        flightTime,
        totals.subtotal,
        totals.taxRate,
        totals.taxAmount,
        totals.total,
        id,
      ];
      const visibility = visibilitySql(resource, user, scopeParams);
      const updated = await client.query<{ id: number }>(
        `UPDATE ticket_invoices SET
           invoice_no = $1, invoice_date = $2, status = $3, currency = $4, bill_to = $5,
           companier_id = $6, agencier_id = $7, candidate_id = $8,
           bill_to_name = $9, bill_to_code = $10, bill_to_email = $11, bill_to_mobile = $12, bill_to_address = $13, bill_to_terms = $14,
           route_from = $15, route_to = $16, airline = $17, ticket_no = $18, flight_date = $19, flight_time = $20,
           subtotal = $21, tax_rate = $22, tax_amount = $23, total = $24,
           updated_at = NOW()
         WHERE id = $25 AND id IN (SELECT id FROM ticket_invoices WHERE ${visibility})
         RETURNING id`,
        scopeParams,
      );
      if ((updated.rowCount ?? 0) === 0) throw new Error("You cannot edit this ticket invoice.");
      savedId = id;
      await client.query(`DELETE FROM ticket_invoice_lines WHERE ticket_invoice_id = $1`, [savedId]);
    }

    for (const line of parsedLines) {
      await client.query(
        `INSERT INTO ticket_invoice_lines (
           ticket_invoice_id, candidate_id, name, passport_no, remarks,
           quantity, unit_price, total_amount, is_candidate, created_at, updated_at
         ) VALUES ($1, $2, $3, $4, '', $5, $6, $7, $8, NOW(), NOW())`,
        [
          savedId,
          line.candidateId,
          line.name || null,
          line.passportNo || null,
          line.quantity,
          line.unitPrice,
          line.totalAmount,
          line.isCandidate,
        ],
      );
    }

    await client.query("COMMIT");
    await writeAudit({
      userId: user.id,
      action: id == null ? "create" : "update",
      entityType: "ticket_invoices",
      entityId: String(savedId),
      ip,
    });
    return savedId;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
