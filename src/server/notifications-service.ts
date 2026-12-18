import nodemailer from "nodemailer";
import {
  isValidEmailAddress,
  isValidHttpUrl,
  isValidPhoneNumber,
  redactSecrets,
} from "@/lib/notification-channels";
import {
  loadEffectiveEmailConfig,
  loadEffectiveSmsConfig,
  recordNotificationDelivery,
} from "@/server/notification-config";

export type NotificationSendResult =
  | { ok: true; channel: "email" | "sms"; provider: string }
  | { ok: false; channel: "email" | "sms"; provider: string; error: string };

const FETCH_TIMEOUT_MS = 15_000;

export async function sendSystemEmail(input: {
  to: string;
  subject: string;
  text: string;
  html?: string;
  actorId?: number | null;
  actorName?: string;
  ip?: string | null;
}): Promise<NotificationSendResult> {
  const to = input.to.trim();
  const subject = input.subject.trim();
  const text = input.text.trim();
  const config = await loadEffectiveEmailConfig();

  const fail = async (error: string): Promise<NotificationSendResult> => {
    const safeError = redactSecrets(error, [config.smtpPassword, config.apiKey, config.smtpUser]);
    await recordNotificationDelivery({
      channel: "email",
      provider: config.provider,
      recipient: to,
      subject,
      status: "failed",
      error: safeError,
      actorId: input.actorId,
      actorName: input.actorName,
      ip: input.ip,
    });
    return { ok: false, channel: "email", provider: config.provider, error: safeError };
  };

  if (!isValidEmailAddress(to)) return fail("Enter a valid recipient email address.");
  if (!subject) return fail("Email subject is required.");
  if (!text) return fail("Email message body is required.");
  if (!config.enabled) return fail("Email API is currently disabled in Owner/Admin settings.");

  try {
    if (config.provider === "smtp") {
      if (!config.smtpHost) return fail("SMTP host is not configured.");
      const transport = nodemailer.createTransport({
        host: config.smtpHost,
        port: config.smtpPort,
        secure: config.smtpSecure,
        auth: config.smtpUser ? { user: config.smtpUser, pass: config.smtpPassword } : undefined,
      });
      await transport.sendMail({
        from: config.fromAddress || "MMS <noreply@mms.local>",
        to,
        subject,
        text,
        html: input.html,
      });
    } else {
      if (!isValidHttpUrl(config.apiUrl)) return fail("Email HTTP API URL is not configured.");
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`;
      const response = await fetch(config.apiUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({
          from: config.fromAddress || "MMS <noreply@mms.local>",
          to,
          subject,
          text,
          ...(input.html ? { html: input.html } : {}),
        }),
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!response.ok) {
        const bodyText = await response.text().catch(() => "");
        return fail(`Email API returned HTTP ${response.status}${bodyText ? `: ${bodyText.slice(0, 160)}` : ""}`);
      }
    }

    await recordNotificationDelivery({
      channel: "email",
      provider: config.provider,
      recipient: to,
      subject,
      status: "sent",
      actorId: input.actorId,
      actorName: input.actorName,
      ip: input.ip,
    });
    return { ok: true, channel: "email", provider: config.provider };
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Email delivery failed.");
  }
}

export async function sendSystemSms(input: {
  to: string;
  message: string;
  actorId?: number | null;
  actorName?: string;
  ip?: string | null;
}): Promise<NotificationSendResult> {
  const to = input.to.trim();
  const message = input.message.trim();
  const config = await loadEffectiveSmsConfig();

  const fail = async (error: string): Promise<NotificationSendResult> => {
    const safeError = redactSecrets(error, [config.apiKey, config.apiSecret]);
    await recordNotificationDelivery({
      channel: "sms",
      provider: config.provider,
      recipient: to,
      subject: message.slice(0, 80),
      status: "failed",
      error: safeError,
      actorId: input.actorId,
      actorName: input.actorName,
      ip: input.ip,
    });
    return { ok: false, channel: "sms", provider: config.provider, error: safeError };
  };

  if (!isValidPhoneNumber(to)) return fail("Enter a valid recipient phone number.");
  if (!message) return fail("SMS message text is required.");
  if (message.length > 1000) return fail("SMS message is too long (max 1000 characters).");
  if (!config.enabled) return fail("SMS API is currently disabled in Owner/Admin settings.");
  if (!isValidHttpUrl(config.apiUrl)) return fail("SMS API endpoint URL is not configured.");

  try {
    let response: Response;
    if (config.provider === "twilio") {
      if (!config.apiKey || !config.apiSecret) {
        return fail("Twilio Account SID and Auth Token are required.");
      }
      const basicAuth = Buffer.from(`${config.apiKey}:${config.apiSecret}`).toString("base64");
      const body = new URLSearchParams({
        To: to,
        From: config.senderId,
        Body: message,
      });
      response = await fetch(config.apiUrl, {
        method: "POST",
        headers: {
          Authorization: `Basic ${basicAuth}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: body.toString(),
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
    } else if (config.provider === "http_query") {
      const params = new URLSearchParams();
      if (config.apiKey) params.set("api_key", config.apiKey);
      if (config.senderId) params.set("senderid", config.senderId);
      params.set("number", to);
      params.set("to", to);
      params.set("message", message);
      if (config.httpMethod === "GET") {
        const target = new URL(config.apiUrl);
        for (const [key, value] of params.entries()) target.searchParams.set(key, value);
        response = await fetch(target.toString(), {
          method: "GET",
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
      } else {
        response = await fetch(config.apiUrl, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: params.toString(),
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
      }
    } else {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`;
      response = await fetch(config.apiUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({
          to,
          message,
          sender_id: config.senderId || undefined,
          api_key: config.apiKey || undefined,
        }),
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
    }

    if (!response.ok) {
      const bodyText = await response.text().catch(() => "");
      return fail(`SMS API returned HTTP ${response.status}${bodyText ? `: ${bodyText.slice(0, 160)}` : ""}`);
    }

    await recordNotificationDelivery({
      channel: "sms",
      provider: config.provider,
      recipient: to,
      subject: message.slice(0, 80),
      status: "sent",
      actorId: input.actorId,
      actorName: input.actorName,
      ip: input.ip,
    });
    return { ok: true, channel: "sms", provider: config.provider };
  } catch (error) {
    return fail(error instanceof Error ? error.message : "SMS delivery failed.");
  }
}
