import type { AccessUser } from "@/lib/auth/permissions";
import { canMutateTable } from "@/lib/auth/permissions";
import {
  AGENCY_INVOICE_STANDARD_LINES,
  calculateAgencyInvoiceLine,
  isAgencyUser,
} from "@/lib/agency-invoice";
import { pool } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { loadInvoiceLines } from "@/server/invoice-lines";
import { newInvoiceNo } from "@/server/wallet";

export type AgencyInvoiceOption = {
  id: string;
  label: string;
};

export type AgencyInvoiceLineDraft = {
  description: string;
  quantity: string;
  unitPrice: string;
  vatRate: number;
};

export type AgencyInvoiceFormValues = {
  id: number | null;
  invoiceNo: string;
  issueDate: string;
  companierId: string;
  ownerName: string;
  service: string;
  status: string;
  countryId: string;
  countryIds: string[];
  candidateIds: string[];
  lines: AgencyInvoiceLineDraft[];
};

export type AgencyInvoiceFormData = {
  values: AgencyInvoiceFormValues;
  companies: AgencyInvoiceOption[];
  countries: AgencyInvoiceOption[];
  candidates: AgencyInvoiceOption[];
};

function text(value: unknown): string {
  return value == null ? "" : String(value).trim();
}

function cleanNumStr(value: unknown): string {
  const raw = text(value);
  if (!raw) return "";
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return "";
  return String(num);
}

