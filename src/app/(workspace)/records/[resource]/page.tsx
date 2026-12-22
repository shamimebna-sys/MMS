import { Plus, Search } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { canOperateArc } from "@/lib/arc-records";
import { canOperateMoneyReceipt } from "@/lib/money-receipts";
import { canOperateSubAgentPaymentRequest } from "@/lib/sub-agent-payment-requests";
import { canOperateClassSchedule } from "@/lib/class-schedules";
import { canOperateEuroToBdtRate } from "@/lib/euro-to-bdt-rates";
import { canOperateCurrency } from "@/lib/currencies";
import { canOperateTicketInvoiceMoneyReceipt } from "@/lib/ticket-invoice-money-receipts";
import { canAccessAgentCandidatePdf, canViewAgentWiseCandidates, resolveEffectiveAgentFilter } from "@/lib/candidate-agent-scope";
import { canManageNotificationChannels } from "@/lib/notification-channels";
import { canBrowseTable, canMutateTable, hasFullAccess, hasGrant } from "@/lib/auth/permissions";
import { pool } from "@/lib/db";
import { BreadTable } from "@/components/records/bread-table";
import { RecordComposer } from "@/components/records/record-composer";
import { ListingPager, ListingShell, savedNotice, StatusPill } from "@/components/records/listing-frame";
import { addLabel, columnHeading, isStatusColumn, listingDescription } from "@/components/records/listing";
import { CandidateFile } from "@/components/records/candidate-file";
import { CandidateBoard } from "@/components/records/candidate-board";
import { ExamResultsView } from "@/components/records/exam-results-view";
import { NotificationChannelsPanel } from "@/components/records/notification-channels-panel";
import type { PaymentApprovalDetails } from "@/components/records/payment-approval-button";
import { RowActions } from "@/components/records/row-actions";
import { displayValue } from "@/lib/utils";
import { breadPageSize, listBread } from "@/server/browse";
import { listCandidateBoard } from "@/server/candidate-board";
import { loadExamResultsPage } from "@/server/exam-results";
import { CANDIDATE_STEP_BY_SLUG, loadCandidateFile } from "@/server/candidate-file";
import { requireUser } from "@/server/current-user";
import {
  loadEffectiveEmailConfig,
  loadEffectiveSmsConfig,
  loadRecentNotificationDeliveries,
  toMaskedEmailConfig,
  toMaskedSmsConfig,
} from "@/server/notification-config";
import { listRecords, PAGE_SIZE, resolveResource } from "@/server/resources";
import { queueExportAction } from "@/app/(workspace)/records/actions";

export const dynamic = "force-dynamic";

const LIST_QUERY = ["q", "page", "size", "field", "group", "class_group_id", "agent", "agent_id", "agency", "company", "position", "status", "candidate", "exam"] as const;

function closeHref(slug: string, query: Record<string, string | undefined>): string {
  const params = new URLSearchParams();
  for (const key of LIST_QUERY) {
    const value = query[key];
    if (!value) continue;
    if (key === "page" && value === "1") continue;
    if (key === "size" && value === "10") continue;
    params.set(key, value);
  }
  const text = params.toString();
  return text ? `/records/${slug}?${text}` : `/records/${slug}`;
}

function formOverlay(
  slug: string,
  query: { create?: string; edit?: string; error?: string; invoice?: string; ticket_invoice?: string; candidate?: string; company?: string; idempotency_key?: string },
  href: string,
) {
  if (query.create === "1") {
    return (
      <RecordComposer
        slug={slug}
        mode="add"
        invoice={query.invoice}
        ticketInvoice={query.ticket_invoice}
        candidate={query.candidate}
        companier={query.company}
        idempotencyKey={query.idempotency_key}
        error={query.error}
        closeHref={href}
      />
    );
  }
  if (query.edit && /^\d+$/.test(query.edit)) {
    return <RecordComposer slug={slug} mode="edit" id={Number(query.edit)} error={query.error} closeHref={href} />;
  }
  return null;
}

