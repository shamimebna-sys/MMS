import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AccessUser } from "@/lib/auth/permissions";
import {
  canManageNotificationChannels,
  isValidEmailAddress,
  isValidHttpUrl,
  isValidPhoneNumber,
  maskSecret,
  redactSecrets,
  validateEmailConfigInput,
  validateSmsConfigInput,
} from "@/lib/notification-channels";
import { decryptChannelSecret, encryptChannelSecret } from "@/server/notification-config";

const query = vi.hoisted(() => vi.fn());
const writeAudit = vi.hoisted(() => vi.fn(async () => undefined));

vi.mock("@/lib/db", () => ({
  pool: { query },
}));

vi.mock("@/server/audit", () => ({
  writeAudit,
}));

const makeUser = (overrides: Partial<AccessUser> = {}): AccessUser => ({
  id: 1,
  name: "Owner",
  roleName: "owner",
  permissions: [],
  agentId: null,
  subAgentId: null,
  candidateId: null,
  agencierId: null,
  companierId: null,
  status: "A",
  ...overrides,
});

describe("notification channel authorization and secret handling", () => {
  it("allows only active Owner, Admin, and Super Admin accounts", () => {
    expect(canManageNotificationChannels(makeUser({ roleName: "owner" }))).toBe(true);
    expect(canManageNotificationChannels(makeUser({ roleName: "admin" }))).toBe(true);
    expect(canManageNotificationChannels(makeUser({ roleName: "sadmin" }))).toBe(true);
    expect(canManageNotificationChannels(makeUser({ roleName: "owner", status: "I" }))).toBe(false);
    expect(canManageNotificationChannels(makeUser({ roleName: "Agent", agentId: 1 }))).toBe(false);
    expect(canManageNotificationChannels(makeUser({ roleName: "Agency", agencierId: 1 }))).toBe(false);
    expect(canManageNotificationChannels(null)).toBe(false);
  });

  it("masks secrets and redacts credentials from error strings", () => {
    expect(maskSecret("")).toBe("");
    expect(maskSecret("abc")).toBe("••••");
    expect(maskSecret("sk_live_1234567890")).toBe("••••••••7890");
    expect(
      redactSecrets("Auth failed for key sk_live_secret999 on smtp", ["sk_live_secret999"]),
    ).toBe("Auth failed for key [redacted] on smtp");
  });

  it("round-trips encrypted secrets with AES-256-GCM", () => {
    const encrypted = encryptChannelSecret("my-super-secret-api-token");
    expect(encrypted.startsWith("enc:v1:")).toBe(true);
    expect(encrypted).not.toContain("my-super-secret-api-token");
    expect(decryptChannelSecret(encrypted)).toBe("my-super-secret-api-token");
    expect(decryptChannelSecret("")).toBe("");
  });
});

describe("email and SMS config validation", () => {
  it("validates email, phone, and URL formats", () => {
    expect(isValidEmailAddress("admin@example.com")).toBe(true);
    expect(isValidEmailAddress("not-an-email")).toBe(false);
    expect(isValidPhoneNumber("+8801711000000")).toBe(true);
    expect(isValidPhoneNumber("abc")).toBe(false);
    expect(isValidHttpUrl("https://api.example.com/sms")).toBe(true);
    expect(isValidHttpUrl("ftp://invalid.local")).toBe(false);
  });

  it("validates SMTP, HTTP Email API, and SMS provider requirements", () => {
    expect(
      validateEmailConfigInput({
        enabled: true,
        provider: "smtp",
        smtpHost: "",
        smtpPort: 587,
        smtpSecure: false,
        smtpUser: "",
        smtpPassword: "",
        apiUrl: "",
        apiKey: "",
        fromAddress: "MMS <noreply@example.com>",
      }),
    ).toContain("SMTP host");

    expect(
      validateEmailConfigInput({
        enabled: true,
        provider: "http_api",
        smtpHost: "",
        smtpPort: 587,
        smtpSecure: false,
        smtpUser: "",
        smtpPassword: "",
        apiUrl: "https://api.resend.com/emails",
        apiKey: "re_test_123",
        fromAddress: "MMS <noreply@example.com>",
      }),
    ).toBeNull();

    expect(
      validateSmsConfigInput({
        enabled: true,
        provider: "twilio",
        apiUrl: "https://api.twilio.com/2010-04-01/Accounts/AC123/Messages.json",
        apiKey: "AC123",
        apiSecret: "",
        senderId: "+15551234567",
        httpMethod: "POST",
      }),
    ).toContain("Twilio requires both");

    expect(
      validateSmsConfigInput({
        enabled: true,
        provider: "http_json",
        apiUrl: "https://sms.example.com/send",
        apiKey: "token_123",
        apiSecret: "",
        senderId: "MMS",
        httpMethod: "POST",
      }),
    ).toBeNull();
  });
});

describe("notification delivery service error handling and audit logging", () => {
  beforeEach(() => {
    query.mockReset();
    writeAudit.mockClear();
    query.mockResolvedValue({ rows: [], rowCount: 0 });
  });

  it("rejects invalid email/phone recipients and records a failed delivery log", async () => {
    const { sendSystemEmail, sendSystemSms } = await import("@/server/notifications-service");

    const emailRes = await sendSystemEmail({
      to: "bad-email",
      subject: "Test",
      text: "Hello",
      actorId: 1,
      actorName: "Owner",
    });
    expect(emailRes.ok).toBe(false);
    expect(writeAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "send_email",
        entityType: "notification_delivery",
        metadata: expect.objectContaining({ status: "failed", channel: "email" }),
      }),
    );

    const smsRes = await sendSystemSms({
      to: "invalid",
      message: "Hi",
      actorId: 1,
      actorName: "Owner",
    });
    expect(smsRes.ok).toBe(false);
    expect(writeAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "send_sms",
        entityType: "notification_delivery",
        metadata: expect.objectContaining({ status: "failed", channel: "sms" }),
      }),
    );
  });
});
