export type PaymentSection = {
  key: string;
  title: string;
  description: string;
  documents: boolean;
  names: readonly string[];
};

/** Reference Add Payment sections and field order. */
export const PAYMENT_CREATE_SECTIONS: readonly PaymentSection[] = [
  {
    key: "payment",
    title: "Payment Details",
    description: "Invoice number, title, type, amount, currency, and rate.",
    documents: false,
    names: ["invoice_no", "title", "type", "amount", "currency_id", "exchange_rate"],
  },
  {
    key: "bank",
    title: "Bank Information",
    description: "Bank name, account details, and transaction reference.",
    documents: false,
    names: ["bank_name", "acc_no", "account_name", "trx_no"],
  },
  {
    key: "specifications",
    title: "Payment Date & Status",
    description: "Payment date and approval status.",
    documents: false,
    names: ["payment_date", "status"],
  },
  {
    key: "notes",
    title: "Notes & Document",
    description: "Remarks, description, and optional cheque upload.",
    documents: true,
    names: ["remarks", "description", "cheque_file_path"],
  },
] as const;

export type PlacedPaymentField<T> = { field: T; index: number };

/** Keep hidden inputs and only the reference Add Payment fields in exact order. */
export function arrangePaymentCreateFields<T extends { name: string; input: string }>(fields: T[]): {
  hidden: PlacedPaymentField<T>[];
  sections: Array<PaymentSection & { items: PlacedPaymentField<T>[] }>;
} {
  const tagged = fields.map((field, index) => ({ field, index }));
  const hidden = tagged.filter((item) => item.field.input === "hidden");
  const visible = tagged.filter((item) => item.field.input !== "hidden");
  const claimed = new Set<number>();
  const sections = PAYMENT_CREATE_SECTIONS.map((section) => {
    const items: PlacedPaymentField<T>[] = [];
    for (const name of section.names) {
      for (const item of visible) {
        if (item.field.name !== name || claimed.has(item.index)) continue;
        items.push(item);
        claimed.add(item.index);
        break;
      }
    }
    return { ...section, items };
  }).filter((section) => section.items.length > 0);
  return { hidden, sections };
}