export default async function ResourceListPage({
  params,
  searchParams,
}: {
  params: Promise<{ resource: string }>;
  searchParams: Promise<{ q?: string; page?: string; size?: string; field?: string; group?: string; class_group_id?: string; agent?: string; agent_id?: string; agency?: string; company?: string; position?: string; status?: string; candidate?: string; exam?: string; create?: string; edit?: string; error?: string; saved?: string; invoice?: string; ticket_invoice?: string; idempotency_key?: string; add_license?: string; edit_license?: string }>;
}) {
  const { resource: slug } = await params;
  const query = await searchParams;
  const resource = resolveResource(slug);
  const user = await requireUser();
  if (resource?.slug === "candidates") {
    const canSwitchAgents = canViewAgentWiseCandidates(user);
    const filters = {
      q: query.q ?? "",
      field: query.field ?? "name",
      group: query.group || query.class_group_id || "",
      agent: resolveEffectiveAgentFilter(user, query.agent || query.agent_id || ""),
      agency: query.agency ?? "",
      company: query.company ?? "",
      position: query.position ?? "",
      status: query.status ?? "",
      page: Number(query.page ?? "1"),
    };
    let board: Awaited<ReturnType<typeof listCandidateBoard>> | null = null;
    let denied = false;
    try {
      board = await listCandidateBoard(user, filters);
    } catch (error) {
      if (!(error instanceof Error) || !error.message.includes("access")) throw error;
      denied = true;
    }
    if (denied || !board) {
      return (
        <section className="rounded-lg border border-border bg-card p-6">
          <h1 className="text-2xl font-semibold">Candidates</h1>
          <p className="mt-2 text-sm text-muted">You do not have access to this module.</p>
        </section>
      );
    }
    return (
      <>
        <CandidateBoard
          rows={board.rows}
          total={board.total}
          page={board.page}
          filters={filters}
          canCreate={canMutateTable(user, resource.table, "add")}
          canEdit={canMutateTable(user, resource.table, "edit")}
          canDelete={canMutateTable(user, resource.table, "delete")}
          options={board.options}
          activeGroupLabel={board.activeGroupLabel}
          showGroupAndAgent={user.roleName !== "Agency" && user.roleName !== "Agencier"}
          canSwitchAgents={canSwitchAgents}
          canViewOwnAgentPdf={canAccessAgentCandidatePdf(user)}
          pendingCount={board.pendingCount}
          saved={query.saved}
        />
        {formOverlay("candidates", query, closeHref("candidates", query))}
      </>
    );
  }
  const candidate = /^\d+$/.test(query.candidate ?? "") ? query.candidate ?? "" : "";
  const exam = /^\d+$/.test(query.exam ?? "") ? query.exam ?? "" : "";
  const agent = /^\d+$/.test(query.agent ?? "") ? query.agent ?? "" : "";
  const company = /^\d+$/.test(query.company ?? "") ? query.company ?? "" : "";
  if ((slug === "exam-results" || slug === "exam_results") && exam) {
    let examResultsData: Awaited<ReturnType<typeof loadExamResultsPage>> = null;
    let examDenied = false;
    try {
      examResultsData = await loadExamResultsPage(user, Number(exam), {
        q: query.q ?? "",
        page: Number(query.page ?? "1"),
        size: breadPageSize(query.size),
      });
    } catch (error) {
      if (!(error instanceof Error) || !error.message.includes("access")) throw error;
      examDenied = true;
    }
    if (examDenied) {
      return (
        <section className="rounded-lg border border-border bg-card p-6">
          <h1 className="text-2xl font-semibold">Exam Results</h1>
          <p className="mt-2 text-sm text-muted">You do not have access to this module.</p>
        </section>
      );
    }
    if (!examResultsData) notFound();
    return <ExamResultsView data={examResultsData} q={query.q ?? ""} />;
  }
  let bread: Awaited<ReturnType<typeof listBread>> = null;
  let denied = false;
  try {
    bread = await listBread(
      user,
      slug,
      query.q ?? "",
      Number(query.page ?? "1"),
      candidate ? Number(candidate) : null,
      breadPageSize(query.size),
      exam ? Number(exam) : null,
      agent ? Number(agent) : null,
      company ? Number(company) : null,
    );
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes("access")) throw error;
    denied = true;
  }
  if (denied) {
    if (slug === "settings" && canManageNotificationChannels(user)) {
      const [emailCfg, smsCfg, logs] = await Promise.all([
        loadEffectiveEmailConfig(),
        loadEffectiveSmsConfig(),
        loadRecentNotificationDeliveries(20),
      ]);
      return (
        <section className="record-canvas">
          <header className="record-header">
            <div className="min-w-0">
              <p className="record-kicker">Administrative</p>
              <h1 className="record-title">Settings</h1>
              <p className="record-lead">Configure Email &amp; SMS API credentials, send test notifications, and inspect delivery logs.</p>
            </div>
          </header>
          <NotificationChannelsPanel
            initialEmail={toMaskedEmailConfig(emailCfg)}
            initialSms={toMaskedSmsConfig(smsCfg)}
            initialLogs={logs}
          />
        </section>
      );
    }
    return (
      <section className="rounded-lg border border-border bg-card p-6">
        <h1 className="text-2xl font-semibold">{resource?.title ?? slug}</h1>
        <p className="mt-2 text-sm text-muted">You do not have access to this module.</p>
      </section>
    );
  }
  if (bread) {
    const receiptByInvoice = new Map<number, number>();
    if (bread.table === "invoices" && bread.rows.length) {
      const receipts = await pool.query(
        `SELECT DISTINCT ON (invoice_id) invoice_id, id
         FROM invoice_money_receipts
         WHERE invoice_id = ANY($1::int[])
         ORDER BY invoice_id, id DESC`,
        [bread.rows.map((row) => row.id)],
      );
      for (const row of receipts.rows as Array<{ invoice_id: number; id: number }>) {
        receiptByInvoice.set(Number(row.invoice_id), Number(row.id));
      }
    }
    const ticketReceiptByInvoice = new Map<number, number>();
    if (bread.table === "ticket_invoices" && bread.rows.length) {
      const receipts = await pool.query(
        `SELECT DISTINCT ON (ticket_invoice_id) ticket_invoice_id, id
         FROM ticket_invoice_money_receipts
         WHERE ticket_invoice_id = ANY($1::int[])
         ORDER BY ticket_invoice_id, id DESC`,
        [bread.rows.map((row) => row.id)],
      );
      for (const row of receipts.rows as Array<{ ticket_invoice_id: number; id: number }>) {
        ticketReceiptByInvoice.set(Number(row.ticket_invoice_id), Number(row.id));
      }
    }
    const notificationRedirectById = new Map<number, string>();
    if (bread.table === "notifications" && bread.rows.length) {
      const notesRes = await pool.query<{ id: number; redirect_url: string | null }>(
        `SELECT id, redirect_url FROM notifications WHERE id = ANY($1::int[])`,
        [bread.rows.map((row) => row.id)],
      );
      for (const noteRow of notesRes.rows) {
        const url = (noteRow.redirect_url ?? "").trim();
        if (url.startsWith("/records/")) {
          notificationRedirectById.set(Number(noteRow.id), url);
        }
      }
    }
    const paymentDetailsById: Record<number, PaymentApprovalDetails> = {};
    if (bread.table === "payments" && bread.rows.length) {
      const payRes = await pool.query<{
        id: number;
        invoice_no: string | null;
        party_label: string | null;
        amount: string | null;
        currency_id: number | null;
        currency_label: string | null;
        payment_method: string | null;
        payment_date: string | null;
        payment_time: string | null;
        acc_no: string | null;
        account_name: string | null;
        bank_name: string | null;
        trx_no: string | null;
        payment_receiver: string | null;
        payment_received_location: string | null;
        cheque_file_path: string | null;
        description: string | null;
        exchange_rate: string | null;
      }>(
        `SELECT p.id,
                COALESCE(p.invoice_no, '') AS invoice_no,
                COALESCE(
                  NULLIF(CONCAT_WS(' ', NULLIF(btrim(sa.code), ''), NULLIF(btrim(sa.name), '')), ''),
                  NULLIF(CONCAT_WS(' ', NULLIF(btrim(ag.code), ''), NULLIF(btrim(ag.name), '')), ''),
                  ''
                ) AS party_label,
                COALESCE(p.amount, 0)::text AS amount,
                p.currency_id,
                COALESCE(NULLIF(btrim(c.short_name), ''), CASE WHEN p.currency_id = 1 THEN 'TAKA' ELSE 'Euro' END) AS currency_label,
                btrim(COALESCE(p.payment_method, '')) AS payment_method,
                COALESCE(to_char(p.payment_date, 'YYYY-MM-DD'), '') AS payment_date,
                COALESCE(p.payment_time, '') AS payment_time,
                COALESCE(p.acc_no, '') AS acc_no,
                COALESCE(p.account_name, '') AS account_name,
                COALESCE(p.bank_name, '') AS bank_name,
                COALESCE(p.trx_no, '') AS trx_no,
                COALESCE(p.payment_receiver, '') AS payment_receiver,
                COALESCE(p.payment_received_location, '') AS payment_received_location,
                COALESCE(p.cheque_file_path, '') AS cheque_file_path,
                COALESCE(p.description, '') AS description,
                COALESCE(p.exchange_rate::text, '') AS exchange_rate
         FROM payments p
         LEFT JOIN currencies c ON c.id = p.currency_id
         LEFT JOIN sub_agents sa ON sa.id = p.sub_agent_id
         LEFT JOIN agents ag ON ag.id = p.agent_id
         WHERE p.id = ANY($1::int[])`,
        [bread.rows.map((row) => row.id)],
      );
      for (const r of payRes.rows) {
        paymentDetailsById[Number(r.id)] = {
          invoiceNo: r.invoice_no ?? "",
          partyLabel: r.party_label ?? "",
          amountLabel: r.amount ?? "",
          currencyId: r.currency_id != null ? Number(r.currency_id) : null,
          currencyLabel: r.currency_label ?? "",
          paymentMethod: r.payment_method ?? "",
          paymentDate: r.payment_date ?? "",
          paymentTime: r.payment_time ?? "",
          accNo: r.acc_no ?? "",
          accountName: r.account_name ?? "",
          bankName: r.bank_name ?? "",
          trxNo: r.trx_no ?? "",
          paymentReceiver: r.payment_receiver ?? "",
          paymentReceivedLocation: r.payment_received_location ?? "",
          chequeFilePath: r.cheque_file_path ?? "",
          description: r.description ?? "",
          initialExchangeRate: r.exchange_rate ?? "",
        };
      }
    }
    const step = CANDIDATE_STEP_BY_SLUG[slug] ?? CANDIDATE_STEP_BY_SLUG[bread.slug];
    const file = candidate && step ? await loadCandidateFile(user, Number(candidate)) : null;
    const table = (
      <BreadTable
        bread={bread}
        paymentDetailsById={bread.table === "payments" ? paymentDetailsById : undefined}
        q={query.q ?? ""}
        candidate={candidate}
        exam={exam}
        agent={agent}
        canCreate={bread.table !== "media" && bread.table !== "settings" && canMutateTable(user, bread.table, "add")}
        canEdit={bread.table === "settings" ? hasGrant(user, "edit_settings") : canMutateTable(user, bread.table, "edit")}
        canDelete={bread.table === "settings" || bread.table === "ticket_invoices" ? false : canMutateTable(user, bread.table, "delete")}
        canView={bread.table !== "ticket_invoices" && (bread.table !== "settings" || hasGrant(user, "read_settings")) && (bread.table !== "arcs" || canOperateArc(user, "read")) && (bread.table !== "invoice_money_receipts" || canOperateMoneyReceipt(user, "read")) && (bread.table !== "sub_agent_payment_requests" || canOperateSubAgentPaymentRequest(user, "read")) && (bread.table !== "class_schedules" || canOperateClassSchedule(user, "read")) && (bread.table !== "euro_to_bdt_rates" || canOperateEuroToBdtRate(user, "read")) && (bread.table !== "currencies" || canOperateCurrency(user, "read")) && (bread.table !== "ticket_invoice_money_receipts" || canOperateTicketInvoiceMoneyReceipt(user, "read"))}
        linkRows={bread.table !== "media" && (bread.table !== "settings" || hasGrant(user, "read_settings") || hasGrant(user, "edit_settings"))}
        embedded={Boolean(file && step)}
        saved={query.saved}
        extraFor={(id) => {
          if (bread.table === "teachers") {
            return [{ href: `/records/teachers/${id}/schedule`, label: "Schedule", tone: "edit", icon: "schedule" }];
          }
          if (bread.table === "agents" && (canBrowseTable(user, "payments") || canMutateTable(user, "payments", "add"))) {
            return [{ href: `/records/agents/${id}/payment`, label: "Payment", tone: "warning", icon: "payment" }];
          }
          if (bread.table === "companiers" && canMutateTable(user, "licenses", "add")) {
            const params = new URLSearchParams();
            for (const key of LIST_QUERY) {
              if (key === "company") continue;
              const value = query[key];
              if (!value) continue;
              if (key === "page" && value === "1") continue;
              if (key === "size" && value === "10") continue;
              params.set(key, value);
            }
            params.set("company", String(id));
            params.set("add_license", "1");
            return [
              {
                href: `/records/${slug}?${params.toString()}`,
                label: "Add License",
                tone: "warning",
                icon: "add-license",
                scroll: false,
              },
            ];
          }
          if (bread.slug === "exams" && canBrowseTable(user, "exam_results")) {
            return [{ href: `/records/exam-results?exam=${id}`, label: "Result", tone: "view", icon: "result" }];
          }
          if (bread.table === "notifications") {
            const targetUrl = notificationRedirectById.get(id);
            return targetUrl
              ? [
                  {
                    href: targetUrl,
                    label: targetUrl.startsWith("/records/candidates/") ? "Review & Approve" : "Open Record",
                    tone: "view",
                    icon: "result",
                  },
                ]
              : [];
          }
          if (bread.table === "ticket_invoices") {
            const receiptId = ticketReceiptByInvoice.get(id);
            return [
              { href: `/print/ticket-invoices/${id}`, label: "Export Invoice", tone: "view", icon: "export-invoice", newTab: true },
              receiptId
                ? { href: `/print/ticket-invoice-money-receipts/${receiptId}`, label: "Export Receipt", tone: "warning", icon: "export-receipt", newTab: true }
                : { href: `/records/ticket-invoice-money-receipts?create=1&ticket_invoice=${id}`, label: "Add Receipt", tone: "warning", icon: "add-receipt" },
            ];
          }
          if (bread.table === "ticket_invoice_money_receipts") {
            return [
              { href: `/print/ticket-invoice-money-receipts/${id}`, label: "Export Receipt", tone: "warning", icon: "export-receipt", newTab: true },
            ];
          }
          if (bread.table === "invoice_money_receipts") {
            return [
              { href: `/print/invoice-money-receipts/${id}`, label: "Export Receipt", tone: "warning", icon: "export-receipt", newTab: true },
            ];
          }
          if (bread.table !== "invoices") return [];
          const receiptId = receiptByInvoice.get(id);
          return [
            { href: `/print/invoices/${id}`, label: "Export Invoice", tone: "view", icon: "export-invoice", newTab: true },
            receiptId
              ? { href: `/print/invoice-money-receipts/${receiptId}`, label: "Export Receipt", tone: "warning", icon: "export-receipt", newTab: true }
              : { href: `/records/invoice-money-receipts?create=1&invoice=${id}`, label: "Add Receipt", tone: "warning", icon: "add-receipt" },
          ];
        }}
      />
    );
    const selectedCompanyId =
      bread.table === "companiers" && /^\d+$/.test(query.company ?? "") ? Number(query.company) : null;
    const baseCloseHref = closeHref(slug, { ...query, company: undefined });
    const licenseOverlay =
      selectedCompanyId != null && query.add_license === "1" ? (
        <RecordComposer
          slug="licenses"
          mode="add"
          companier={String(selectedCompanyId)}
          error={query.error}
          closeHref={baseCloseHref}
        />
      ) : selectedCompanyId != null && query.edit_license && /^\d+$/.test(query.edit_license) ? (
        <RecordComposer
          slug="licenses"
          mode="edit"
          id={Number(query.edit_license)}
          error={query.error}
          closeHref={baseCloseHref}
        />
      ) : null;
    const overlay = licenseOverlay ?? formOverlay(bread.slug, query, closeHref(slug, query));
    const notificationPanel =
      bread.table === "settings" && canManageNotificationChannels(user)
        ? await (async () => {
            const [emailCfg, smsCfg, logs] = await Promise.all([
              loadEffectiveEmailConfig(),
              loadEffectiveSmsConfig(),
              loadRecentNotificationDeliveries(20),
            ]);
            return (
              <NotificationChannelsPanel
                initialEmail={toMaskedEmailConfig(emailCfg)}
                initialSms={toMaskedSmsConfig(smsCfg)}
                initialLogs={logs}
              />
            );
          })()
        : null;
    if (file && step) {
      return (
        <div className="record-canvas">
          <CandidateFile file={file} step={step}>
            {table}
          </CandidateFile>
          {overlay}
        </div>
      );
    }
    return (
      <>
        {table}
        {notificationPanel}
        {overlay}
      </>
    );
  }
  if (!resource) notFound();
  let result: Awaited<ReturnType<typeof listRecords>>;
  try {
    result = await listRecords(resource, user, query.q ?? "", Number(query.page ?? "1"));
  } catch {
    return (
      <section className="rounded-lg border border-border bg-card p-6">
        <h1 className="text-2xl font-semibold">{resource.title}</h1>
        <p className="mt-2 text-sm text-muted">You do not have access to this module.</p>
      </section>
    );
  }
  const page = result.page;
  const q = query.q ?? "";
  const search = q ? `&q=${encodeURIComponent(q)}` : "";

  const matchLabel = result.totalCapped > 1000 ? "More than 1000 matches." : `${result.totalCapped} matches.`;
  const fallbackNotice = savedNotice(resource.title, query.saved);

  return (
    <>
      <ListingShell
        title={resource.title}
        description={listingDescription(resource.slug, resource.title)}
        count={`Page ${page}. ${matchLabel} ${PAGE_SIZE} rows per page.`}
        notice={fallbackNotice ? <p className="record-success" role="status">{fallbackNotice}</p> : null}
        action={
          <>
            <Link href={`/api/exports/excel?resource=${resource.slug}&q=${encodeURIComponent(q)}`} className="listing-btn">
              Excel
            </Link>
            {hasFullAccess(user) ? (
              <form action={queueExportAction}>
                <input type="hidden" name="resource" value={resource.slug} />
                <button type="submit" className="listing-btn">
                  Queue export
                </button>
              </form>
            ) : null}
            {canMutateTable(user, resource.table, "add") ? (
              <Link
                href={`/records/${resource.slug}?${new URLSearchParams({ ...(q ? { q } : {}), ...(page > 1 ? { page: String(page) } : {}), create: "1" }).toString()}`}
                scroll={false}
                className="listing-cta"
              >
                <Plus className="h-4 w-4" />
                {addLabel(resource.title)}
              </Link>
            ) : null}
          </>
        }
        toolbar={
          <form className="listing-toolbar" action={`/records/${resource.slug}`}>
            <label className="listing-search">
              <span className="sr-only">Search {resource.title}</span>
              <Search className="listing-search-icon" />
              <input name="q" defaultValue={q} placeholder={`Search ${resource.title.toLowerCase()}…`} className="listing-field" />
            </label>
            <button type="submit" className="listing-btn">
              Search
            </button>
            {q ? (
              <Link href={`/records/${resource.slug}`} className="listing-clear">
                Clear all
              </Link>
            ) : null}
          </form>
        }
        footer={
          <ListingPager
            page={page}
            previousHref={page > 1 ? `/records/${resource.slug}?page=${page - 1}${search}` : null}
            nextHref={result.hasMore ? `/records/${resource.slug}?page=${page + 1}${search}` : null}
          />
        }
      >
        <table className="listing-table">
          <thead>
            <tr>
              {resource.columns.map((column) => (
                <th key={column}>{columnHeading(column)}</th>
              ))}
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {result.rows.length === 0 ? (
              <tr>
                <td className="listing-empty-cell" colSpan={resource.columns.length + 1}>
                  No rows in your scope.
                </td>
              </tr>
            ) : null}
            {result.rows.map((row) => (
              <tr key={String(row.id)}>
                {resource.columns.map((column) => {
                  const text = displayValue(row[column]);
                  return (
                    <td key={column}>
                      {column === "id" && (resource.table !== "arcs" || canOperateArc(user, "read")) && (resource.table !== "invoice_money_receipts" || canOperateMoneyReceipt(user, "read")) && (resource.table !== "sub_agent_payment_requests" || canOperateSubAgentPaymentRequest(user, "read")) && (resource.table !== "ticket_invoice_money_receipts" || canOperateTicketInvoiceMoneyReceipt(user, "read")) ? (
                        <Link href={`/records/${resource.slug}/${String(row.id)}`} className="listing-id">
                          {text}
                        </Link>
                      ) : isStatusColumn(column) ? (
                        <StatusPill value={text} />
                      ) : (
                        text
                      )}
                    </td>
                  );
                })}
                <td className="listing-actions-cell">
                  <RowActions
                    slug={resource.slug}
                    id={Number(row.id)}
                    canEdit={canMutateTable(user, resource.table, "edit")}
                    canDelete={canMutateTable(user, resource.table, "delete")}
                    canView={(resource.table !== "arcs" || canOperateArc(user, "read")) && (resource.table !== "invoice_money_receipts" || canOperateMoneyReceipt(user, "read")) && (resource.table !== "sub_agent_payment_requests" || canOperateSubAgentPaymentRequest(user, "read")) && (resource.table !== "class_schedules" || canOperateClassSchedule(user, "read")) && (resource.table !== "euro_to_bdt_rates" || canOperateEuroToBdtRate(user, "read")) && (resource.table !== "currencies" || canOperateCurrency(user, "read")) && (resource.table !== "ticket_invoice_money_receipts" || canOperateTicketInvoiceMoneyReceipt(user, "read"))}
                    appearance="icons"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ListingShell>
      {formOverlay(resource.slug, query, closeHref(slug, query))}
    </>
  );
}
