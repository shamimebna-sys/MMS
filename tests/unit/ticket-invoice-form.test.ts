import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ pool: {} }));

import { amountToWords } from "@/lib/amount-words";
import { calculateTicketInvoiceTotals } from "@/server/ticket-invoice-form";

describe("amountToWords", () => {
  it("converts Euro amounts and cents into English words", () => {
    expect(amountToWords(300, "Euro", "Cents")).toBe("Three Hundred Euro Only");
    expect(amountToWords(1235.5, "Euro", "Cents")).toBe("One Thousand Two Hundred Thirty Five Euro and Fifty Cents Only");
    expect(amountToWords(0, "Euro", "Cents")).toBe("Zero Euro Only");
  });
});

describe("ticket invoice line-item totals calculation", () => {
  it("calculates subtotal, tax amount, and total with rounding", () => {
    const result = calculateTicketInvoiceTotals(
      [
        { quantity: 2, unitPrice: 235 },
        { quantity: 1, unitPrice: 300.5 },
      ],
      10,
    );
    expect(result).toEqual({
      subtotal: 770.5,
      taxRate: 10,
      taxAmount: 77.05,
      total: 847.55,
    });
  });

  it("handles zero tax and empty lines cleanly", () => {
    expect(calculateTicketInvoiceTotals([], 0)).toEqual({
      subtotal: 0,
      taxRate: 0,
      taxAmount: 0,
      total: 0,
    });
  });
});
