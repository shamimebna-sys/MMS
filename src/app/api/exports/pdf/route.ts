import fs from "node:fs/promises";
import { getCurrentUser, requestIp } from "@/server/current-user";
import { loadDashboard } from "@/server/dashboard";
import {
  AGENCY_CANDIDATE_FIELDS,
  canAccessAgencyCandidateReport,
  parseSelectedReportFields,
} from "@/lib/agency-candidate-report";
import { loadAgencyCandidateListReport } from "@/server/agency-candidate-report";
import { canAccessAgentCandidatePdf } from "@/lib/candidate-agent-scope";
import { loadAgentCandidateListReport } from "@/server/agent-candidate-report";
import { loadCandidateCvData } from "@/server/candidate-cv";
import { loadExamResultsPage } from "@/server/exam-results";
import { candidateCvPdfBuffer, examResultSheetPdfBuffer, pdfBuffer, receiptVoucherPdfBuffer, ticketInvoicePdfBuffer, type PdfOptions, type PdfSection } from "@/server/exports";
import { amountToWords } from "@/lib/amount-words";
import { canOperateTicketInvoiceMoneyReceipt } from "@/lib/ticket-invoice-money-receipts";
import { canOperateMoneyReceipt } from "@/lib/money-receipts";
import { legacyStorageUrl, normalizeMediaPath } from "@/lib/media";
import { resolveLocalDiskMedia } from "@/server/local-media";
import { announcementClassGroupExportLines, loadAnnouncementClassGroups } from "@/server/announcement-class-groups";
import { experienceExportLines, loadExperiences } from "@/server/experiences";
import { educationExportLines, loadEducations } from "@/server/educations";
import { loadSkills, skillExportLines } from "@/server/skills";
import { loadTrainings, trainingExportLines } from "@/server/trainings";
import { languageExportLines, loadLanguageList } from "@/server/language-list";
import { loadThanas, thanaExportLines } from "@/server/thanas";
import { loadUnions, upazilaUnionExportLines } from "@/server/unions";
import { loadUpazilas } from "@/server/upazilas";
import { loadNotificationClassGroups, notificationClassGroupExportLines } from "@/server/notification-class-groups";
import { licensePositionExportLines, loadLicensePositions } from "@/server/license-positions";
import { loadInvoiceLines } from "@/server/invoice-lines";
import { loadTicketInvoiceLines } from "@/server/ticket-invoice-lines";
import { displayValue } from "@/lib/utils";
import { pool } from "@/lib/db";
import { getResource, readRecord } from "@/server/resources";
import { resolveStoredFile } from "@/server/uploads";
import { writeAudit } from "@/server/audit";

export const dynamic = "force-dynamic";

const LOCAL_STORED_FILE_RE = /^\/?api\/files\/([a-f0-9]{32})$/i;

