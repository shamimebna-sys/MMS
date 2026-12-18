import { describe, expect, it } from "vitest";
import { CANDIDATE_BOARD_ORDER_BY, labourDaysRemaining, labourExpiryTier } from "@/lib/labour-expiry";

const NOW = new Date(2026, 11, 17, 15, 30);

describe("labour expiry row tiers", () => {
  it("counts whole days using date-only comparison", () => {
    expect(labourDaysRemaining("2026-12-17", NOW)).toBe(0);
    expect(labourDaysRemaining("2026-12-16", NOW)).toBe(-1);
    expect(labourDaysRemaining("2026-12-18", NOW)).toBe(1);
    expect(labourDaysRemaining("", NOW)).toBeNull();
    expect(labourDaysRemaining(null, NOW)).toBeNull();
    expect(labourDaysRemaining("bad", NOW)).toBeNull();
  });

  it("maps remaining days to the four highlight tiers", () => {
    expect(labourExpiryTier("2026-12-16", NOW)).toBe("expired");
    expect(labourExpiryTier("2026-12-17", NOW)).toBe("within15");
    expect(labourExpiryTier("2026-12-32".replace("32", "31"), NOW)).toBe("within15");
    expect(labourExpiryTier("2027-01-01", NOW)).toBe("within15");
    expect(labourExpiryTier("2027-01-02", NOW)).toBe("within30");
    expect(labourExpiryTier("2027-01-16", NOW)).toBe("within30");
    expect(labourExpiryTier("2027-01-17", NOW)).toBe("within60");
    expect(labourExpiryTier("2027-02-15", NOW)).toBe("within60");
    expect(labourExpiryTier("2027-02-16", NOW)).toBeNull();
    expect(labourExpiryTier("", NOW)).toBeNull();
  });

  it("defines the exact SQL multi-tier default sort priority for /records/candidates", () => {
    const expiredIdx = CANDIDATE_BOARD_ORDER_BY.indexOf("latest_lc.expire_date < CURRENT_DATE THEN 1");
    const sixtyIdx = CANDIDATE_BOARD_ORDER_BY.indexOf("BETWEEN 31 AND 60 THEN 2");
    const fifteenIdx = CANDIDATE_BOARD_ORDER_BY.indexOf("BETWEEN 0 AND 15 THEN 3");
    const thirtyIdx = CANDIDATE_BOARD_ORDER_BY.indexOf("BETWEEN 16 AND 30 THEN 4");
    const pendingIdx = CANDIDATE_BOARD_ORDER_BY.indexOf("THEN 5");
    const activeIdx = CANDIDATE_BOARD_ORDER_BY.indexOf("IN ('A', 'ACTIVE') THEN 6");
    const inactiveIdx = CANDIDATE_BOARD_ORDER_BY.indexOf("ELSE 7");

    expect(expiredIdx).toBeGreaterThan(-1);
    expect(sixtyIdx).toBeGreaterThan(expiredIdx);
    expect(fifteenIdx).toBeGreaterThan(sixtyIdx);
    expect(thirtyIdx).toBeGreaterThan(fifteenIdx);
    expect(pendingIdx).toBeGreaterThan(thirtyIdx);
    expect(activeIdx).toBeGreaterThan(pendingIdx);
    expect(inactiveIdx).toBeGreaterThan(activeIdx);
    expect(CANDIDATE_BOARD_ORDER_BY).toContain("latest_lc.expire_date");
    expect(CANDIDATE_BOARD_ORDER_BY).toContain("ASC NULLS LAST");
    expect(CANDIDATE_BOARD_ORDER_BY).toContain("c.id DESC");
  });
});
