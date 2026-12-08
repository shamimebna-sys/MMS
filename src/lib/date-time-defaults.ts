function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/** Formats a Date as local YYYY-MM-DD for `<input type="date">`. */
export function formatLocalDate(now = new Date()): string {
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

/** Formats a Date as local HH:mm (or HH:mm:ss when includeSeconds is true) for `<input type="time">`. */
export function formatLocalTime(now = new Date(), includeSeconds = false): string {
  const base = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
  return includeSeconds ? `${base}:${pad2(now.getSeconds())}` : base;
}

/** Formats a Date as local YYYY-MM-DDTHH:mm for `<input type="datetime-local">`. */
export function formatLocalDateTime(now = new Date()): string {
  return `${formatLocalDate(now)}T${formatLocalTime(now, false)}`;
}

export function defaultValueForTemporalInput(
  type: "date" | "time" | "datetime-local",
  step?: string | number,
  now = new Date(),
): string {
  if (type === "date") return formatLocalDate(now);
  if (type === "datetime-local") return formatLocalDateTime(now);
  const includeSeconds = step === "1" || step === 1;
  return formatLocalTime(now, includeSeconds);
}
