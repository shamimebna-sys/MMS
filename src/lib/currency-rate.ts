export const EURO_RATE_REQUIRED_MESSAGE = "Please enter a valid Euro exchange rate.";

export function isTakaCurrency(input: {
  currencyId?: number | string | null;
  currency?: string | null;
  currencyLabel?: string | null;
}): boolean {
  const idRaw = input.currencyId == null ? "" : String(input.currencyId).trim();
  if (idRaw === "1") return true;
  const text = `${input.currency ?? ""} ${input.currencyLabel ?? ""}`.trim().toUpperCase();
  if (!text) return false;
  return /\b(TK|TAKA|BDT)\b/.test(text) || text.includes("৳");
}

export function parsePositiveExchangeRate(raw: string | number | null | undefined): number | null {
  const text = raw == null ? "" : String(raw).trim();
  if (!text) return null;
  const parsed = Number(text);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return parsed;
}

export function validateCurrencyExchangeRate(input: {
  currencyId?: number | string | null;
  currency?: string | null;
  currencyLabel?: string | null;
  exchangeRate?: string | number | null;
}): { ok: true; exchangeRate: string } | { ok: false; error: string } {
  const taka = isTakaCurrency(input);
  const parsed = parsePositiveExchangeRate(input.exchangeRate);
  if (taka) {
    if (parsed == null) {
      return { ok: false, error: EURO_RATE_REQUIRED_MESSAGE };
    }
    return { ok: true, exchangeRate: String(input.exchangeRate).trim() };
  }
  return { ok: true, exchangeRate: parsed != null ? String(input.exchangeRate).trim() : "1" };
}
