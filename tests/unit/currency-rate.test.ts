import { describe, expect, it } from "vitest";
import {
  EURO_RATE_REQUIRED_MESSAGE,
  isTakaCurrency,
  parsePositiveExchangeRate,
  validateCurrencyExchangeRate,
} from "@/lib/currency-rate";
import {
  balanceMoves,
  euroAmount,
  paymentEffect,
  runningLedgerBalances,
  type PaymentFacts,
} from "@/lib/payment-ledger";

const approved = (overrides: Partial<PaymentFacts> = {}): PaymentFacts => ({
  status: "A",
  type: "DR",
  amount: "10000",
  exchangeRate: "120",
  currencyId: 1,
  agentId: 7,
  subAgentId: 0,
  ...overrides,
});

describe("currency rate detection and validation", () => {
  it("recognizes TAKA / BDT / TK / ৳ variants and excludes EUR", () => {
    expect(isTakaCurrency({ currencyId: 1 })).toBe(true);
    expect(isTakaCurrency({ currencyId: "1" })).toBe(true);
    expect(isTakaCurrency({ currency: "TK" })).toBe(true);
    expect(isTakaCurrency({ currency: "bdt" })).toBe(true);
    expect(isTakaCurrency({ currency: "TAKA" })).toBe(true);
    expect(isTakaCurrency({ currencyLabel: "Tk (৳)" })).toBe(true);
    expect(isTakaCurrency({ currencyId: 2 })).toBe(false);
    expect(isTakaCurrency({ currency: "EUR" })).toBe(false);
    expect(isTakaCurrency({ currencyLabel: "Euro (€)" })).toBe(false);
  });

  it("parses only strictly positive numeric exchange rates", () => {
    expect(parsePositiveExchangeRate("125")).toBe(125);
    expect(parsePositiveExchangeRate(" 120.50 ")).toBe(120.5);
    expect(parsePositiveExchangeRate("")).toBeNull();
    expect(parsePositiveExchangeRate(null)).toBeNull();
    expect(parsePositiveExchangeRate("0")).toBeNull();
    expect(parsePositiveExchangeRate("0.00")).toBeNull();
    expect(parsePositiveExchangeRate("-120")).toBeNull();
    expect(parsePositiveExchangeRate("abc")).toBeNull();
  });

  it("blocks TK / BDT payments without a positive Euro Rate using the exact required message", () => {
    for (const badRate of [undefined, null, "", "   ", "0", "-5", "abc"]) {
      expect(validateCurrencyExchangeRate({ currencyId: 1, exchangeRate: badRate })).toEqual({
        ok: false,
        error: EURO_RATE_REQUIRED_MESSAGE,
      });
      expect(validateCurrencyExchangeRate({ currency: "BDT", exchangeRate: badRate })).toEqual({
        ok: false,
        error: "Please enter a valid Euro exchange rate.",
      });
    }
    expect(validateCurrencyExchangeRate({ currencyId: 1, exchangeRate: "125" })).toEqual({
      ok: true,
      exchangeRate: "125",
    });
    expect(validateCurrencyExchangeRate({ currency: "TK", exchangeRate: "120.75" })).toEqual({
      ok: true,
      exchangeRate: "120.75",
    });
  });

  it("allows EUR payments without a manual rate and defaults exchange rate to 1", () => {
    expect(validateCurrencyExchangeRate({ currencyId: 2, exchangeRate: "" })).toEqual({
      ok: true,
      exchangeRate: "1",
    });
    expect(validateCurrencyExchangeRate({ currency: "EUR", exchangeRate: null })).toEqual({
      ok: true,
      exchangeRate: "1",
    });
    expect(validateCurrencyExchangeRate({ currencyId: 2, exchangeRate: "1" })).toEqual({
      ok: true,
      exchangeRate: "1",
    });
  });
});

describe("TK / BDT to Euro balance conversion", () => {
  it("converts TK / BDT amounts to Euro rounded cleanly to 2 decimal places", () => {
    expect(euroAmount("12500", 1, "125")).toBe("100");
    expect(euroAmount("10000", 1, "120")).toBe("83.33");
    expect(euroAmount("1000", 1, "120")).toBe("8.33");
    expect(euroAmount("1000", 1, "150")).toBe("6.67");
    expect(euroAmount("250.50", 2, "1")).toBe("250.5");
  });

  it("applies Euro-converted deltas to balances for both DR and CR", () => {
    expect(paymentEffect(approved({ type: "DR", amount: "10000", currencyId: 1, exchangeRate: "120" }))).toBe("83.33");
    expect(paymentEffect(approved({ type: "CR", amount: "12500", currencyId: 1, exchangeRate: "125" }))).toBe("-100");
    expect(balanceMoves(null, approved({ type: "DR", amount: "10000", currencyId: 1, exchangeRate: "120" }))).toEqual([
      { party: { table: "agents", id: 7 }, delta: "83.33" },
    ]);
    expect(balanceMoves(null, approved({ type: "CR", amount: "12500", currencyId: 1, exchangeRate: "125" }))).toEqual([
      { party: { table: "agents", id: 7 }, delta: "-100" },
    ]);
  });

  it("computes running wallet balances in Euro across mixed TK and EUR transactions", () => {
    const balances = runningLedgerBalances([
      { status: "A", type: "DR", amount: "12500", currencyId: 1, exchangeRate: "125" },
      { status: "A", type: "DR", amount: "50", currencyId: 2, exchangeRate: "1" },
      { status: "A", type: "CR", amount: "10000", currencyId: 1, exchangeRate: "120" },
    ]);
    expect(balances).toEqual(["100", "150", "66.67"]);
  });
});
