import Link from "next/link";
import { FileValue } from "@/components/media/file-value";
import { StatusPill } from "@/components/records/listing-frame";
import { PaymentApprovalButton } from "@/components/records/payment-approval-button";
import { RowActions } from "@/components/records/row-actions";
import { euroAmount, formatLedgerMoney } from "@/lib/payment-ledger";
import type { AgentPaymentLedgerData } from "@/server/agent-payment-ledger";

export function AgentPaymentLedger({
  data,
  canViewPayment,
  canEditPayment,
  canDeletePayment,
  showActions = true,
  emptyHint = "Use the Add Payment form above to record a payment for this agent.",
}: {
  data: AgentPaymentLedgerData;
  canViewPayment: boolean;
  canEditPayment: boolean;
  canDeletePayment: boolean;
  showActions?: boolean;
  emptyHint?: string;
}) {
  const { entries, currentBalance } = data;
  const colSpan = showActions ? 11 : 10;

  return (
    <section className="listing">
      <div className="listing-header">
        <div className="min-w-0">
          <h2 className="listing-title">Payment Ledger</h2>
          <p className="listing-desc">{entries.length} payment record(s)</p>
        </div>
        <div className="rounded-md border border-border bg-card px-3 py-1.5 text-[12.5px] font-medium text-foreground">
          Total Balance (Due): <span className="font-mono font-semibold">{currentBalance}</span>
        </div>
      </div>
      <div className="listing-table-wrap">
        <table className="listing-table">
          <thead>
            <tr>
              <th>SL.</th>
              <th>Invoice No</th>
              <th>Transaction</th>
              <th>Payment Date</th>
              <th>Currency</th>
              <th className="text-right">Euro Rate</th>
              <th>Cheque</th>
              <th>Status</th>
              <th className="text-right">Amount</th>
              <th className="text-right">Balance (€)</th>
              {showActions ? <th className="text-right">Actions</th> : null}
            </tr>
          </thead>
          <tbody>
            {entries.length === 0 ? (
              <tr>
                <td className="listing-empty-cell" colSpan={colSpan}>
                  <p className="text-[13px] font-medium text-[var(--listing-muted)]">No payments recorded yet</p>
                  <p className="mt-1 text-[12px] text-[var(--listing-faint)]">{emptyHint}</p>
                </td>
              </tr>
            ) : (
              entries.map((entry, index) => (
                <tr key={entry.id}>
                  <td className="whitespace-nowrap">{index + 1}</td>
                  <td className="whitespace-nowrap font-mono text-[12px]">
                    <Link href={`/records/payments/${entry.id}`} className="listing-id">
                      {entry.invoice_no || `#${entry.id}`}
                    </Link>
                  </td>
                  <td>
                    <div className="space-y-0.5 text-[12.5px]">
                      <div className="font-medium text-foreground">
                        <Link href={`/records/payments/${entry.id}`} className="listing-id">
                          {entry.title || "Payment"}
                        </Link>
                      </div>
                      <div className="text-[11.5px] text-[var(--listing-muted)]">
                        {[
                          entry.type ? `Type: ${entry.type === "CR" ? "Credit" : entry.type === "DR" ? "Debit" : entry.type}` : "",
                          entry.payment_method ? `Method: ${entry.payment_method}` : "",
                          entry.candidate_label ? `Candidate: ${entry.candidate_label}` : "",
                          entry.sub_agent_label ? `Sub Agent: ${entry.sub_agent_label}` : "",
                          entry.bank_name ? `Bank: ${entry.bank_name}` : "",
                          entry.acc_no ? `A/C: ${entry.acc_no}` : "",
                          entry.trx_no ? `Trx: ${entry.trx_no}` : "",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </div>
                      {entry.remarks || entry.description ? (
                        <div className="text-[11.5px] text-[var(--listing-faint)]">
                          {[entry.remarks, entry.description].filter(Boolean).join(" — ")}
                        </div>
                      ) : null}
                    </div>
                  </td>
                  <td className="whitespace-nowrap text-[12.5px]">{entry.payment_date || "—"}</td>
                  <td className="whitespace-nowrap text-[12.5px]">
                    {entry.currency_name} ({entry.symbol})
                  </td>
                  <td className="whitespace-nowrap text-right font-mono text-[12.5px]">
                    {entry.currency_id === 1 && Number(entry.exchange_rate) > 0 ? (
                      <div>
                        <div>{entry.exchange_rate}</div>
                        <div className="text-[11px] text-[var(--listing-muted)]">
                          {formatLedgerMoney("€", euroAmount(entry.amount, entry.currency_id, entry.exchange_rate))}
                        </div>
                      </div>
                    ) : (
                      <span className="text-[var(--listing-muted)]">—</span>
                    )}
                  </td>
                  <td>
                    {entry.cheque_file_path ? (
                      <FileValue value={entry.cheque_file_path} className="h-10 w-10 rounded-md object-cover" />
                    ) : (
                      <span className="text-[var(--listing-faint)]">—</span>
                    )}
                  </td>
                  <td>
                    <div className="flex items-center gap-2">
                      <StatusPill value={entry.statusLabel} />
                      {canEditPayment && entry.statusLabel === "Pending" ? (
                        <PaymentApprovalButton
                          id={entry.id}
                          status={entry.statusLabel}
                          canEdit={canEditPayment}
                          currencyId={entry.currency_id}
                          currencyLabel={entry.currency_name}
                          amountLabel={entry.amount}
                          initialExchangeRate={entry.exchange_rate}
                          invoiceNo={entry.invoice_no}
                          partyLabel={entry.sub_agent_label || entry.agent_label || entry.account_name || "Agent"}
                          paymentMethod={entry.payment_method}
                          chequeFilePath={entry.cheque_file_path}
                          paymentDate={entry.payment_date}
                          paymentTime={entry.payment_time}
                          accNo={entry.acc_no}
                          accountName={entry.account_name}
                          bankName={entry.bank_name}
                          trxNo={entry.trx_no}
                          paymentReceiver={entry.payment_receiver}
                          paymentReceivedLocation={entry.payment_received_location}
                          description={entry.description}
                        />
                      ) : null}
                    </div>
                  </td>
                  <td className="whitespace-nowrap text-right font-mono">{entry.amountLabel}</td>
                  <td className="whitespace-nowrap text-right font-mono font-medium">{entry.balanceLabel}</td>
                  {showActions ? (
                    <td className="listing-actions-cell">
                      <RowActions
                        slug="payments"
                        id={entry.id}
                        canView={canViewPayment}
                        canEdit={canEditPayment}
                        canDelete={canDeletePayment}
                        appearance="icons"
                      />
                    </td>
                  ) : null}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
