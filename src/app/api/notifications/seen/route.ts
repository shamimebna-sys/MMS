import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { getCurrentUser } from "@/server/current-user";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  let id: number | null = null;
  try {
    const body = (await request.json()) as { id?: unknown };
    const parsed = Number(body?.id);
    if (Number.isInteger(parsed) && parsed > 0) id = parsed;
  } catch {
    id = null;
  }
  if (id == null) {
    return NextResponse.json({ error: "Invalid notification id" }, { status: 400 });
  }
  await pool.query(
    `UPDATE notifications
     SET is_seen = 'Y', updated_at = NOW()
     WHERE id = $1 AND user_id = $2`,
    [id, user.id],
  );
  return NextResponse.json({ ok: true });
}
