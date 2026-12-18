import { NextResponse } from "next/server";
import { canManageNotificationChannels } from "@/lib/notification-channels";
import { getCurrentUser, requestIp } from "@/server/current-user";
import { sendSystemEmail } from "@/server/notifications-service";

export const dynamic = "force-dynamic";

function jsonNoStore(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return jsonNoStore({ error: "Unauthorized" }, 401);
  if (!canManageNotificationChannels(user)) return jsonNoStore({ error: "Forbidden" }, 403);

  let body: Record<string, unknown>;
  try {
    const parsed = (await request.json()) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return jsonNoStore({ error: "Invalid request payload." }, 400);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return jsonNoStore({ error: "Invalid JSON payload." }, 400);
  }

  const result = await sendSystemEmail({
    to: String(body.to ?? ""),
    subject: String(body.subject ?? ""),
    text: String(body.text ?? ""),
    html: typeof body.html === "string" ? body.html : undefined,
    actorId: user.id,
    actorName: user.name || "Admin",
    ip: await requestIp(),
  });

  if (!result.ok) {
    return jsonNoStore({ ok: false, error: result.error, provider: result.provider }, 400);
  }
  return jsonNoStore({ ok: true, provider: result.provider });
}
