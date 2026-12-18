import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { AccessUser } from "@/lib/auth/permissions";
import { pool } from "@/lib/db";
import {
  canManageNotificationChannels,
  maskSecret,
  validateEmailConfigInput,
  validateSmsConfigInput,
  type EmailChannelConfig,
  type EmailProviderType,
  type MaskedEmailChannelConfig,
  type MaskedSmsChannelConfig,
  type NotificationDeliveryLogEntry,
  type SmsChannelConfig,
  type SmsProviderType,
} from "@/lib/notification-channels";
import { writeAudit } from "@/server/audit";

export const CONFIG_ENTITY_TYPE = "notification_channel_config";
export const DELIVERY_ENTITY_TYPE = "notification_delivery";

function cipherKey(): Buffer {
  const base = process.env.AUTH_SECRET || "mms-notification-fallback-key";
  return createHash("sha256").update(`mms:notifications:${base}`).digest();
}

export function encryptChannelSecret(plain: string): string {
  const clean = plain.trim();
  if (!clean) return "";
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", cipherKey(), iv);
  const encrypted = Buffer.concat([cipher.update(clean, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function decryptChannelSecret(stored: string | null | undefined): string {
  const raw = (stored ?? "").trim();
  if (!raw) return "";
  if (!raw.startsWith("enc:v1:")) return raw;
  try {
    const payload = raw.slice("enc:v1:".length);
    const [ivB64, tagB64, dataB64] = payload.split(".");
    if (!ivB64 || !tagB64 || !dataB64) return "";
    const decipher = createDecipheriv("aes-256-gcm", cipherKey(), Buffer.from(ivB64, "base64url"));
    decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, "base64url")),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    return "";
  }
}

function envEmailConfig(): EmailChannelConfig {
  const apiUrl = (process.env.EMAIL_API_URL ?? "").trim();
  const smtpHost = (process.env.SMTP_HOST ?? "").trim();
  const provider: EmailProviderType =
    process.env.EMAIL_PROVIDER === "http_api" || (!smtpHost && Boolean(apiUrl)) ? "http_api" : "smtp";
  const port = Number(process.env.SMTP_PORT || 587);
  return {
    enabled: Boolean(smtpHost || apiUrl),
    provider,
    smtpHost,
    smtpPort: Number.isInteger(port) && port > 0 ? port : 587,
    smtpSecure: process.env.SMTP_SECURE === "true",
    smtpUser: (process.env.SMTP_USER ?? "").trim(),
    smtpPassword: (process.env.SMTP_PASSWORD ?? "").trim(),
    apiUrl,
    apiKey: (process.env.EMAIL_API_KEY ?? "").trim(),
    fromAddress: (process.env.SMTP_FROM || process.env.EMAIL_FROM || "MMS <noreply@mms.local>").trim(),
  };
}

function envSmsConfig(): SmsChannelConfig {
  const rawProvider = (process.env.SMS_PROVIDER ?? "").trim().toLowerCase();
  const provider: SmsProviderType =
    rawProvider === "twilio" ? "twilio" : rawProvider === "http_query" ? "http_query" : "http_json";
  const apiUrl = (process.env.SMS_API_URL ?? "").trim();
  return {
    enabled: Boolean(apiUrl),
    provider,
    apiUrl,
    apiKey: (process.env.SMS_API_KEY ?? "").trim(),
    apiSecret: (process.env.SMS_API_SECRET ?? "").trim(),
    senderId: (process.env.SMS_SENDER_ID ?? "").trim(),
    httpMethod: (process.env.SMS_HTTP_METHOD ?? "POST").toUpperCase() === "GET" ? "GET" : "POST",
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

async function loadLatestStoredConfig(channel: "email" | "sms"): Promise<Record<string, unknown> | null> {
  try {
    const res = await pool.query<{ metadata: unknown }>(
      `SELECT metadata
       FROM audit_logs
       WHERE entity_type = $1 AND entity_id = $2 AND action = 'update_config'
       ORDER BY created_at DESC, id DESC
       LIMIT 1`,
      [CONFIG_ENTITY_TYPE, channel],
    );
    return res.rows[0] ? asRecord(res.rows[0].metadata) : null;
  } catch {
    return null;
  }
}

export async function loadEffectiveEmailConfig(): Promise<EmailChannelConfig> {
  const base = envEmailConfig();
  const stored = await loadLatestStoredConfig("email");
  if (!stored) return base;
  const provider: EmailProviderType = stored.provider === "http_api" ? "http_api" : "smtp";
  const port = Number(stored.smtpPort ?? base.smtpPort);
  return {
    enabled: typeof stored.enabled === "boolean" ? stored.enabled : base.enabled,
    provider,
    smtpHost: typeof stored.smtpHost === "string" ? stored.smtpHost : base.smtpHost,
    smtpPort: Number.isInteger(port) && port > 0 ? port : 587,
    smtpSecure: typeof stored.smtpSecure === "boolean" ? stored.smtpSecure : base.smtpSecure,
    smtpUser: typeof stored.smtpUser === "string" ? stored.smtpUser : base.smtpUser,
    smtpPassword:
      typeof stored.smtpPasswordEnc === "string"
        ? decryptChannelSecret(stored.smtpPasswordEnc)
        : base.smtpPassword,
    apiUrl: typeof stored.apiUrl === "string" ? stored.apiUrl : base.apiUrl,
    apiKey:
      typeof stored.apiKeyEnc === "string"
        ? decryptChannelSecret(stored.apiKeyEnc)
        : base.apiKey,
    fromAddress: typeof stored.fromAddress === "string" ? stored.fromAddress : base.fromAddress,
  };
}

export async function loadEffectiveSmsConfig(): Promise<SmsChannelConfig> {
  const base = envSmsConfig();
  const stored = await loadLatestStoredConfig("sms");
  if (!stored) return base;
  const provider: SmsProviderType =
    stored.provider === "twilio"
      ? "twilio"
      : stored.provider === "http_query"
        ? "http_query"
        : "http_json";
  return {
    enabled: typeof stored.enabled === "boolean" ? stored.enabled : base.enabled,
    provider,
    apiUrl: typeof stored.apiUrl === "string" ? stored.apiUrl : base.apiUrl,
    apiKey:
      typeof stored.apiKeyEnc === "string"
        ? decryptChannelSecret(stored.apiKeyEnc)
        : base.apiKey,
    apiSecret:
      typeof stored.apiSecretEnc === "string"
        ? decryptChannelSecret(stored.apiSecretEnc)
        : base.apiSecret,
    senderId: typeof stored.senderId === "string" ? stored.senderId : base.senderId,
    httpMethod: stored.httpMethod === "GET" ? "GET" : "POST",
  };
}

export function toMaskedEmailConfig(config: EmailChannelConfig): MaskedEmailChannelConfig {
  return {
    enabled: config.enabled,
    provider: config.provider,
    smtpHost: config.smtpHost,
    smtpPort: config.smtpPort,
    smtpSecure: config.smtpSecure,
    smtpUser: config.smtpUser,
    apiUrl: config.apiUrl,
    fromAddress: config.fromAddress,
    hasSmtpPassword: Boolean(config.smtpPassword),
    smtpPasswordMasked: maskSecret(config.smtpPassword),
    hasApiKey: Boolean(config.apiKey),
    apiKeyMasked: maskSecret(config.apiKey),
  };
}

export function toMaskedSmsConfig(config: SmsChannelConfig): MaskedSmsChannelConfig {
  return {
    enabled: config.enabled,
    provider: config.provider,
    apiUrl: config.apiUrl,
    senderId: config.senderId,
    httpMethod: config.httpMethod,
    hasApiKey: Boolean(config.apiKey),
    apiKeyMasked: maskSecret(config.apiKey),
    hasApiSecret: Boolean(config.apiSecret),
    apiSecretMasked: maskSecret(config.apiSecret),
  };
}

export async function saveEmailChannelConfig(
  user: AccessUser,
  input: {
    enabled: boolean;
    provider: EmailProviderType;
    smtpHost: string;
    smtpPort: number;
    smtpSecure: boolean;
    smtpUser: string;
    smtpPassword?: string;
    clearSmtpPassword?: boolean;
    apiUrl: string;
    apiKey?: string;
    clearApiKey?: boolean;
    fromAddress: string;
  },
  ip: string | null,
): Promise<MaskedEmailChannelConfig> {
  if (!canManageNotificationChannels(user)) {
    throw new Error("Only Owner or Admin accounts can manage Email API settings.");
  }
  const current = await loadEffectiveEmailConfig();
  const next: EmailChannelConfig = {
    enabled: Boolean(input.enabled),
    provider: input.provider === "http_api" ? "http_api" : "smtp",
    smtpHost: input.smtpHost.trim(),
    smtpPort: Number(input.smtpPort) || 587,
    smtpSecure: Boolean(input.smtpSecure),
    smtpUser: input.smtpUser.trim(),
    smtpPassword: input.clearSmtpPassword
      ? ""
      : input.smtpPassword && input.smtpPassword.trim()
        ? input.smtpPassword.trim()
        : current.smtpPassword,
    apiUrl: input.apiUrl.trim(),
    apiKey: input.clearApiKey
      ? ""
      : input.apiKey && input.apiKey.trim()
        ? input.apiKey.trim()
        : current.apiKey,
    fromAddress: input.fromAddress.trim(),
  };

  const err = validateEmailConfigInput(next);
  if (err) throw new Error(err);

  await writeAudit({
    userId: user.id,
    action: "update_config",
    entityType: CONFIG_ENTITY_TYPE,
    entityId: "email",
    metadata: {
      enabled: next.enabled,
      provider: next.provider,
      smtpHost: next.smtpHost,
      smtpPort: next.smtpPort,
      smtpSecure: next.smtpSecure,
      smtpUser: next.smtpUser,
      smtpPasswordEnc: encryptChannelSecret(next.smtpPassword),
      apiUrl: next.apiUrl,
      apiKeyEnc: encryptChannelSecret(next.apiKey),
      fromAddress: next.fromAddress,
    },
    ip,
  });

  return toMaskedEmailConfig(next);
}

export async function saveSmsChannelConfig(
  user: AccessUser,
  input: {
    enabled: boolean;
    provider: SmsProviderType;
    apiUrl: string;
    apiKey?: string;
    clearApiKey?: boolean;
    apiSecret?: string;
    clearApiSecret?: boolean;
    senderId: string;
    httpMethod: "POST" | "GET";
  },
  ip: string | null,
): Promise<MaskedSmsChannelConfig> {
  if (!canManageNotificationChannels(user)) {
    throw new Error("Only Owner or Admin accounts can manage SMS API settings.");
  }
  const current = await loadEffectiveSmsConfig();
  const next: SmsChannelConfig = {
    enabled: Boolean(input.enabled),
    provider:
      input.provider === "twilio"
        ? "twilio"
        : input.provider === "http_query"
          ? "http_query"
          : "http_json",
    apiUrl: input.apiUrl.trim(),
    apiKey: input.clearApiKey
      ? ""
      : input.apiKey && input.apiKey.trim()
        ? input.apiKey.trim()
        : current.apiKey,
    apiSecret: input.clearApiSecret
      ? ""
      : input.apiSecret && input.apiSecret.trim()
        ? input.apiSecret.trim()
        : current.apiSecret,
    senderId: input.senderId.trim(),
    httpMethod: input.httpMethod === "GET" ? "GET" : "POST",
  };

  const err = validateSmsConfigInput(next);
  if (err) throw new Error(err);

  await writeAudit({
    userId: user.id,
    action: "update_config",
    entityType: CONFIG_ENTITY_TYPE,
    entityId: "sms",
    metadata: {
      enabled: next.enabled,
      provider: next.provider,
      apiUrl: next.apiUrl,
      apiKeyEnc: encryptChannelSecret(next.apiKey),
      apiSecretEnc: encryptChannelSecret(next.apiSecret),
      senderId: next.senderId,
      httpMethod: next.httpMethod,
    },
    ip,
  });

  return toMaskedSmsConfig(next);
}

export async function recordNotificationDelivery(entry: {
  channel: "email" | "sms";
  provider: string;
  recipient: string;
  subject: string;
  status: "sent" | "failed";
  error?: string;
  actorId?: number | null;
  actorName?: string;
  ip?: string | null;
}): Promise<void> {
  try {
    await writeAudit({
      userId: entry.actorId ?? null,
      action: entry.channel === "email" ? "send_email" : "send_sms",
      entityType: DELIVERY_ENTITY_TYPE,
      entityId: entry.channel,
      metadata: {
        channel: entry.channel,
        provider: entry.provider,
        recipient: entry.recipient.trim().slice(0, 200),
        subject: entry.subject.trim().slice(0, 200),
        status: entry.status,
        error: (entry.error ?? "").trim().slice(0, 300),
        actorName: (entry.actorName ?? "System").trim(),
      },
      ip: entry.ip ?? null,
    });
  } catch {
    // Never fail a delivery response solely because audit logging failed.
  }
}

export async function loadRecentNotificationDeliveries(limit = 20): Promise<NotificationDeliveryLogEntry[]> {
  try {
    const safeLimit = Math.min(Math.max(1, Math.floor(limit)), 100);
    const res = await pool.query<{
      id: string;
      created_at: Date | string;
      metadata: unknown;
      user_name: string | null;
    }>(
      `SELECT al.id::text AS id, al.created_at, al.metadata, u.name AS user_name
       FROM audit_logs al
       LEFT JOIN users u ON u.id = al.user_id
       WHERE al.entity_type = $1
       ORDER BY al.created_at DESC, al.id DESC
       LIMIT $2`,
      [DELIVERY_ENTITY_TYPE, safeLimit],
    );
    return res.rows.map((row) => {
      const meta = asRecord(row.metadata);
      return {
        id: row.id,
        timestamp: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
        channel: meta.channel === "sms" ? "sms" : "email",
        provider: String(meta.provider ?? ""),
        recipient: String(meta.recipient ?? ""),
        subject: String(meta.subject ?? ""),
        status: meta.status === "sent" ? "sent" : "failed",
        error: String(meta.error ?? ""),
        actorName: (row.user_name ?? "").trim() || String(meta.actorName ?? "System"),
      };
    });
  } catch {
    return [];
  }
}