async function loadImageDataUrl(rawPath: string): Promise<string | null> {
  const localStoredMatch = LOCAL_STORED_FILE_RE.exec(rawPath.trim());
  if (localStoredMatch) {
    const file = await resolveStoredFile(localStoredMatch[1]);
    if (file && (file.mimeType === "image/jpeg" || file.mimeType === "image/png")) {
      try {
        const bytes = await fs.readFile(file.absolute);
        return `data:${file.mimeType};base64,${bytes.toString("base64")}`;
      } catch {
        return null;
      }
    }
    return null;
  }
  const relative = normalizeMediaPath(rawPath).replace(/^\/+/, "");
  if (!relative || relative.includes("..") || relative.startsWith("api/")) return null;
  const local = await resolveLocalDiskMedia(relative);
  if (local && (local.mimeType === "image/jpeg" || local.mimeType === "image/png")) {
    return `data:${local.mimeType};base64,${local.bytes.toString("base64")}`;
  }
  const remote = legacyStorageUrl(relative);
  if (!remote) return null;
  try {
    const res = await fetch(remote, { redirect: "follow" });
    if (!res.ok) return null;
    const type = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (type !== "image/jpeg" && type !== "image/png") return null;
    const bytes = Buffer.from(await res.arrayBuffer());
    return `data:${type};base64,${bytes.toString("base64")}`;
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const url = new URL(request.url);
  try {
    let title = "MMS report";
    let filename = "mms-report.pdf";
    let disposition: "attachment" | "inline" = "attachment";
    let lines: string[] = [];
    let pdfOptions: PdfOptions = {};
    if (url.searchParams.get("kind") === "candidate-cv") {
      const candidateId = Number(url.searchParams.get("candidateId"));
      if (!Number.isInteger(candidateId) || candidateId <= 0) {
        return new Response("Invalid candidateId.", { status: 400 });
      }
      let cv: Awaited<ReturnType<typeof loadCandidateCvData>> = null;
      try {
        cv = await loadCandidateCvData(user, candidateId);
      } catch (error) {
        if (error instanceof Error && error.message.includes("access")) {
          return new Response("Forbidden", { status: 403 });
        }
        throw error;
      }
      if (!cv) {
        return new Response("Not found", { status: 404 });
      }
      const photoDataUrl = cv.photoPath ? await loadImageDataUrl(cv.photoPath) : null;
      const body = await candidateCvPdfBuffer(cv, photoDataUrl);
      const safeCode = cv.code.replace(/[^A-Za-z0-9_-]/g, "") || String(cv.id);
      await writeAudit({
        userId: user.id,
        action: "export_pdf",
        entityType: "candidates",
        entityId: String(cv.id),
        ip: await requestIp(),
      });
      return new Response(new Uint8Array(body), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `inline; filename="candidate-cv-${safeCode}.pdf"`,
          "Cache-Control": "no-store, no-cache, must-revalidate",
          Pragma: "no-cache",
          Expires: "0",
        },
      });
    } else if (url.searchParams.get("kind") === "exam-results") {
      const examId = Number(url.searchParams.get("examId"));
      if (!Number.isInteger(examId) || examId <= 0) {
        return new Response("Invalid examId.", { status: 400 });
      }
      let data: Awaited<ReturnType<typeof loadExamResultsPage>> = null;
      try {
        data = await loadExamResultsPage(user, examId, { all: true });
      } catch (error) {
        if (error instanceof Error && error.message.includes("access")) {
          return new Response("Forbidden", { status: 403 });
        }
        throw error;
      }
      if (!data) {
        return new Response("Not found", { status: 404 });
      }
      const body = await examResultSheetPdfBuffer(data);
      await writeAudit({
        userId: user.id,
        action: "export_pdf",
        entityType: "exam_results",
        entityId: String(examId),
        ip: await requestIp(),
      });
      return new Response(new Uint8Array(body), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `inline; filename="exam-results-${examId}.pdf"`,
          "Cache-Control": "no-store, no-cache, must-revalidate",
          Pragma: "no-cache",
          Expires: "0",
        },
      });
    } else if (url.searchParams.get("kind") === "agency-candidate-list") {
      if (!canAccessAgencyCandidateReport(user)) {
        return new Response("Forbidden", { status: 403 });
      }
      const selectedKeys = parseSelectedReportFields(url.searchParams.get("fields") ?? undefined);
      if (selectedKeys.length === 0) {
        return new Response("Select at least one field.", { status: 400 });
      }
      const { agencyId, rows } = await loadAgencyCandidateListReport(
        user,
        url.searchParams.get("agencyId") ?? undefined,
      );
      if (agencyId == null) {
        return new Response("Select an agency.", { status: 400 });
      }
      const agRes = await pool.query<{ code: string | null; name: string | null }>(
        `SELECT code, name FROM agenciers WHERE id = $1 LIMIT 1`,
        [agencyId],
      );
      const agRow = agRes.rows[0];
      const agencyLabel = agRow
        ? [agRow.code ? `(${agRow.code.trim()})` : "", (agRow.name ?? "").trim()].filter(Boolean).join(" ") ||
          `Agency #${agencyId}`
        : `Agency #${agencyId}`;
      const selectedDefs = AGENCY_CANDIDATE_FIELDS.filter((f) => selectedKeys.includes(f.key));
      title = "Agency Candidate List";
      filename = `agency-candidate-list-${agencyId}.pdf`;
      disposition = "inline";
      pdfOptions = {
        subtitle: `Agency: ${agencyLabel}`,
        badge: `${rows.length} ${rows.length === 1 ? "CANDIDATE" : "CANDIDATES"}`,
        pageOrientation: "landscape",
        pageMargins: [18, 26, 18, 36],
        sections: [
          {
            kind: "table",
            columns: ["SL.", ...selectedDefs.map((f) => f.label)],
            columnWeights: [0.42, ...selectedDefs.map((f) => f.pdfWeight)],
            noWrapColumns: [true, ...selectedDefs.map((f) => Boolean(f.pdfNoWrap))],
            rows: rows.map((row, idx) => [String(idx + 1), ...selectedDefs.map((f) => row[f.key])]),
          },
        ],
      };
    } else if (url.searchParams.get("kind") === "agent-candidate-list") {
      if (!canAccessAgentCandidatePdf(user)) {
        return new Response("Forbidden", { status: 403 });
      }
      const rawFields = url.searchParams.get("fields") ?? undefined;
      const selectedKeys = rawFields ? parseSelectedReportFields(rawFields) : [];
      const selectedDefs =
        selectedKeys.length > 0
          ? AGENCY_CANDIDATE_FIELDS.filter((f) => selectedKeys.includes(f.key))
          : [...AGENCY_CANDIDATE_FIELDS];
      const { agentId, rows } = await loadAgentCandidateListReport(
        user,
        url.searchParams.get("agentId") ?? undefined,
      );
      if (agentId == null) {
        return new Response("Select an agent.", { status: 400 });
      }
      const agRes = await pool.query<{ code: string | null; name: string | null }>(
        `SELECT code, name FROM agents WHERE id = $1 LIMIT 1`,
        [agentId],
      );
      const agRow = agRes.rows[0];
      const agentLabel = agRow
        ? [agRow.code ? `(${agRow.code.trim()})` : "", (agRow.name ?? "").trim()].filter(Boolean).join(" ") ||
          `Agent #${agentId}`
        : `Agent #${agentId}`;
      title = "Agent Candidate List";
      filename = `agent-candidate-list-${agentId}.pdf`;
      disposition = "inline";
      pdfOptions = {
        subtitle: `Agent: ${agentLabel}`,
        badge: `${rows.length} ${rows.length === 1 ? "CANDIDATE" : "CANDIDATES"}`,
        pageOrientation: "landscape",
        pageMargins: [18, 26, 18, 36],
        sections: [
          {
            kind: "table",
            columns: ["SL.", ...selectedDefs.map((f) => f.label)],
            columnWeights: [0.42, ...selectedDefs.map((f) => f.pdfWeight)],
            noWrapColumns: [true, ...selectedDefs.map((f) => Boolean(f.pdfNoWrap))],
            rows: rows.map((row, idx) => [String(idx + 1), ...selectedDefs.map((f) => row[f.key])]),
          },
        ],
      };
    } else if (url.searchParams.get("kind") === "pipeline") {
      const data = await loadDashboard(user);
      title = "Pipeline summary";
      lines = [
        `Registration: ${data.pipeline.registration}`,
        `Profile / CV file present: ${data.pipeline.profileCv}`,
        `Group assigned: ${data.pipeline.grouped}`,
        `Selection rows: ${data.pipeline.selection}`,
        `Labour contracts: ${data.pipeline.labour}`,
        `Police clearances: ${data.pipeline.police}`,
        `Medicals: ${data.pipeline.medical}`,
        `Visas: ${data.pipeline.visa}`,
        `Manpower training: ${data.pipeline.manpower}`,
        `Flights: ${data.pipeline.flight}`,
        `Exam results (not an interview flag): ${data.pipeline.exams}`,
        ...data.money.map((row) => `Payments ${row.type || "(blank)"}: ${row.total}`),
      ];
      const stageRows = [
        ["Registration", String(data.pipeline.registration)],
        ["Profile / CV file present", String(data.pipeline.profileCv)],
        ["Group assigned", String(data.pipeline.grouped)],
        ["Selection rows", String(data.pipeline.selection)],
        ["Labour contracts", String(data.pipeline.labour)],
        ["Police clearances", String(data.pipeline.police)],
        ["Medicals", String(data.pipeline.medical)],
        ["Visas", String(data.pipeline.visa)],
        ["Manpower training", String(data.pipeline.manpower)],
        ["Flights", String(data.pipeline.flight)],
        ["Exam results (not an interview flag)", String(data.pipeline.exams)],
      ];
      const sections: PdfSection[] = [
        { kind: "table", title: "Pipeline Stages", columns: ["Stage", "Count"], rows: stageRows },
        ...(data.money.length > 0
          ? [
              {
                kind: "table" as const,
                title: "Payments Summary",
                columns: ["Payment Type", "Total"],
                rows: data.money.map((row) => [row.type || "(blank)", String(row.total)]),
              },
            ]
          : []),
      ];
      pdfOptions = {
        subtitle: "Operations Pipeline & Payment Summary",
        badge: `${stageRows.length + data.money.length} METRICS`,
        sections,
      };
    } else {
      const resourceParam = url.searchParams.get("resource") ?? "";
      const id = Number(url.searchParams.get("id"));
      if ((resourceParam === "ticket_invoice_money_receipts" || resourceParam === "ticket-invoice-money-receipts") && Number.isInteger(id) && id > 0) {
        if (!canOperateTicketInvoiceMoneyReceipt(user, "read")) return new Response("Not found", { status: 404 });
        const rRes = await pool.query(
          `SELECT r.*,
                  to_char(r.receipt_date, 'Mon DD, YYYY') AS receipt_date_fmt,
                  t.invoice_no AS invoice_no,
                  COALESCE(t.currency, 'EURO') AS currency,
                  tc.name AS tc_name, tc.address AS tc_address, tc.mobile AS tc_mobile, tc.email AS tc_email,
                  tc.logo AS tc_logo, tc.signature AS tc_signature
           FROM ticket_invoice_money_receipts r
           LEFT JOIN ticket_invoices t ON t.id = r.ticket_invoice_id
           LEFT JOIN ticket_companies tc ON tc.id = COALESCE(t.ticket_company_id, 1)
           WHERE r.id = $1
           LIMIT 1`,
          [id],
        );
        const rec = rRes.rows[0] as Record<string, unknown> | undefined;
        if (!rec) return new Response("Not found", { status: 404 });
        const val = (v: unknown) => (v == null ? "" : String(v).trim());
        const amountNum = Number(rec.amount ?? 0);
        const safeAmt = Number.isFinite(amountNum) ? amountNum : 0;
        const currency = val(rec.currency).toUpperCase() || "EURO";
        const isTaka = currency === "TAKA" || currency === "BDT" || currency === "TK";
        const sym = isTaka ? "৳" : "€";
        const receiptNo = val(rec.receipt_no) || String(id);
        const safeNo = receiptNo.replace(/[^A-Za-z0-9_-]/g, "") || String(id);
        const [logoDataUrl, signatureDataUrl] = await Promise.all([
          loadImageDataUrl(val(rec.tc_logo)),
          loadImageDataUrl(val(rec.tc_signature)),
        ]);
        const body = await receiptVoucherPdfBuffer({
          companyName: val(rec.tc_name) || "E & A AIR INTERNATIONAL",
          companyAddress: val(rec.tc_address) || "UTTRA DHAKA",
          companyMobile: val(rec.tc_mobile) || "01711606564",
          companyEmail: val(rec.tc_email) || "euromail1992@gmail.com",
          logoDataUrl,
          signatureDataUrl,
          invoiceNo: val(rec.invoice_no) || val(rec.ticket_invoice_id) || "—",
          receiptNo,
          receivedFrom: val(rec.received_from),
          amountFormatted: `${sym}${safeAmt.toFixed(2)}`,
          amountWords: amountToWords(safeAmt, isTaka ? "Taka" : "Euro", isTaka ? "Paisa" : "Cents"),
          paymentMethod: val(rec.payment_method) || "Cash",
          transactionNo: val(rec.transaction_no),
          receivedFor: val(rec.received_for) || "Air Ticket",
          receiptDate: val(rec.receipt_date_fmt),
          recipient: val(rec.recipient),
        });
        await writeAudit({ userId: user.id, action: "export_pdf", entityType: "reports", ip: await requestIp() });
        return new Response(new Uint8Array(body), {
          headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition": `attachment; filename="Receipt-${safeNo}.pdf"`,
            "Cache-Control": "no-store, no-cache, must-revalidate",
            Pragma: "no-cache",
            Expires: "0",
          },
        });
      }
      if ((resourceParam === "invoice_money_receipts" || resourceParam === "invoice-money-receipts") && Number.isInteger(id) && id > 0) {
        if (!canOperateMoneyReceipt(user, "read")) return new Response("Not found", { status: 404 });
        const rRes = await pool.query(
          `SELECT r.*,
                  to_char(r.receipt_date, 'Mon DD, YYYY') AS receipt_date_fmt,
                  i.invoice_no AS invoice_no,
                  i.service AS invoice_service,
                  a.name AS ag_name, a.address AS ag_address, a.mobile AS ag_mobile, a.email AS ag_email,
                  a.logo AS ag_logo, a.signature AS ag_signature
           FROM invoice_money_receipts r
           LEFT JOIN invoices i ON i.id = r.invoice_id
           LEFT JOIN agenciers a ON a.id = i.agenciers_id
           WHERE r.id = $1
           LIMIT 1`,
          [id],
        );
        const rec = rRes.rows[0] as Record<string, unknown> | undefined;
        if (!rec) return new Response("Not found", { status: 404 });
        const val = (v: unknown) => (v == null ? "" : String(v).trim());
        const amountNum = Number(rec.amount ?? 0);
        const safeAmt = Number.isFinite(amountNum) ? amountNum : 0;
        const receiptNo = val(rec.receipt_no) || String(id);
        const safeNo = receiptNo.replace(/[^A-Za-z0-9_-]/g, "") || String(id);
        const [logoDataUrl, signatureDataUrl] = await Promise.all([
          loadImageDataUrl(val(rec.ag_logo)),
          loadImageDataUrl(val(rec.ag_signature)),
        ]);
        const body = await receiptVoucherPdfBuffer({
          companyName: val(rec.ag_name) || "Hopline ERP",
          companyAddress: val(rec.ag_address),
          companyMobile: val(rec.ag_mobile),
          companyEmail: val(rec.ag_email),
          logoDataUrl,
          signatureDataUrl,
          invoiceNo: val(rec.invoice_no) || val(rec.invoice_id) || "—",
          receiptNo,
          receivedFrom: val(rec.received_from),
          amountFormatted: `€${safeAmt.toFixed(2)}`,
          amountWords: amountToWords(safeAmt, "Euro", "Cents"),
          paymentMethod: val(rec.payment_method) || "Cash",
          transactionNo: val(rec.transaction_no),
          receivedFor: val(rec.received_for) || val(rec.invoice_service) || "Service",
          receiptDate: val(rec.receipt_date_fmt),
          recipient: val(rec.recipient),
        });
        await writeAudit({ userId: user.id, action: "export_pdf", entityType: "reports", ip: await requestIp() });
        return new Response(new Uint8Array(body), {
          headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition": `attachment; filename="Receipt-${safeNo}.pdf"`,
            "Cache-Control": "no-store, no-cache, must-revalidate",
            Pragma: "no-cache",
            Expires: "0",
          },
        });
      }
      const resource = getResource(resourceParam);
      if (!resource || !Number.isInteger(id)) return new Response("Unknown record", { status: 404 });
      const row = await readRecord(resource, user, id);
      if (!row) return new Response("Not found", { status: 404 });
      title = `${resource.title} ${id}`;
      lines = resource.columns.map((column) => `${column}: ${displayValue(row[column])}`);
      const primaryRows = resource.columns.map((column) => ({ label: column, value: displayValue(row[column]) }));
      const relatedLines: string[] = [];
      if (resource.table === "invoices") {
        const invLines = await loadInvoiceLines(id);
        const invRes = await pool.query(
          `SELECT i.*,
                  to_char(i.issue_date, 'YYYY-MM-DD') AS issue_date_fmt,
                  a.name AS ag_name, a.address AS ag_address, a.mobile AS ag_mobile, a.email AS ag_email,
                  a.logo AS ag_logo, a.signature AS ag_signature,
                  a.bank_account_name AS ag_bank_account_name, a.bank_account_no AS ag_bank_account_no,
                  a.bank_name AS ag_bank_name, a.bank_branch_name AS ag_bank_branch_name,
                  a.bank_swift_no AS ag_bank_swift_no, a.bank_iban_no AS ag_bank_iban_no,
                  c.code AS comp_code, c.name AS comp_name, c.address AS comp_address,
                  c.mobile AS comp_mobile, c.email AS comp_email
           FROM invoices i
           LEFT JOIN agenciers a ON a.id = i.agenciers_id
           LEFT JOIN companiers c ON c.id = i.companier_id
           WHERE i.id = $1
           LIMIT 1`,
          [id],
        );
        const inv = invRes.rows[0] as Record<string, unknown> | undefined;
        const val = (v: unknown) => (v == null ? "" : String(v).trim());
        const fmtMoney = (v: unknown) => {
          const n = Number(v ?? 0);
          return (Number.isFinite(n) ? n : 0).toFixed(2);
        };
        const invoiceNo = val(inv?.invoice_no) || String(id);
        const safeNo = invoiceNo.replace(/[^A-Za-z0-9_-]/g, "");
        filename = `Invoice-${safeNo || id}.pdf`;
        const subtotalNum = invLines.reduce((sum, l) => sum + (Number(l.subTotal || 0) || 0), 0);
        const taxNum = invLines.reduce((sum, l) => sum + (Number(l.vatAmount || 0) || 0), 0);
        const totalNum = invLines.reduce((sum, l) => sum + (Number(l.total || 0) || 0), 0);
        const firstVatRate = invLines.find((l) => Number(l.vatRate || 0) > 0)?.vatRate ?? "0";
        const [logoDataUrl, signatureDataUrl] = await Promise.all([
          loadImageDataUrl(val(inv?.ag_logo)),
          loadImageDataUrl(val(inv?.ag_signature)),
        ]);
        const body = await ticketInvoicePdfBuffer({
          companyName: val(inv?.ag_name) || "Hopline ERP",
          companyAddress: val(inv?.ag_address),
          companyMobile: val(inv?.ag_mobile),
          companyEmail: val(inv?.ag_email),
          logoDataUrl,
          signatureDataUrl,
          invoiceNo,
          invoiceDate: val(inv?.issue_date_fmt),
          customerId: val(inv?.comp_code),
          terms: val(inv?.service),
          billToName: val(inv?.comp_name) || val(inv?.owner_name) || "—",
          billToAddress: val(inv?.comp_address),
          billToMobile: val(inv?.comp_mobile),
          billToEmail: val(inv?.comp_email),
          route: "",
          airline: "",
          pnr: "",
          flightDate: "",
          flightTime: "",
          currency: "EURO",
          currencySymbol: "€",
          lines: invLines.map((line, index) => ({
            sl: index + 1,
            description: line.description || val(inv?.service) || "Service",
            qty: line.quantity || "1",
            unitPrice: fmtMoney(line.unitPrice),
            amount: fmtMoney(line.total || line.subTotal),
          })),
          subtotal: fmtMoney(subtotalNum || totalNum),
          taxRate: fmtMoney(firstVatRate),
          taxAmount: fmtMoney(taxNum),
          total: fmtMoney(totalNum || subtotalNum + taxNum),
          bank1: {
            accountNo: val(inv?.bank_account_no) || val(inv?.ag_bank_account_no),
            accountName: val(inv?.bank_account_name) || val(inv?.ag_bank_account_name),
            branchName: val(inv?.bank_branch_name) || val(inv?.ag_bank_branch_name),
            bankName: val(inv?.bank_name) || val(inv?.ag_bank_name),
            swiftNo: val(inv?.bank_swift_no) || val(inv?.ag_bank_swift_no),
            ibanNo: val(inv?.bank_iban_no) || val(inv?.ag_bank_iban_no),
          },
          bank2: {
            accountNo: "",
            accountName: "",
            branchName: "",
            bankName: "",
            swiftNo: "",
            ibanNo: "",
          },
        });
        await writeAudit({ userId: user.id, action: "export_pdf", entityType: "reports", ip: await requestIp() });
        return new Response(new Uint8Array(body), {
          headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition": `attachment; filename="${filename.replace(/["\r\n]/g, "")}"`,
            "Cache-Control": "no-store, no-cache, must-revalidate",
            Pragma: "no-cache",
            Expires: "0",
          },
        });
      }
      if (resource.table === "licenses") {
        relatedLines.push(...licensePositionExportLines(await loadLicensePositions(id)));
      }
      if (resource.table === "announcements") {
        relatedLines.push(...announcementClassGroupExportLines(await loadAnnouncementClassGroups(id)));
      }
      if (resource.table === "notifications") {
        relatedLines.push(...notificationClassGroupExportLines(await loadNotificationClassGroups(id)));
      }
      if (resource.table === "users") {
        relatedLines.push(...experienceExportLines(await loadExperiences(id)));
        relatedLines.push(...educationExportLines(await loadEducations(id)));
        relatedLines.push(...skillExportLines(await loadSkills(id)));
        relatedLines.push(...trainingExportLines(await loadTrainings(id)));
        relatedLines.push(...languageExportLines(await loadLanguageList(id)));
      }
      if (resource.table === "districts") {
        relatedLines.push(...thanaExportLines(await loadThanas(id)));
        const upazilas = await loadUpazilas(id);
        relatedLines.push(...upazilaUnionExportLines(upazilas, await loadUnions(upazilas.map((row) => row.id))));
      }
      if (resource.table === "ticket_invoices") {
        const tiLines = await loadTicketInvoiceLines(id);
        const tiRes = await pool.query(
          `SELECT t.*,
                  to_char(t.invoice_date, 'YYYY-MM-DD') AS invoice_date_fmt,
                  to_char(t.flight_date, 'YYYY-MM-DD') AS flight_date_fmt,
                  tc.name AS tc_name, tc.address AS tc_address, tc.mobile AS tc_mobile, tc.email AS tc_email,
                  tc.logo AS tc_logo, tc.signature AS tc_signature,
                  tc.bank_account_name_1 AS tc_bank_account_name_1, tc.bank_account_no_1 AS tc_bank_account_no_1,
                  tc.bank_name_1 AS tc_bank_name_1, tc.bank_branch_name_1 AS tc_bank_branch_name_1,
                  tc.bank_swift_no_1 AS tc_bank_swift_no_1, tc.bank_iban_no_1 AS tc_bank_iban_no_1,
                  tc.bank_account_name_2 AS tc_bank_account_name_2, tc.bank_account_no_2 AS tc_bank_account_no_2,
                  tc.bank_name_2 AS tc_bank_name_2, tc.bank_branch_name_2 AS tc_bank_branch_name_2,
                  tc.bank_swift_no_2 AS tc_bank_swift_no_2, tc.bank_iban_no_2 AS tc_bank_iban_no_2
           FROM ticket_invoices t
           LEFT JOIN ticket_companies tc ON tc.id = COALESCE(t.ticket_company_id, 1)
           WHERE t.id = $1
           LIMIT 1`,
          [id],
        );
        const inv = tiRes.rows[0] as Record<string, unknown> | undefined;
        const val = (v: unknown) => (v == null ? "" : String(v).trim());
        const fmtMoney = (v: unknown) => {
          const n = Number(v ?? 0);
          return (Number.isFinite(n) ? n : 0).toFixed(2);
        };
        const invoiceNo = val(inv?.invoice_no) || String(id);
        const safeNo = invoiceNo.replace(/[^A-Za-z0-9_-]/g, "");
        filename = `Invoice-${safeNo || id}.pdf`;
        const currency = val(inv?.currency).toUpperCase() || "EURO";
        const sym = currency === "TAKA" || currency === "BDT" || currency === "TK" ? "৳" : currency === "USD" ? "$" : "€";
        const routeStr = [val(inv?.route_from), val(inv?.route_to)].filter(Boolean).join("-");
        const activeLines = tiLines.filter(
          (line) => line.name || line.candidateId || Number(line.quantity || 0) > 0 || Number(line.total || 0) > 0,
        );
        const [logoDataUrl, signatureDataUrl] = await Promise.all([
          loadImageDataUrl(val(inv?.tc_logo)),
          loadImageDataUrl(val(inv?.tc_signature)),
        ]);
        const body = await ticketInvoicePdfBuffer({
          companyName: val(inv?.tc_name) || "E & A AIR INTERNATIONAL",
          companyAddress: val(inv?.tc_address) || "UTTRA DHAKA",
          companyMobile: val(inv?.tc_mobile) || "01711606564",
          companyEmail: val(inv?.tc_email) || "euromail1992@gmail.com",
          logoDataUrl,
          signatureDataUrl,
          invoiceNo,
          invoiceDate: val(inv?.invoice_date_fmt),
          customerId: val(inv?.bill_to_code),
          terms: val(inv?.bill_to_terms),
          billToName: val(inv?.bill_to_name),
          billToAddress: val(inv?.bill_to_address),
          billToMobile: val(inv?.bill_to_mobile),
          billToEmail: val(inv?.bill_to_email),
          route: routeStr,
          airline: val(inv?.airline),
          pnr: val(inv?.ticket_no),
          flightDate: val(inv?.flight_date_fmt),
          flightTime: val(inv?.flight_time),
          currency,
          currencySymbol: sym,
          lines: activeLines.map((line, index) => ({
            sl: index + 1,
            description: [line.name, line.passportNo ? `(${line.passportNo})` : ""].filter(Boolean).join(" ") || "Air Ticket",
            qty: line.quantity || "1",
            unitPrice: fmtMoney(line.unitPrice),
            amount: fmtMoney(line.total),
          })),
          subtotal: fmtMoney(inv?.subtotal),
          taxRate: fmtMoney(inv?.tax_rate),
          taxAmount: fmtMoney(inv?.tax_amount),
          total: fmtMoney(inv?.total),
          bank1: {
            accountNo: val(inv?.bank_account_no_1) || val(inv?.tc_bank_account_no_1) || "2079189150001",
            accountName: val(inv?.bank_account_name_1) || val(inv?.tc_bank_account_name_1) || "E AND A AIR INTERNATIONAL",
            branchName: val(inv?.bank_branch_name_1) || val(inv?.tc_bank_branch_name_1) || "NOWAPARA",
            bankName: val(inv?.bank_name_1) || val(inv?.tc_bank_name_1) || "BRAC BANK LTD",
            swiftNo: val(inv?.bank_swift_no_1) || val(inv?.tc_bank_swift_no_1) || "BRAKBDDH",
            ibanNo: val(inv?.bank_iban_no_1) || val(inv?.tc_bank_iban_no_1) || "060411639 (Routing number)",
          },
          bank2: {
            accountNo: val(inv?.bank_account_no_2) || val(inv?.tc_bank_account_no_2) || "1301000650319",
            accountName: val(inv?.bank_account_name_2) || val(inv?.tc_bank_account_name_2) || "E&A AIR INTERNATIONAL",
            branchName: val(inv?.bank_branch_name_2) || val(inv?.tc_bank_branch_name_2) || "KHULNA",
            bankName: val(inv?.bank_name_2) || val(inv?.tc_bank_name_2) || "MUTUAL TRUST BANK PLC",
            swiftNo: val(inv?.bank_swift_no_2) || val(inv?.tc_bank_swift_no_2) || "MTBLBDDHTSM",
            ibanNo: val(inv?.bank_iban_no_2) || val(inv?.tc_bank_iban_no_2),
          },
        });
        await writeAudit({ userId: user.id, action: "export_pdf", entityType: "reports", ip: await requestIp() });
        return new Response(new Uint8Array(body), {
          headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition": `attachment; filename="${filename.replace(/["\r\n]/g, "")}"`,
            "Cache-Control": "no-store, no-cache, must-revalidate",
            Pragma: "no-cache",
            Expires: "0",
          },
        });
      } else {
        filename = `${resource.slug}-${id}.pdf`;
        lines = [...lines, ...relatedLines];
        const sections: PdfSection[] = [{ kind: "kv", title: "Record Details", rows: primaryRows }];
        if (relatedLines.length > 0) {
          sections.push({
            kind: "table",
            title: "Related Items",
            columns: ["Item", "Details"],
            rows: relatedLines.map((entry) => {
              const colon = entry.indexOf(":");
              return colon > 0 ? [entry.slice(0, colon).trim(), entry.slice(colon + 1).trim()] : ["Detail", entry.trim()];
            }),
          });
        }
        pdfOptions = {
          subtitle: `${resource.title} Record Export`,
          badge: `ID #${id}`,
          sections,
        };
      }
    }
    const body = await pdfBuffer(title, lines, pdfOptions);
    await writeAudit({ userId: user.id, action: "export_pdf", entityType: "reports", ip: await requestIp() });
    return new Response(new Uint8Array(body), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${disposition}; filename="${filename.replace(/["\r\n]/g, "")}"`,
        "Cache-Control": "no-store, no-cache, must-revalidate",
        Pragma: "no-cache",
        Expires: "0",
      },
    });
  } catch {
    return new Response("Could not build the PDF", { status: 500 });
  }
}
