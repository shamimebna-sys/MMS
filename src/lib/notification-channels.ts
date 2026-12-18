import type { AccessUser } from "@/lib/auth/permissions";
import { hasFullAccess } from "@/lib/auth/permissions";

export type EmailProviderType = "smtp" | "http_api";
export type SmsProviderType = "http_json" | "http_query" | "twilio";

export type EmailChannelConfig = {
  enabled: boolean;
  provider: EmailProviderType;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPassword: string;
  apiUrl: string;
  apiKey: string;
  fromAddress: string;
};

export type SmsChannelConfig = {
  enabled: boolean;
  provider: SmsProviderType;
  apiUrl: string;
  apiKey: string;
  apiSecret: string;
  senderId: string;
  httpMethod: "POST" | "GET";
};

export type MaskedEmailChannelConfig = Omit<EmailChannelConfig, "smtpPassword" | "apiKey"> & {
  hasSmtpPassword: boolean;
  smtpPasswordMasked: string;
  hasApiKey: boolean;
  apiKeyMasked: string;
};

export type MaskedSmsChannelConfig = Omit<SmsChannelConfig, "apiKey" | "apiSecret"> & {
  hasApiKey: boolean;
  apiKeyMasked: string;
  hasApiSecret: boolean;
  apiSecretMasked: string;
};

export type NotificationDeliveryLogEntry = {
  id: string;
  timestamp: string;
  channel: "email" | "sms";
  provider: string;
  recipient: string;
  subject: string;
  status: "sent" | "failed";
  error: string;
  actorName: string;
};

export function canManageNotificationChannels(user: AccessUser | null | undefined): boolean {
  if (!user) return false;
  if (user.status && user.status !== "A") return false;
  return hasFullAccess(user);
}

export function maskSecret(raw: string | null | undefined): string {
  const clean = (raw ?? "").trim();
  if (!clean) return "";
  if (clean.length <= 4) return "••••";
  return `••••••••${clean.slice(-4)}`;
}

export function redactSecrets(detail: string, secrets: Array<string | null | undefined>): string {
  let safe = detail;
  for (const secret of secrets) {
    const clean = (secret ?? "").trim();
    if (clean && clean.length >= 3) {
      safe = safe.split(clean).join("[redacted]");
    }
  }
  return safe.slice(0, 300);
}

export function isValidEmailAddress(value: string): boolean {
  const clean = value.trim();
  return clean.length >= 5 && clean.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean);
}

export function isValidPhoneNumber(value: string): boolean {
  const clean = value.trim();
  return /^\+?[0-9][0-9\s-]{5,19}$/.test(clean);
}

export function isValidHttpUrl(value: string): boolean {
  const clean = value.trim();
  if (!clean) return false;
  try {
    const parsed = new URL(clean);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function validateEmailConfigInput(config: EmailChannelConfig): string | null {
  if (config.provider !== "smtp" && config.provider !== "http_api") {
    return "Select a valid email provider.";
  }
  if (!Number.isInteger(config.smtpPort) || config.smtpPort < 1 || config.smtpPort > 65535) {
    return "SMTP port must be between 1 and 65535.";
  }
  if (config.enabled) {
    if (config.provider === "smtp" && !config.smtpHost.trim()) {
      return "SMTP host is required when Email is enabled.";
    }
    if (config.provider === "http_api" && !isValidHttpUrl(config.apiUrl)) {
      return "A valid HTTP(S) API URL is required for HTTP Email API.";
    }
    if (!config.fromAddress.trim()) {
      return "From address is required when Email is enabled.";
    }
  } else if (config.apiUrl.trim() && !isValidHttpUrl(config.apiUrl)) {
    return "Email API URL must start with http:// or https://.";
  }
  return null;
}

export function validateSmsConfigInput(config: SmsChannelConfig): string | null {
  if (config.provider !== "http_json" && config.provider !== "http_query" && config.provider !== "twilio") {
    return "Select a valid SMS provider.";
  }
  if (config.httpMethod !== "POST" && config.httpMethod !== "GET") {
    return "SMS HTTP method must be POST or GET.";
  }
  if (config.enabled) {
    if (!isValidHttpUrl(config.apiUrl)) {
      return "A valid HTTP(S) SMS API endpoint URL is required when SMS is enabled.";
    }
    if (config.provider === "twilio" && (!config.apiKey.trim() || !config.apiSecret.trim())) {
      return "Twilio requires both Account SID (API Key) and Auth Token (API Secret).";
    }
  } else if (config.apiUrl.trim() && !isValidHttpUrl(config.apiUrl)) {
    return "SMS API URL must start with http:// or https://.";
  }
  return null;
}
