import { describe, expect, it } from "vitest";
import { formatExamGroupIds, parseExamGroupIds } from "@/lib/exam-groups";

describe("exam multi-group helpers", () => {
  it("parses single, comma-separated, and legacy JSON array group IDs cleanly", () => {
    expect(parseExamGroupIds("12")).toEqual(["12"]);
    expect(parseExamGroupIds("12, 15, 12, 23")).toEqual(["12", "15", "23"]);
    expect(parseExamGroupIds("[12, 15]")).toEqual(["12", "15"]);
    expect(parseExamGroupIds(["12", "15,23"])).toEqual(["12", "15", "23"]);
    expect(parseExamGroupIds("0, -5, abc, ")).toEqual([]);
    expect(parseExamGroupIds(null)).toEqual([]);
  });

  it("formats selected group IDs for persistence and returns null when empty", () => {
    expect(formatExamGroupIds("12")).toBe("12");
    expect(formatExamGroupIds("12, 15, 12")).toBe("12,15");
    expect(formatExamGroupIds("")).toBeNull();
    expect(formatExamGroupIds(null)).toBeNull();

    const tooMany = Array.from({ length: 60 }, (_, idx) => String(1000 + idx));
    expect(() => formatExamGroupIds(tooMany)).toThrow("Too many groups selected for one exam.");
  });
});
