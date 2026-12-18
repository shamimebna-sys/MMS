import { NextResponse } from "next/server";
import { canManageNotificationChannels } from "@/lib/notification-channels";
import { getCurrentUser, requestIp } from "@/server/current-user";
import {
  loadEffectiveEmailConfig,
  loadEffectiveSmsConfig,
  loadRecentNotificationDeliveries,
  saveEmailChannelConfig,
  saveSmsChannelConfig,
  toMaskedEmailConfig,
  toMaskedSmsConfig,
} from "@/server/notification-config";

export const dynamic = "force-dynamic";

function jsonNoStore(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return jsonNoStore({ error: "Unauthorized" }, 401);
  if (!canManageNotificationChannels(user)) return jsonNoStore({ error: "Forbidden" }, 403);

  const [email, sms, logs] = await Promise.all([
    loadEffectiveEmailConfig(),
    loadEffectiveSmsConfig(),
    loadRecentNotificationDeliveries(20),
  ]);

  return jsonNoStore({
    email: toMaskedEmailConfig(email),
    sms: toMaskedSmsConfig(sms),
    logs,
  });
}

export async function PUT(request: Request) {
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

  const channel = String(body.channel ?? "").trim().toLowerCase();
  const ip = await requestIp();

  try {
    if (channel === "email") {
      const saved = await saveEmailChannelConfig(
        user,
        {
          enabled: Boolean(body.enabled),
          provider: body.provider === "http_api" ? "http_api" : "smtp",
          smtpHost: String(body.smtpHost ?? ""),
          smtpPort: Number(body.smtpPort ?? 587),
          smtpSecure: Boolean(body.smtpSecure),
          smtpUser: String(body.smtpUser ?? ""),
          smtpPassword: typeof body.smtpPassword === "string" ? body.smtpPassword : undefined,
          clearSmtpPassword: Boolean(body.clearSmtpPassword),
          apiUrl: String(body.apiUrl ?? ""),
          apiKey: typeof body.apiKey === "string" ? body.apiKey : undefined,
          clearApiKey: Boolean(body.clearApiKey),
          fromAddress: String(body.fromAddress ?? ""),
        },
        ip,
      );
      return jsonNoStore({ ok: true, email: saved });
    }

    if (channel === "sms") {
      const saved = await saveSmsChannelConfig(
        user,
        {
          enabled: Boolean(body.enabled),
          provider:
            body.provider === "twilio"
              ? "twilio"
              : body.provider === "http_query"
                ? "http_query"
                : "http_json",
          apiUrl: String(body.apiUrl ?? ""),
          apiKey: typeof body.apiKey === "string" ? body.apiKey : undefined,
          clearApiKey: Boolean(body.clearApiKey),
          apiSecret: typeof body.apiSecret === "string" ? body.apiSecret : undefined,
          clearApiSecret: Boolean(body.clearApiSecret),
          senderId: String(body.senderId ?? ""),
          httpMethod: body.httpMethod === "GET" ? "GET" : "POST",
        },
        ip,
      );
      return jsonNoStore({ ok: true, sms: saved });
    }

    return jsonNoStore({ error: "Specify channel as 'email' or 'sms'." }, 400);
  } catch (error) {
    return jsonNoStore(
      { error: error instanceof Error ? error.message : "Could not save notification configuration." },
      400,
    );
  }
}
