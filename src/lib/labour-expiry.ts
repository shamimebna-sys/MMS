export type LabourExpiryTier = "expired" | "within15" | "within30" | "within60" | null;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})/;

/** Whole days from today (date-only) to the expiry date. Null when there is no valid date. */
export function labourDaysRemaining(expire: string | null | undefined, now: Date = new Date()): number | null {
  const match = ISO_DATE.exec((expire ?? "").trim());
  if (!match) return null;
  const [, y, m, d] = match;
  const expiry = Date.UTC(Number(y), Number(m) - 1, Number(d));
  if (Number.isNaN(expiry)) return null;
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((expiry - today) / 86_400_000);
}

/** Row highlight tier. More than 60 days, or no date, returns null (default row). */
export function labourExpiryTier(expire: string | null | undefined, now: Date = new Date()): LabourExpiryTier {
  const days = labourDaysRemaining(expire, now);
  if (days == null) return null;
  if (days < 0) return "expired";
  if (days <= 15) return "within15";
  if (days <= 30) return "within30";
  if (days <= 60) return "within60";
  return null;
}

/**
 * Default PostgreSQL ORDER BY for /records/candidates pagination:
 * 1. Expired labour expiration (< CURRENT_DATE), earliest first
 * 2. 60-day remaining window (31..60 days), soonest first
 * 3. 15-day remaining window (0..15 days), soonest first
 * 4. 30-day remaining window (16..30 days), soonest first
 * 5. Payment status Pending (flight exists, no approved 'A' payment)
 * 6. Active candidates
 * 7. Inactive and all other remaining candidates (id DESC)
 */
export const CANDIDATE_BOARD_ORDER_BY = `
  CASE
    WHEN latest_lc.expire_date < CURRENT_DATE THEN 1
    WHEN (latest_lc.expire_date - CURRENT_DATE) BETWEEN 31 AND 60 THEN 2
    WHEN (latest_lc.expire_date - CURRENT_DATE) BETWEEN 0 AND 15 THEN 3
    WHEN (latest_lc.expire_date - CURRENT_DATE) BETWEEN 16 AND 30 THEN 4
    WHEN EXISTS (SELECT 1 FROM flight_schedules f WHERE f.candidate_id = c.id)
      AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.candidate_id = c.id AND btrim(COALESCE(p.status, '')) = 'A')
      THEN 5
    WHEN UPPER(btrim(COALESCE(c.status, ''))) IN ('A', 'ACTIVE') THEN 6
    ELSE 7
  END ASC,
  CASE
    WHEN latest_lc.expire_date IS NOT NULL AND (latest_lc.expire_date - CURRENT_DATE) <= 60
      THEN latest_lc.expire_date
    ELSE NULL
  END ASC NULLS LAST,
  c.id DESC
`;