function parseCountryIds(rawIds: string | null | undefined, fallbackId: number | null | undefined): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of String(rawIds ?? "").split(",")) {
    const clean = part.trim();
    if (/^[1-9]\d*$/.test(clean) && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  if (out.length === 0 && fallbackId != null && Number.isInteger(fallbackId) && fallbackId > 0) {
    out.push(String(fallbackId));
  }
  return out;
}

function defaultStandardLines(): AgencyInvoiceLineDraft[] {
  return AGENCY_INVOICE_STANDARD_LINES.map((item) => ({
    description: item.description,
    quantity: "",
    unitPrice: "",
    vatRate: item.vatRate,
  }));
}

export async function loadAgencyInvoiceFormData(
  user: AccessUser,
  id: number | null,
): Promise<AgencyInvoiceFormData | null> {
  if (!isAgencyUser(user) || user.agencierId == null) return null;
  const mode = id == null ? "add" : "edit";
  if (!canMutateTable(user, "invoices", mode)) return null;

  const agencyId = user.agencierId;

  const [companiesRes, countriesRes, candidatesRes] = await Promise.all([
    pool.query<{ id: number; code: string | null; name: string | null }>(
      `SELECT id, code, name FROM companiers WHERE deleted_at IS NULL ORDER BY name ASC NULLS LAST, id ASC`,
    ),
    pool.query<{ id: number; name: string | null }>(
      `SELECT id, name FROM countries ORDER BY name ASC NULLS LAST, id ASC`,
    ),
    pool.query<{ id: number; code: string | null; name: string | null; passport_no: string | null }>(
      `SELECT id, code, name, passport_no
       FROM candidates
       WHERE deleted_at IS NULL AND agencier_id = $1
       ORDER BY id DESC`,
      [agencyId],
    ),
  ]);

  const companies: AgencyInvoiceOption[] = companiesRes.rows.map((row) => ({
    id: String(row.id),
    label: row.code ? `(${row.code}) ${row.name ?? ""}`.trim() : (row.name ?? `Company #${row.id}`),
  }));
  const countries: AgencyInvoiceOption[] = countriesRes.rows.map((row) => ({
    id: String(row.id),
    label: row.name?.trim() || `Country #${row.id}`,
  }));
  const candidates: AgencyInvoiceOption[] = candidatesRes.rows.map((row) => {
    const code = text(row.code);
    const name = text(row.name) || `Candidate #${row.id}`;
    const passport = text(row.passport_no);
    const base = code ? `(${code}) ${name}` : name;
    return {
      id: String(row.id),
      label: passport ? `${base} — ${passport}` : base,
    };
  });

  if (id == null) {
    return {
      values: {
        id: null,
        invoiceNo: newInvoiceNo(),
        issueDate: "",
        companierId: "",
        ownerName: "",
        service: "New",
        status: "A",
        countryId: "",
        countryIds: [],
        candidateIds: [],
        lines: defaultStandardLines(),
      },
      companies,
      countries,
      candidates,
    };
  }

  const [invRes, storedLines, invCandRes] = await Promise.all([
    pool.query<{
      id: number;
      invoice_no: string | null;
      issue_date_fmt: string | null;
      companier_id: number | null;
      owner_name: string | null;
      service: string | null;
      status: string | null;
      country_id: number | null;
      country_ids: string | null;
    }>(
      `SELECT id,
              invoice_no,
              to_char(issue_date, 'YYYY-MM-DD') AS issue_date_fmt,
              companier_id,
              owner_name,
              service,
              btrim(COALESCE(status, 'A')) AS status,
              country_id,
              country_ids
       FROM invoices
       WHERE id = $1 AND agenciers_id = $2
       LIMIT 1`,
      [id, agencyId],
    ),
    loadInvoiceLines(id),
    pool.query<{ candidate_id: number }>(
      `SELECT candidate_id FROM invoice_candidates WHERE invoice_id = $1 AND candidate_id IS NOT NULL ORDER BY id ASC`,
      [id],
    ),
  ]);

  const inv = invRes.rows[0];
  if (!inv) return null;

  const countryIds = parseCountryIds(inv.country_ids, inv.country_id);

  const lines = defaultStandardLines();
  const byDesc = new Map(lines.map((row, idx) => [row.description.toLowerCase(), idx]));
  for (const stored of storedLines) {
    const key = stored.description.trim().toLowerCase();
    const matchIdx = byDesc.get(key) ?? (key === "transfer (airport)" ? byDesc.get("transfer") : undefined);
    if (matchIdx != null) {
      lines[matchIdx] = {
        ...lines[matchIdx]!,
        quantity: cleanNumStr(stored.quantity),
        unitPrice: cleanNumStr(stored.unitPrice),
      };
    }
  }

  return {
    values: {
      id: inv.id,
      invoiceNo: text(inv.invoice_no) || newInvoiceNo(),
      issueDate: text(inv.issue_date_fmt),
      companierId: inv.companier_id != null ? String(inv.companier_id) : "",
      ownerName: text(inv.owner_name),
      service: text(inv.service) || "New",
      status: text(inv.status) || "A",
      countryId: countryIds[0] ?? "",
      countryIds,
      candidateIds: invCandRes.rows.map((r) => String(r.candidate_id)),
      lines,
    },
    companies,
    countries,
    candidates,
  };
}

function optionalInt(raw: FormDataEntryValue | null): number | null {
  const s = text(raw);
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export async function saveAgencyInvoiceForm(
  user: AccessUser,
  formData: FormData,
  ip: string | null,
): Promise<number> {
  if (!isAgencyUser(user) || user.agencierId == null) {
    throw new Error("Only Agency accounts can use this invoice form.");
  }
  const rawId = text(formData.get("id"));
  const id = /^\d+$/.test(rawId) ? Number(rawId) : null;
  const mode = id == null ? "add" : "edit";
  if (!canMutateTable(user, "invoices", mode)) {
    throw new Error(`You cannot ${mode} invoices.`);
  }

  const agencyId = user.agencierId;
  const invoiceNo = text(formData.get("invoice_no"));
  if (!invoiceNo) throw new Error("Invoice No is required.");
  const issueDate = text(formData.get("issue_date"));
  if (!issueDate) throw new Error("Issue Date is required.");

  const companierId = optionalInt(formData.get("companier_id"));
  const rawCountryIds = formData
    .getAll("country_ids")
    .flatMap((v) => text(v).split(","))
    .map((v) => v.trim())
    .filter((v) => /^[1-9]\d*$/.test(v));
  const fallbackCountryId = optionalInt(formData.get("country_id"));
  const parsedCountryIds = Array.from(
    new Set(
      rawCountryIds.length > 0
        ? rawCountryIds.map((v) => Number(v))
        : fallbackCountryId != null
          ? [fallbackCountryId]
          : [],
    ),
  );
  const countryId = parsedCountryIds[0] ?? null;
  const countryIdsText = parsedCountryIds.length > 0 ? parsedCountryIds.join(",") : null;
  const ownerName = text(formData.get("owner_name")) || null;
  const service = text(formData.get("service")) || "New";
  const status = text(formData.get("status")) || "A";

  const candidateIds = Array.from(
    new Set(
      formData
        .getAll("candidate_ids")
        .map((v) => text(v))
        .filter((v) => /^\d+$/.test(v))
        .map((v) => Number(v)),
    ),
  );

  const descriptions = formData.getAll("line_description").map((v) => text(v));
  const quantities = formData.getAll("line_quantity").map((v) => text(v));
  const unitPrices = formData.getAll("line_unit_price").map((v) => text(v));
  const vatRates = formData.getAll("line_vat_rate").map((v) => text(v));

  const activeLines = descriptions
    .map((description, idx) => {
      const calc = calculateAgencyInvoiceLine({
        quantity: quantities[idx] ?? "",
        unitPrice: unitPrices[idx] ?? "",
        vatRate: vatRates[idx] ?? "0",
      });
      return { description, ...calc };
    })
    .filter((line) => line.description && (line.quantity > 0 || line.unitPrice > 0));

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    if (candidateIds.length > 0) {
      const validCandRes = await client.query<{ id: number }>(
        `SELECT id FROM candidates WHERE id = ANY($1::int[]) AND agencier_id = $2 AND deleted_at IS NULL`,
        [candidateIds, agencyId],
      );
      const validSet = new Set(validCandRes.rows.map((r) => Number(r.id)));
      for (const cid of candidateIds) {
        if (!validSet.has(cid)) {
          throw new Error("One or more selected candidates are outside your agency.");
        }
      }
    }

    let savedId: number;
    if (id == null) {
      const agRes = await client.query<{
        bank_account_name: string | null;
        bank_account_no: string | null;
        bank_name: string | null;
        bank_branch_name: string | null;
        bank_swift_no: string | null;
        bank_iban_no: string | null;
      }>(
        `SELECT bank_account_name, bank_account_no, bank_name, bank_branch_name, bank_swift_no, bank_iban_no
         FROM agenciers WHERE id = $1 LIMIT 1`,
        [agencyId],
      );
      const bank = agRes.rows[0];
      const inserted = await client.query<{ id: number }>(
        `INSERT INTO invoices (
           invoice_no, issue_date, agenciers_id, companier_id, owner_name, service, status, country_id, country_ids,
           bank_account_name, bank_account_no, bank_name, bank_branch_name, bank_swift_no, bank_iban_no,
           created_at, updated_at
         ) VALUES (
           $1, $2::date, $3, $4, $5, $6, $7, $8, $9,
           $10, $11, $12, $13, $14, $15,
           NOW(), NOW()
         ) RETURNING id`,
        [
          invoiceNo,
          issueDate,
          agencyId,
          companierId,
          ownerName,
          service,
          status,
          countryId,
          countryIdsText,
          bank?.bank_account_name ?? null,
          bank?.bank_account_no ?? null,
          bank?.bank_name ?? null,
          bank?.bank_branch_name ?? null,
          bank?.bank_swift_no ?? null,
          bank?.bank_iban_no ?? null,
        ],
      );
      savedId = Number(inserted.rows[0].id);
    } else {
      const updated = await client.query<{ id: number }>(
        `UPDATE invoices
         SET invoice_no = $1,
             issue_date = $2::date,
             companier_id = $3,
             owner_name = $4,
             service = $5,
             status = $6,
             country_id = $7,
             country_ids = $8,
             updated_at = NOW()
         WHERE id = $9 AND agenciers_id = $10
         RETURNING id`,
        [invoiceNo, issueDate, companierId, ownerName, service, status, countryId, countryIdsText, id, agencyId],
      );
      if ((updated.rowCount ?? 0) === 0) {
        throw new Error("You cannot edit this invoice.");
      }
      savedId = id;
      await client.query(`DELETE FROM invoice_candidates WHERE invoice_id = $1`, [savedId]);
      await client.query(`DELETE FROM invoice_lines WHERE invoice_id = $1`, [savedId]);
    }

    for (const candidateId of candidateIds) {
      await client.query(
        `INSERT INTO invoice_candidates (invoice_id, candidate_id, created_at, updated_at)
         VALUES ($1, $2, NOW(), NOW())`,
        [savedId, candidateId],
      );
    }

    const headsRes = await client.query<{ id: number; description: string | null }>(
      `SELECT id, description FROM invoice_heads`,
    );
    const headIdByDesc = new Map<string, number>();
    for (const row of headsRes.rows) {
      const key = text(row.description).toLowerCase();
      if (key && !headIdByDesc.has(key)) headIdByDesc.set(key, Number(row.id));
    }

    for (const line of activeLines) {
      const headId = headIdByDesc.get(line.description.toLowerCase()) ?? null;
      await client.query(
        `INSERT INTO invoice_lines (
           invoice_id, invoice_head_id, description, quantity, unit_price,
           sub_total_amount, vat_rate, vat_amount, total_amount,
           created_at, updated_at
         ) VALUES (
           $1, $2, $3, $4, $5,
           $6, $7, $8, $9,
           NOW(), NOW()
         )`,
        [
          savedId,
          headId,
          line.description.slice(0, 100),
          line.quantity,
          line.unitPrice,
          line.subTotal,
          line.vatRate,
          line.vatAmount,
          line.lineTotal,
        ],
      );
    }

    await client.query("COMMIT");
    await writeAudit({
      userId: user.id,
      action: id == null ? "create" : "update",
      entityType: "invoices",
      entityId: String(savedId),
      metadata: { invoiceNo, lineCount: activeLines.length, candidateCount: candidateIds.length },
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
