import { NextResponse } from "next/server";
import { canBrowseTable, canMutateTable } from "@/lib/auth/permissions";
import { candidateFilterSql } from "@/lib/auth/row-scope";
import { pool } from "@/lib/db";
import { getCurrentUser } from "@/server/current-user";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const allowed =
    canMutateTable(user, "candidates", "add") ||
    canMutateTable(user, "candidates", "edit") ||
    canBrowseTable(user, "candidates");
  if (!allowed) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const sp = new URL(request.url).searchParams;
  const rawCompanyId = sp.get("companyId")?.trim() ?? "";
  if (!/^[1-9]\d*$/.test(rawCompanyId)) {
    return NextResponse.json({ licenses: [] });
  }
  const companyId = Number(rawCompanyId);
  const rawExclude = sp.get("excludeCandidateId")?.trim() ?? "";
  const excludeCandidateId = /^[1-9]\d*$/.test(rawExclude) ? Number(rawExclude) : null;

  const licensesRes = await pool.query<{
    id: number;
    license_no: string | null;
    ame: string | null;
  }>(
    `SELECT id, license_no, COALESCE(ame, '') AS ame
     FROM licenses
     WHERE companier_id = $1
       AND btrim(COALESCE(status, 'A')) <> 'I'
     ORDER BY id DESC`,
    [companyId],
  );

  const licenseIds = licensesRes.rows.map((r) => Number(r.id));
  const positionsByLicense = new Map<
    number,
    Array<{ id: string; label: string; occupiedCandidates: Array<{ value: string; label: string }> }>
  >();

  if (licenseIds.length > 0) {
    const candParams: unknown[] = [];
    const scoped = candidateFilterSql(user, candParams);
    candParams.push(companyId, excludeCandidateId);
    const companyParamIdx = candParams.length - 1;
    const excludeParamIdx = candParams.length;

    const [lpRes, candRes] = await Promise.all([
      pool.query<{
        license_id: number;
        position_id: number;
        title: string | null;
        quantity: number | null;
      }>(
        `SELECT lp.license_id,
                lp.position_id,
                COALESCE(p.title, '') AS title,
                COALESCE(lp.quantity, 0) AS quantity
         FROM license_positions lp
         LEFT JOIN positions p ON p.id = lp.position_id
         WHERE lp.license_id = ANY($1::int[])
           AND COALESCE(lp.quantity, 0) > 0
         ORDER BY p.title ASC NULLS LAST, lp.id ASC`,
        [licenseIds],
      ),
      pool.query<{
        id: number;
        position_id: number;
        label: string | null;
      }>(
        `SELECT c.id,
                c.position_id,
                trim(both ' ' FROM concat_ws(' ', NULLIF('(' || c.code || ')', '()'), c.name)) AS label
         FROM candidates c
         WHERE c.id IN (SELECT id FROM candidates WHERE ${scoped})
           AND c.deleted_at IS NULL
           AND c.companier_id = $${companyParamIdx}
           AND c.position_id IS NOT NULL
           AND btrim(COALESCE(c.status, 'A')) <> 'I'
           AND UPPER(btrim(COALESCE(c.company_status, ''))) <> 'REPLACED'
           AND NOT EXISTS (
             SELECT 1
             FROM candidates rep
             WHERE rep.deleted_at IS NULL
               AND rep.companier_id = c.companier_id
               AND rep.position_id = c.position_id
               AND rep.replaced_by_candidate_id = c.id
               AND btrim(COALESCE(rep.status, 'A')) <> 'I'
           )
           AND NOT EXISTS (
             SELECT 1
             FROM audit_logs al
             WHERE al.entity_type = 'candidates'
               AND al.action = 'candidate_replacement'
               AND COALESCE(al.metadata->>'companierId', '') = c.companier_id::text
               AND COALESCE(al.metadata->>'positionId', '') = c.position_id::text
               AND (
                 CASE
                   WHEN COALESCE(al.metadata->>'mapping', '') = 'old_replaced_by_new'
                     THEN COALESCE(al.metadata->>'replacedCandidateId', '')
                   ELSE COALESCE(al.metadata->>'replacementCandidateId', '')
                 END
               ) = c.id::text
               AND NOT EXISTS (
                 SELECT 1
                 FROM audit_logs al_newer
                 WHERE al_newer.entity_type = 'candidates'
                   AND al_newer.action = 'candidate_replacement'
                   AND COALESCE(al_newer.metadata->>'companierId', '') = c.companier_id::text
                   AND COALESCE(al_newer.metadata->>'positionId', '') = c.position_id::text
                   AND (al_newer.created_at, al_newer.id) > (al.created_at, al.id)
                   AND (
                     CASE
                       WHEN COALESCE(al_newer.metadata->>'mapping', '') = 'old_replaced_by_new'
                         THEN COALESCE(al_newer.metadata->>'replacementCandidateId', '')
                       ELSE COALESCE(al_newer.metadata->>'replacedCandidateId', '')
                     END
                   ) = c.id::text
               )
           )
           AND ($${excludeParamIdx}::int IS NULL OR c.id <> $${excludeParamIdx}::int)
         ORDER BY c.name ASC NULLS LAST, c.id DESC`,
        candParams,
      ),
    ]);

    const occupiedByPos = new Map<string, Array<{ value: string; label: string }>>();
    for (const row of candRes.rows) {
      const posId = String(row.position_id);
      const list = occupiedByPos.get(posId) ?? [];
      list.push({
        value: String(row.id),
        label: (row.label ?? "").trim() || `Candidate #${row.id}`,
      });
      occupiedByPos.set(posId, list);
    }

    for (const row of lpRes.rows) {
      const lid = Number(row.license_id);
      const posId = String(row.position_id);
      const title = (row.title ?? "").trim() || `Position #${posId}`;
      const list = positionsByLicense.get(lid) ?? [];
      if (!list.some((item) => item.id === posId)) {
        list.push({
          id: posId,
          label: `${title} (${Number(row.quantity ?? 0)})`,
          occupiedCandidates: occupiedByPos.get(posId) ?? [],
        });
      }
      positionsByLicense.set(lid, list);
    }
  }

  return NextResponse.json({
    licenses: licensesRes.rows.map((row) => {
      const lid = Number(row.id);
      const no = (row.license_no ?? "").trim() || `#${lid}`;
      const ame = (row.ame ?? "").trim();
      return {
        id: String(lid),
        label: ame ? `${no} — ${ame}` : no,
        positions: positionsByLicense.get(lid) ?? [],
      };
    }),
  });
}
