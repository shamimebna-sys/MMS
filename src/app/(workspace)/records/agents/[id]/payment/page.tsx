import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { AgentPaymentLedger } from "@/components/records/agent-payment-ledger";
import { saveBreadFormStateAction } from "@/components/records/bread-form";
import { BreadFormShell } from "@/components/records/bread-form-shell";
import { DefaultDateTimeInput } from "@/components/records/default-date-time-input";
import { savedNotice } from "@/components/records/listing-frame";
import { RecordComposer } from "@/components/records/record-composer";
import { canBrowseTable, canMutateTable } from "@/lib/auth/permissions";
import { pool } from "@/lib/db";
import { keepIdempotencyKey } from "@/lib/payment-idempotency";
import { loadAgentPaymentLedger } from "@/server/agent-payment-ledger";
import { loadBreadForm } from "@/server/bread-form";
import { requireUser } from "@/server/current-user";
import { resolveResource, visibilitySql } from "@/server/resources";
import { newInvoiceNo } from "@/server/wallet";

export const dynamic = "force-dynamic";

export default async function AgentPaymentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; error?: string; idempotency_key?: string; edit?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const agentId = Number(id);
  if (!Number.isInteger(agentId) || agentId <= 0) notFound();

  const user = await requireUser();
  if (!canBrowseTable(user, "agents") && !canBrowseTable(user, "payments")) {
    return (
      <section className="rounded-lg border border-border bg-card p-6">
        <h1 className="text-2xl font-semibold">Agent Payments</h1>
        <p className="mt-2 text-sm text-muted">You do not have access to agent payments.</p>
      </section>
    );
  }

  const agentResource = resolveResource("agents");
  if (!agentResource) notFound();
  const agentParams: unknown[] = [agentId];
  const agentVisibility = visibilitySql(agentResource, user, agentParams);

  const canAdd = canMutateTable(user, "payments", "add");
  const canEditPayment = canMutateTable(user, "payments", "edit");
  const canDeletePayment = canMutateTable(user, "payments", "delete");

  const [agentRes, paymentForm, rateRes] = await Promise.all([
    pool.query<{
      id: number;
      code: string | null;
      name: string | null;
      email: string | null;
      mobile: string | null;
      balance: string | null;
    }>(
      `SELECT id, code, name, email, mobile, COALESCE(balance, 0)::text AS balance
       FROM agents
       WHERE id = $1
         AND deleted_at IS NULL
         AND id IN (SELECT id FROM agents WHERE ${agentVisibility})
       LIMIT 1`,
      agentParams,
    ),
    canAdd ? loadBreadForm("payments", "add", null, user) : Promise.resolve(null),
    pool.query<{ rate: string | null }>(`SELECT euro_rate::text AS rate FROM euro_to_bdt_rates ORDER BY id DESC LIMIT 1`).catch(() => ({ rows: [] })),
  ]);

  const agent = agentRes.rows[0];
  if (!agent) notFound();

  const ledgerData = await loadAgentPaymentLedger(user, agentId, agent.balance ?? "0");

  const baseHref = `/records/agents/${agentId}/payment`;
  const fieldByName = new Map((paymentForm?.fields ?? []).map((f) => [f.name, f]));
  const invoiceNoDefault = fieldByName.get("invoice_no")?.value || newInvoiceNo();
  const typeOptions = fieldByName.get("type")?.options.length
    ? fieldByName.get("type")!.options
    : [
      { value: "CR", label: "Credit" },
      { value: "DR", label: "Debit" },
    ];
  const currencyOptions = fieldByName.get("currency_id")?.options.length
    ? fieldByName.get("currency_id")!.options
    : [
      { value: "2", label: "Euro" },
      { value: "1", label: "TAKA" },
    ];
  const statusOptions = fieldByName.get("status")?.options.length
    ? fieldByName.get("status")!.options
    : [
      { value: "P", label: "Pending" },
      { value: "A", label: "Approved" },
      { value: "R", label: "Rejected" },
    ];
  const defaultCurrency = fieldByName.get("currency_id")?.value || currencyOptions[0]?.value || "2";
  const defaultStatus = fieldByName.get("status")?.value || "P";
  const defaultType = fieldByName.get("type")?.value || "CR";
  const formRate = fieldByName.get("exchange_rate")?.value?.trim() ?? "";
  const defaultRate = rateRes.rows[0]?.rate || (formRate && formRate !== "1" ? formRate : "");

  const title = agent.code ? `(${agent.code}) ${agent.name ?? "Agent"}` : (agent.name ?? "Agent");
  const contact = [agent.mobile, agent.email].filter(Boolean).join(" · ");
  const currentBalance = ledgerData.currentBalance;
  const notice = savedNotice("Payment", query.saved);

  return (
    <section className="record-canvas space-y-5">
      <header className="record-header">
        <div className="min-w-0">
          <p className="record-kicker">Agent Payments</p>
          <h1 className="record-title">{title}</h1>
          <p className="record-lead">
            {contact ? `${contact} · ` : ""}
            Total Balance (Due): <strong className="font-mono text-foreground">{currentBalance}</strong>
          </p>
        </div>
        <Link href="/records/agents" className="listing-btn">
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </Link>
      </header>

      {notice ? (
        <p className="record-success" role="status">
          {notice}
        </p>
      ) : null}

      {canAdd ? (
        <BreadFormShell
          action={saveBreadFormStateAction}
          initialError={query.error}
          className="record-card create-form"
          bodyClassName="record-card-body"
          alertClassName="record-alert mb-4"
          footerClassName="record-footer"
          backHref="/records/agents"
          premium
          hiddenInputs={
            <>
              <input type="hidden" name="slug" value="payments" />
              <input type="hidden" name="agent_id" value={String(agentId)} />
              <input type="hidden" name="return_to" value={baseHref} />
              <input type="hidden" name="idempotency_key" value={keepIdempotencyKey(query.idempotency_key)} />
            </>
          }
        >
          <section className="record-section" data-accent="payment">
            <h2 className="record-section-title">Add Payment</h2>
            <p className="record-section-copy">Record a payment transaction for this agent.</p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="record-field">
                <label htmlFor="ap-invoice-no" className="record-label">
                  Invoice No
                </label>
                <input
                  id="ap-invoice-no"
                  name="invoice_no"
                  type="text"
                  defaultValue={invoiceNoDefault}
                  readOnly
                  className="control"
                />
              </div>
              <div className="record-field">
                <label htmlFor="ap-title" className="record-label">
                  Title <span className="record-required text-red-600 font-bold ml-0.5">*</span>
                </label>
                <input
                  id="ap-title"
                  name="title"
                  type="text"
                  required
                  placeholder="Payment title"
                  className="control"
                />
              </div>
              <div className="record-field">
                <label htmlFor="ap-type" className="record-label">
                  Type <span className="record-required text-red-600 font-bold ml-0.5">*</span>
                </label>
                <select id="ap-type" name="type" defaultValue={defaultType} required className="control">
                  {typeOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="record-field">
                <label htmlFor="ap-amount" className="record-label">
                  Amount <span className="record-required text-red-600 font-bold ml-0.5">*</span>
                </label>
                <input
                  id="ap-amount"
                  name="amount"
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  placeholder="0.00"
                  className="control"
                />
              </div>

              <div className="record-field">
                <label htmlFor="ap-currency" className="record-label">
                  Currency
                </label>
                <select id="ap-currency" name="currency_id" defaultValue={defaultCurrency} className="control">
                  {currencyOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="record-field">
                <label htmlFor="ap-rate" className="record-label">
                  Euro Rate
                </label>
                <input
                  id="ap-rate"
                  name="exchange_rate"
                  type="number"
                  min="0"
                  step="0.01"
                  defaultValue={defaultRate}
                  placeholder="Required for TAKA / BDT"
                  className="control"
                />
              </div>
              <div className="record-field">
                <label htmlFor="ap-bank-name" className="record-label">
                  Bank Name
                </label>
                <input id="ap-bank-name" name="bank_name" type="text" placeholder="Bank name" className="control" />
              </div>
              <div className="record-field">
                <label htmlFor="ap-acc-no" className="record-label">
                  Acc No
                </label>
                <input id="ap-acc-no" name="acc_no" type="text" placeholder="Account number" className="control" />
              </div>

              <div className="record-field">
                <label htmlFor="ap-account-name" className="record-label">
                  Account Name
                </label>
                <input id="ap-account-name" name="account_name" type="text" placeholder="Account holder" className="control" />
              </div>
              <div className="record-field">
                <label htmlFor="ap-trx-no" className="record-label">
                  Trx No
                </label>
                <input id="ap-trx-no" name="trx_no" type="text" placeholder="Transaction reference" className="control" />
              </div>
              <div className="record-field">
                <label htmlFor="ap-payment-date" className="record-label">
                  Payment Date
                </label>
                <DefaultDateTimeInput
                  id="ap-payment-date"
                  name="payment_date"
                  type="date"
                  autoFill
                  className="control"
                />
              </div>
              <div className="record-field">
                <label htmlFor="ap-status" className="record-label">
                  Status
                </label>
                <select id="ap-status" name="status" defaultValue={defaultStatus} className="control">
                  {statusOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="record-field sm:col-span-2">
                <label htmlFor="ap-remarks" className="record-label">
                  Remarks
                </label>
                <input id="ap-remarks" name="remarks" type="text" placeholder="Remarks" className="control" />
              </div>
              <div className="record-field sm:col-span-2">
                <label htmlFor="ap-cheque" className="record-label">
                  Cheque
                </label>
                <input id="ap-cheque" name="cheque_file_path" type="file" className="control" />
              </div>

              <div className="record-field sm:col-span-2 lg:col-span-4">
                <label htmlFor="ap-description" className="record-label">
                  Description
                </label>
                <textarea
                  id="ap-description"
                  name="description"
                  rows={3}
                  placeholder="Payment description or notes"
                  className="control"
                />
              </div>
            </div>
          </section>
        </BreadFormShell>
      ) : null}

      <AgentPaymentLedger
        data={ledgerData}
        canViewPayment={canBrowseTable(user, "payments")}
        canEditPayment={canEditPayment}
        canDeletePayment={canDeletePayment}
      />
      {query.edit && /^\d+$/.test(query.edit) && canEditPayment ? (
        <RecordComposer slug="payments" mode="edit" id={Number(query.edit)} error={query.error} closeHref={baseHref} />
      ) : null}
    </section>
  );
}

