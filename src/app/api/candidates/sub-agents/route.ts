import { NextResponse } from "next/server";
import { canBrowseTable, canMutateTable } from "@/lib/auth/permissions";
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
  const rawAgentId = sp.get("agentId")?.trim() ?? "";
  if (!/^[1-9]\d*$/.test(rawAgentId)) {
    return NextResponse.json({ subAgents: [] });
  }
  const requestedAgentId = Number(rawAgentId);

  if (user.roleName === "Agent" && user.agentId != null && requestedAgentId !== user.agentId) {
    return NextResponse.json({ subAgents: [] });
  }

  const params: unknown[] = [requestedAgentId];
  const clauses = [`agent_id = $1`, `deleted_at IS NULL`];

  if (user.roleName === "Sub Agent" && user.subAgentId != null) {
    params.push(user.subAgentId);
    clauses.push(`id = $${params.length}`);
  }

  const res = await pool.query<{ id: number; label: string | null }>(
    `SELECT id,
            COALESCE(
              NULLIF(
                trim(both ' ' FROM CONCAT_WS(
                  ' ',
                  CASE WHEN NULLIF(btrim(code), '') IS NULL THEN NULL ELSE '(' || btrim(code) || ')' END,
                  NULLIF(btrim(name), '')
                )),
                ''
              ),
              'Sub Agent #' || id::text
            ) AS label
     FROM sub_agents
     WHERE ${clauses.join(" AND ")}
     ORDER BY name ASC NULLS LAST, id ASC`,
    params,
  );

  return NextResponse.json({
    subAgents: res.rows.map((row) => ({
      value: String(row.id),
      label: (row.label ?? "").replace(/\s+null$/i, "").trim() || `Sub Agent #${row.id}`,
    })),
  });
}
