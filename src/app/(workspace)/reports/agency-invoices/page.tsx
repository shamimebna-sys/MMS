import { Eye, ReceiptText } from "lucide-react";
import Link from "next/link";
import { ListingShell, StatusPill } from "@/components/records/listing-frame";
import { AgencyInvoiceToolbar } from "@/components/reports/agency-invoice-toolbar";
import { canAccessAgencyInvoiceReport } from "@/lib/agency-invoice-report";
import { loadAgencyInvoiceReport } from "@/server/agency-invoice-report";
import { requireUser } from "@/server/current-user";

export const dynamic = "force-dynamic";

function formatMoney(value: number): string {
  return (Number.isFinite(value) ? value : 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export default async function AgencyInvoiceReportPage({
  searchParams,
}: {
  searchParams: Promise<{ agency?: string; payment?: string; q?: string }>;
}) {
  const user = await requireUser();
  if (!canAccessAgencyInvoiceReport(user)) {
    return (
      <section className="rounded-lg border border-border bg-card p-6">
        <h1 className="text-2xl font-semibold">Agency-wise Invoice Report</h1>
        <p className="mt-2 text-sm text-muted">You do not have access to this report.</p>
      </section>
    );
  }

  const query = await searchParams;
  let data: Awaited<ReturnType<typeof loadAgencyInvoiceReport>> | null = null;
  let loadError: string | null = null;
  try {
    data = await loadAgencyInvoiceReport(user, {
      agency: query.agency,
      payment: query.payment,
      q: query.q,
    });
  } catch (error) {
    console.error("[agency-invoice-report] Failed to load report:", error);
    loadError = error instanceof Error ? error.message : "Failed to load Agency-wise Invoice Report.";
  }

  if (loadError || !data) {
    return (
      <section className="rounded-lg border border-border bg-card p-6">
        <h1 className="text-2xl font-semibold">Agency-wise Invoice Report</h1>
        <p className="mt-2 text-sm text-red-600">{loadError ?? "Unable to load report data."}</p>
      </section>
    );
  }

  const selectedAgencyLabel =
    data.selectedAgencyId
      ? data.agencyOptions.find((a) => a.id === data.selectedAgencyId)?.label ?? "Selected Agency"
      : "All Agencies";

  return (
    <ListingShell
      title="Agency-wise Invoice Report"
      description="Inspect agency invoices, total billed amounts, paid receipts, and outstanding unpaid balances."
      count={`${selectedAgencyLabel} · ${data.summary.totalInvoices} ${data.summary.totalInvoices === 1 ? "invoice" : "invoices"} (${data.summary.activeInvoices} active, ${data.summary.cancelledInvoices} cancelled)`}
      toolbar={
        <AgencyInvoiceToolbar
          scopedAgency={data.scopedAgency}
          agencyOptions={data.agencyOptions}
          selectedAgencyId={data.selectedAgencyId}
          selectedPayment={data.selectedPayment}
          q={data.q}
        />
      }
      footer={null}
    >
      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 gap-3.5 border-b border-border bg-[var(--rc-soft)]/35 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-border bg-card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">Total Invoices</p>
          <p className="mt-1.5 text-2xl font-bold tracking-tight text-foreground tabular-nums">
            {data.summary.totalInvoices}
          </p>
          <p className="mt-1 text-[12px] text-muted tabular-nums">
            {data.summary.activeInvoices} Active · {data.summary.cancelledInvoices} Cancel
          </p>
        </div>

        <div className="rounded-lg border border-border bg-card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">Total Amount</p>
          <p className="mt-1.5 text-2xl font-bold tracking-tight text-foreground tabular-nums">
            {formatMoney(data.summary.totalAmount)}
          </p>
          <p className="mt-1 text-[12px] text-muted">Active invoices grand total</p>
        </div>

        <div className="rounded-lg border border-border bg-card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            Total Paid
          </p>
          <p className="mt-1.5 text-2xl font-bold tracking-tight text-emerald-700 tabular-nums dark:text-emerald-400">
            {formatMoney(data.summary.totalPaidAmount)}
          </p>
          <p className="mt-1 text-[12px] text-muted tabular-nums">
            {data.summary.paidCount} {data.summary.paidCount === 1 ? "invoice" : "invoices"} fully paid
          </p>
        </div>

        <div className="rounded-lg border border-border bg-card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-red-700 dark:text-red-400">
            Total Unpaid
          </p>
          <p className="mt-1.5 text-2xl font-bold tracking-tight text-red-700 tabular-nums dark:text-red-400">
            {formatMoney(data.summary.totalUnpaidAmount)}
          </p>
          <p className="mt-1 text-[12px] text-muted tabular-nums">
            {data.summary.unpaidCount} {data.summary.unpaidCount === 1 ? "invoice" : "invoices"} with due balance
          </p>
        </div>
      </div>

      {/* Invoice Breakdown Table */}
      <table className="listing-table">
        <thead>
          <tr>
            <th>Invoice No</th>
            <th>Issue Date</th>
            {!data.selectedAgencyId ? <th>Agency</th> : null}
            <th>Company</th>
            <th>Country</th>
            <th>Status</th>
            <th>Payment</th>
            <th className="text-right">Amount</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {data.rows.length === 0 ? (
            <tr>
              <td className="listing-empty-cell" colSpan={data.selectedAgencyId ? 8 : 9}>
                <p className="text-[13px] font-medium text-[var(--listing-muted)]">No invoices found</p>
                <p className="mt-1 text-[12px] text-[var(--listing-faint)]">
                  Try adjusting your agency, payment status, or search filter.
                </p>
              </td>
            </tr>
          ) : (
            data.rows.map((row) => (
              <tr key={row.id}>
                <td className="whitespace-nowrap">
                  <Link href={`/records/invoices/${row.id}`} className="listing-id font-mono">
                    {row.invoiceNo}
                  </Link>
                </td>
                <td className="whitespace-nowrap font-mono text-[12.5px] tabular-nums">{row.issueDate}</td>
                {!data.selectedAgencyId ? <td>{row.agencyName}</td> : null}
                <td>{row.companyName}</td>
                <td>{row.countryName}</td>
                <td>
                  <StatusPill value={row.status} />
                </td>
                <td>
                  <StatusPill value={row.paymentStatus} />
                </td>
                <td className="whitespace-nowrap text-right font-mono text-[12.5px] font-medium tabular-nums">
                  {formatMoney(row.amount)}
                </td>
                <td className="listing-actions-cell">
                  <div className="inline-flex items-center gap-1.5">
                    <Link
                      href={`/records/invoices/${row.id}`}
                      title="View Invoice"
                      aria-label={`View invoice ${row.invoiceNo}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-card text-foreground transition hover:bg-muted/20"
                    >
                      <Eye className="h-3.5 w-3.5" />
                    </Link>
                    {row.latestReceiptId != null ? (
                      <Link
                        href={`/records/invoice-money-receipts/${row.latestReceiptId}`}
                        title="View Money Receipt"
                        aria-label={`View receipt for ${row.invoiceNo}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-card text-foreground transition hover:bg-muted/20"
                      >
                        <ReceiptText className="h-3.5 w-3.5" />
                      </Link>
                    ) : null}
                  </div>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </ListingShell>
  );
}
