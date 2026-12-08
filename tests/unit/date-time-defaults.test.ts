import { describe, expect, it } from "vitest";
import {
  defaultValueForTemporalInput,
  formatLocalDate,
  formatLocalDateTime,
  formatLocalTime,
} from "@/lib/date-time-defaults";

describe("local date and time input defaults", () => {
  it("formats local YYYY-MM-DD, HH:mm, HH:mm:ss, and datetime-local values with zero-padding", () => {
    const sample = new Date(2026, 2, 7, 9, 4, 5); // 2026-03-07 09:04:05 local
    expect(formatLocalDate(sample)).toBe("2026-03-07");
    expect(formatLocalTime(sample)).toBe("09:04");
    expect(formatLocalTime(sample, true)).toBe("09:04:05");
    expect(formatLocalDateTime(sample)).toBe("2026-03-07T09:04");
  });

  it("picks the right format for date, time (with/without step=1), and datetime-local inputs", () => {
    const sample = new Date(2026, 11, 9, 14, 35, 8); // 2026-12-09 14:35:08 local
    expect(defaultValueForTemporalInput("date", undefined, sample)).toBe("2026-12-09");
    expect(defaultValueForTemporalInput("time", undefined, sample)).toBe("14:35");
    expect(defaultValueForTemporalInput("time", "1", sample)).toBe("14:35:08");
    expect(defaultValueForTemporalInput("time", 1, sample)).toBe("14:35:08");
    expect(defaultValueForTemporalInput("datetime-local", undefined, sample)).toBe("2026-12-09T14:35");
  });
});
