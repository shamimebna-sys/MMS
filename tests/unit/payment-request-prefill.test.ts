import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FormField } from "@/server/bread-form";

const query = vi.hoisted(() => vi.fn());

vi.mock("@/lib/db", () => ({
  pool: { query },
}));

const field = (overrides: Partial<FormField> & Pick<FormField, "name" | "label">): FormField => ({
  input: "select",
  required: false,
  multiple: false,
  options: [],
  value: "",
  ...overrides,
});

describe("payment request candidate prefill", () => {
  beforeEach(() => {
    query.mockReset();
  });

  it("matches payment request slugs only", async () => {
    const { isPaymentRequestPrefillSlug } = await import("@/server/bread-form");
    expect(isPaymentRequestPrefillSlug("payment-requests")).toBe(true);
    expect(isPaymentRequestPrefillSlug("payment_requests")).toBe(true);
    expect(isPaymentRequestPrefillSlug("sub-agent-payment-requests")).toBe(true);
    expect(isPaymentRequestPrefillSlug("sub_agent_payment_requests")).toBe(true);
    expect(isPaymentRequestPrefillSlug("payments")).toBe(false);
    expect(isPaymentRequestPrefillSlug("candidates")).toBe(false);
  });

  it("auto-populates agent_id, sub_agent_id, group_id, and class group fee_amount without hiding fields", async () => {
    const { prefillPaymentRequestFields } = await import("@/server/bread-form");
    query.mockResolvedValueOnce({
      rows: [
        {
          agent_id: 14,
          sub_agent_id: 6,
          class_group_id: 9,
          fee_amount: "1250.5000",
        },
      ],
      rowCount: 1,
    });

    const fields: FormField[] = [
      field({ name: "bill_title", label: "Bill Title", value: "Admission Group Approval" }),
      field({ name: "agent_id", label: "Agent", value: "" }),
      field({ name: "sub_agent_id", label: "Sub Agent", value: "" }),
      field({ name: "group_id", label: "Group", value: "" }),
      field({ name: "amount", label: "Amount", input: "number", value: "0" }),
    ];

    await prefillPaymentRequestFields(fields, "4831");

    expect(fields.find((f) => f.name === "agent_id")?.value).toBe("14");
    expect(fields.find((f) => f.name === "agent_id")?.input).toBe("select");
    expect(fields.find((f) => f.name === "sub_agent_id")?.value).toBe("6");
    expect(fields.find((f) => f.name === "group_id")?.value).toBe("9");
    expect(fields.find((f) => f.name === "group_id")?.input).toBe("select");
    expect(fields.find((f) => f.name === "amount")?.value).toBe("1250.5");
    expect(fields.find((f) => f.name === "amount")?.input).toBe("number");
  });

  it("does not overwrite existing non-empty selections or positive amounts", async () => {
    const { prefillPaymentRequestFields } = await import("@/server/bread-form");
    query.mockResolvedValueOnce({
      rows: [
        {
          agent_id: 14,
          sub_agent_id: null,
          class_group_id: 9,
          fee_amount: "1250.0000",
        },
      ],
      rowCount: 1,
    });

    const fields: FormField[] = [
      field({ name: "agent_id", label: "Agent", value: "22" }),
      field({ name: "group_id", label: "Group", value: "" }),
      field({ name: "amount", label: "Amount", input: "number", value: "500" }),
    ];

    await prefillPaymentRequestFields(fields, "4831");

    expect(fields.find((f) => f.name === "agent_id")?.value).toBe("22");
    expect(fields.find((f) => f.name === "group_id")?.value).toBe("9");
    expect(fields.find((f) => f.name === "amount")?.value).toBe("500");
  });
});
