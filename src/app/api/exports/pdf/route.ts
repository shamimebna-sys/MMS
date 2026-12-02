import { getCurrentUser, requestIp } from "@/server/current-user";
import { loadDashboard } from "@/server/dashboard";
import { pdfBuffer, type PdfOptions, type PdfSection } from "@/server/exports";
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
import { invoiceCandidateExportLines, loadInvoiceCandidates } from "@/server/invoice-candidates";
import { licensePositionExportLines, loadLicensePositions } from "@/server/license-positions";
import { invoiceLineExportLines, loadInvoiceLines } from "@/server/invoice-lines";
import { loadTicketInvoiceLines, ticketInvoiceLineExportLines } from "@/server/ticket-invoice-lines";
import { displayValue } from "@/lib/utils";
import { getResource, readRecord } from "@/server/resources";
import { writeAudit } from "@/server/audit";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const url = new URL(request.url);
  try {
    let title = "MMS report";
    let lines: string[] = [];
    let pdfOptions: PdfOptions = {};
    if (url.searchParams.get("kind") === "pipeline") {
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
      const resource = getResource(url.searchParams.get("resource") ?? "");
      const id = Number(url.searchParams.get("id"));
      if (!resource || !Number.isInteger(id)) return new Response("Unknown record", { status: 404 });
      const row = await readRecord(resource, user, id);
      if (!row) return new Response("Not found", { status: 404 });
      title = `${resource.title} ${id}`;
      lines = resource.columns.map((column) => `${column}: ${displayValue(row[column])}`);
      const primaryRows = resource.columns.map((column) => ({ label: column, value: displayValue(row[column]) }));
      const relatedLines: string[] = [];
      if (resource.table === "invoices") {
        relatedLines.push(...invoiceLineExportLines(await loadInvoiceLines(id)));
        relatedLines.push(...invoiceCandidateExportLines(await loadInvoiceCandidates(id)));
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
        relatedLines.push(...ticketInvoiceLineExportLines(await loadTicketInvoiceLines(id)));
      }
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
    const body = await pdfBuffer(title, lines, pdfOptions);
    await writeAudit({ userId: user.id, action: "export_pdf", entityType: "reports", ip: await requestIp() });
    return new Response(new Uint8Array(body), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="mms-report.pdf"',
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return new Response("Could not build the PDF", { status: 500 });
  }
}
