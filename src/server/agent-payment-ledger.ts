import type { AccessUser } from "@/lib/auth/permissions";
import { pool } from "@/lib/db";
import { formatLedgerMoney, runningLedgerBalances } from "@/lib/payment-ledger";
import { resolveResource, visibilitySql } from "@/server/resources";

export type RawAgentPayment = {
  id: number;
  title: string;
  invoice_no: string;
  trx_no: string;
  type: string;
  payment_method: string;
  payment_date: string;
  payment_time: string;
  bank_name: string;
  acc_no: string;
  account_name: string;
  payment_receiver: string;
  payment_received_location: string;
  amount: string;
  currency_id: number | null;
  currency_name: string;
  exchange_rate: string;
  symbol: string;
  status: string;
  remarks: string;
  description: string;
  cheque_file_path: string;
  candidate_label: string;
  sub_agent_label: string;
  agent_label: string;
};

export type AgentPaymentLedgerEntry = RawAgentPayment & {
  statusLabel: "Approved" | "Rejected" | "Pending";
  amountLabel: string;
  balanceLabel: string;
};

export type AgentPaymentLedgerData = {
  currentBalance: string;
  entries: AgentPaymentLedgerEntry[];
};

export async function loadAgentPaymentLedger(
  user: AccessUser,
  agentId: number,
  knownBalance?: string | null,
): Promise<AgentPaymentLedgerData> {
  const paymentResource = resolveResource("payments");
  const paymentParams: unknown[] = [agentId];
  const paymentVisibility = paymentResource ? visibilitySql(paymentResource, user, paymentParams) : "TRUE";

  const [balanceRes, paymentsRes] = await Promise.all([
    knownBalance !== undefined
      ? Promise.resolve({ rows: [{ balance: knownBalance }] })
      : pool.query<{ balance: string | null }>(
          `SELECT COALESCE(balance, 0)::text AS balance FROM agents WHERE id = $1 LIMIT 1`,
          [agentId],
        ),
    pool.query<RawAgentPayment>(
      `SELECT p.id,
              COALESCE(p.title, '') AS title,
              COALESCE(p.invoice_no, '') AS invoice_no,
              COALESCE(p.trx_no, '') AS trx_no,
              btrim(COALESCE(p.type, '')) AS type,
              btrim(COALESCE(p.payment_method, '')) AS payment_method,
              COALESCE(to_char(p.payment_date, 'YYYY-MM-DD'), '') AS payment_date,
              COALESCE(p.payment_time, '') AS payment_time,
              COALESCE(p.bank_name, '') AS bank_name,
              COALESCE(p.acc_no, '') AS acc_no,
              COALESCE(p.account_name, '') AS account_name,
              COALESCE(p.payment_receiver, '') AS payment_receiver,
              COALESCE(p.payment_received_location, '') AS payment_received_location,
              COALESCE(p.amount, 0)::text AS amount,
              p.currency_id,
              COALESCE(NULLIF(btrim(c.short_name), ''), CASE WHEN p.currency_id = 1 THEN 'TAKA' ELSE 'Euro' END) AS currency_name,
              COALESCE(p.exchange_rate, 1)::text AS exchange_rate,
              COALESCE(NULLIF(btrim(c.symbol), ''), CASE WHEN p.currency_id = 1 THEN '৳' ELSE '€' END) AS symbol,
              btrim(COALESCE(p.status, '')) AS status,
              COALESCE(p.remarks, '') AS remarks,
              COALESCE(p.description, '') AS description,
              COALESCE(p.cheque_file_path, '') AS cheque_file_path,
              COALESCE(
                CASE WHEN cand.id IS NOT NULL THEN CONCAT_WS(' ', NULLIF(btrim(cand.code), ''), NULLIF(btrim(cand.name), '')) ELSE '' END,
                ''
              ) AS candidate_label,
              COALESCE(
                CASE WHEN sa.id IS NOT NULL THEN CONCAT_WS(' ', NULLIF(btrim(sa.code), ''), NULLIF(btrim(sa.name), '')) ELSE '' END,
                ''
              ) AS sub_agent_label,
              COALESCE(
                CASE WHEN ag.id IS NOT NULL THEN CONCAT_WS(' ', NULLIF(btrim(ag.code), ''), NULLIF(btrim(ag.name), '')) ELSE '' END,
                ''
              ) AS agent_label
       FROM payments p
       LEFT JOIN currencies c ON c.id = p.currency_id
       LEFT JOIN candidates cand ON cand.id = p.candidate_id
       LEFT JOIN sub_agents sa ON sa.id = p.sub_agent_id
       LEFT JOIN agents ag ON ag.id = p.agent_id
       WHERE p.agent_id = $1
         AND p.id IN (SELECT id FROM payments WHERE ${paymentVisibility})
       ORDER BY p.payment_date ASC NULLS LAST, p.id ASC`,
      paymentParams,
    ),
  ]);

  const chronological = paymentsRes.rows;
  const runningBalances = runningLedgerBalances(
    chronological.map((row) => ({
      status: row.status,
      type: row.type,
      amount: row.amount,
      currencyId: row.currency_id,
      exchangeRate: row.exchange_rate,
    })),
  );
  const entries: AgentPaymentLedgerEntry[] = chronological
    .map((row, index) => ({
      ...row,
      statusLabel: (row.status === "A" ? "Approved" : row.status === "R" ? "Rejected" : "Pending") as
        | "Approved"
        | "Rejected"
        | "Pending",
      amountLabel: formatLedgerMoney(row.symbol, row.amount),
      balanceLabel: formatLedgerMoney("€", runningBalances[index] ?? "0"),
    }))
    .reverse();

  const latestBalance =
    chronological.length > 0 ? (runningBalances.at(-1) ?? "0") : String(balanceRes.rows[0]?.balance ?? "0");

  return {
    currentBalance: formatLedgerMoney("€", latestBalance),
    entries,
  };
}
