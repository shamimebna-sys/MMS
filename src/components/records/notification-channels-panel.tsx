"use client";

import { useState } from "react";
import { StatusPill } from "@/components/records/listing-frame";
import type {
  EmailProviderType,
  MaskedEmailChannelConfig,
  MaskedSmsChannelConfig,
  NotificationDeliveryLogEntry,
  SmsProviderType,
} from "@/lib/notification-channels";

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-GB", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
}

export function NotificationChannelsPanel({
  initialEmail,
  initialSms,
  initialLogs,
}: {
  initialEmail: MaskedEmailChannelConfig;
  initialSms: MaskedSmsChannelConfig;
  initialLogs: NotificationDeliveryLogEntry[];
}) {
  const [email, setEmail] = useState(initialEmail);
  const [smtpPassword, setSmtpPassword] = useState("");
  const [emailApiKey, setEmailApiKey] = useState("");
  const [emailStatus, setEmailStatus] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [savingEmail, setSavingEmail] = useState(false);

  const [testEmailTo, setTestEmailTo] = useState("");
  const [testEmailSubject, setTestEmailSubject] = useState("MMS Email API Test");
  const [testEmailBody, setTestEmailBody] = useState("This is a test email from the MMS Owner/Admin panel.");
  const [testingEmail, setTestingEmail] = useState(false);
  const [testEmailStatus, setTestEmailStatus] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const [sms, setSms] = useState(initialSms);
  const [smsApiKey, setSmsApiKey] = useState("");
  const [smsApiSecret, setSmsApiSecret] = useState("");
  const [smsStatus, setSmsStatus] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [savingSms, setSavingSms] = useState(false);

  const [testSmsTo, setTestSmsTo] = useState("");
  const [testSmsMessage, setTestSmsMessage] = useState("This is a test SMS from the MMS Owner/Admin panel.");
  const [testingSms, setTestingSms] = useState(false);
  const [testSmsStatus, setTestSmsStatus] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const [logs, setLogs] = useState<NotificationDeliveryLogEntry[]>(initialLogs);

  async function refreshLogs() {
    try {
      const res = await fetch("/api/notifications/config", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { logs?: NotificationDeliveryLogEntry[] };
      if (Array.isArray(data.logs)) setLogs(data.logs);
    } catch {
      // Ignore refresh failure
    }
  }

  async function saveEmail(event: React.FormEvent) {
    event.preventDefault();
    setSavingEmail(true);
    setEmailStatus(null);
    try {
      const res = await fetch("/api/notifications/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channel: "email",
          enabled: email.enabled,
          provider: email.provider,
          smtpHost: email.smtpHost,
          smtpPort: email.smtpPort,
          smtpSecure: email.smtpSecure,
          smtpUser: email.smtpUser,
          smtpPassword: smtpPassword || undefined,
          apiUrl: email.apiUrl,
          apiKey: emailApiKey || undefined,
          fromAddress: email.fromAddress,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; email?: MaskedEmailChannelConfig; error?: string };
      if (!res.ok || !data.ok || !data.email) {
        setEmailStatus({ tone: "err", text: data.error || "Could not save Email API settings." });
      } else {
        setEmail(data.email);
        setSmtpPassword("");
        setEmailApiKey("");
        setEmailStatus({ tone: "ok", text: "Email API configuration saved." });
      }
    } catch {
      setEmailStatus({ tone: "err", text: "Network error while saving Email API settings." });
    } finally {
      setSavingEmail(false);
    }
  }

  async function sendTestEmail(event: React.FormEvent) {
    event.preventDefault();
    setTestingEmail(true);
    setTestEmailStatus(null);
    try {
      const res = await fetch("/api/notifications/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: testEmailTo,
          subject: testEmailSubject,
          text: testEmailBody,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; provider?: string };
      if (!res.ok || !data.ok) {
        setTestEmailStatus({ tone: "err", text: data.error || "Test email failed." });
      } else {
        setTestEmailStatus({ tone: "ok", text: `Test email sent via ${data.provider || email.provider}.` });
      }
      await refreshLogs();
    } catch {
      setTestEmailStatus({ tone: "err", text: "Network error while sending test email." });
    } finally {
      setTestingEmail(false);
    }
  }

  async function saveSms(event: React.FormEvent) {
    event.preventDefault();
    setSavingSms(true);
    setSmsStatus(null);
    try {
      const res = await fetch("/api/notifications/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channel: "sms",
          enabled: sms.enabled,
          provider: sms.provider,
          apiUrl: sms.apiUrl,
          apiKey: smsApiKey || undefined,
          apiSecret: smsApiSecret || undefined,
          senderId: sms.senderId,
          httpMethod: sms.httpMethod,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; sms?: MaskedSmsChannelConfig; error?: string };
      if (!res.ok || !data.ok || !data.sms) {
        setSmsStatus({ tone: "err", text: data.error || "Could not save SMS API settings." });
      } else {
        setSms(data.sms);
        setSmsApiKey("");
        setSmsApiSecret("");
        setSmsStatus({ tone: "ok", text: "SMS API configuration saved." });
      }
    } catch {
      setSmsStatus({ tone: "err", text: "Network error while saving SMS API settings." });
    } finally {
      setSavingSms(false);
    }
  }

  async function sendTestSms(event: React.FormEvent) {
    event.preventDefault();
    setTestingSms(true);
    setTestSmsStatus(null);
    try {
      const res = await fetch("/api/notifications/sms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: testSmsTo,
          message: testSmsMessage,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; provider?: string };
      if (!res.ok || !data.ok) {
        setTestSmsStatus({ tone: "err", text: data.error || "Test SMS failed." });
      } else {
        setTestSmsStatus({ tone: "ok", text: `Test SMS sent via ${data.provider || sms.provider}.` });
      }
      await refreshLogs();
    } catch {
      setTestSmsStatus({ tone: "err", text: "Network error while sending test SMS." });
    } finally {
      setTestingSms(false);
    }
  }

  return (
    <div className="mt-6 space-y-5">
      {/* Email API Configuration & Test Send */}
      <section className="record-card">
        <div className="record-card-body space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="record-section-title">Email API Configuration</h2>
              <p className="record-section-copy">
                Configure SMTP or HTTP Email API credentials and send a test email. Secrets are encrypted at rest and masked.
              </p>
            </div>
            <StatusPill value={email.enabled ? "Active" : "Inactive"} />
          </div>

          {emailStatus ? (
            <p className={emailStatus.tone === "ok" ? "record-success" : "record-alert"} role="status">
              {emailStatus.text}
            </p>
          ) : null}

          <form onSubmit={saveEmail} className="space-y-4">
            <div className="record-grid">
              <div className="record-field">
                <label htmlFor="email-enabled" className="record-label">
                  Channel Status
                </label>
                <div className="record-check">
                  <input
                    id="email-enabled"
                    type="checkbox"
                    checked={email.enabled}
                    onChange={(e) => setEmail((prev) => ({ ...prev, enabled: e.target.checked }))}
                    className="h-4 w-4 rounded accent-[var(--rc-red)]"
                  />
                  <span>Enable Email API</span>
                </div>
              </div>

              <div className="record-field">
                <label htmlFor="email-provider" className="record-label">
                  Provider
                </label>
                <select
                  id="email-provider"
                  value={email.provider}
                  onChange={(e) => setEmail((prev) => ({ ...prev, provider: e.target.value as EmailProviderType }))}
                  className="control"
                >
                  <option value="smtp">SMTP Server</option>
                  <option value="http_api">HTTP Email API (JSON + Bearer)</option>
                </select>
              </div>

              <div className="record-field">
                <label htmlFor="email-from" className="record-label">
                  From Address
                </label>
                <input
                  id="email-from"
                  type="text"
                  value={email.fromAddress}
                  onChange={(e) => setEmail((prev) => ({ ...prev, fromAddress: e.target.value }))}
                  placeholder="MMS <noreply@yourdomain.com>"
                  className="control"
                />
              </div>

              {email.provider === "smtp" ? (
                <>
                  <div className="record-field">
                    <label htmlFor="email-smtp-host" className="record-label">
                      SMTP Host
                    </label>
                    <input
                      id="email-smtp-host"
                      type="text"
                      value={email.smtpHost}
                      onChange={(e) => setEmail((prev) => ({ ...prev, smtpHost: e.target.value }))}
                      placeholder="smtp.example.com"
                      className="control"
                    />
                  </div>
                  <div className="record-field">
                    <label htmlFor="email-smtp-port" className="record-label">
                      SMTP Port
                    </label>
                    <input
                      id="email-smtp-port"
                      type="number"
                      min={1}
                      max={65535}
                      value={email.smtpPort}
                      onChange={(e) => setEmail((prev) => ({ ...prev, smtpPort: Number(e.target.value) || 587 }))}
                      className="control"
                    />
                  </div>
                  <div className="record-field">
                    <label htmlFor="email-smtp-secure" className="record-label">
                      TLS / SSL
                    </label>
                    <div className="record-check">
                      <input
                        id="email-smtp-secure"
                        type="checkbox"
                        checked={email.smtpSecure}
                        onChange={(e) => setEmail((prev) => ({ ...prev, smtpSecure: e.target.checked }))}
                        className="h-4 w-4 rounded accent-[var(--rc-red)]"
                      />
                      <span>Use implicit TLS (port 465)</span>
                    </div>
                  </div>
                  <div className="record-field">
                    <label htmlFor="email-smtp-user" className="record-label">
                      SMTP Username
                    </label>
                    <input
                      id="email-smtp-user"
                      type="text"
                      value={email.smtpUser}
                      onChange={(e) => setEmail((prev) => ({ ...prev, smtpUser: e.target.value }))}
                      placeholder="user@yourdomain.com"
                      autoComplete="off"
                      className="control"
                    />
                  </div>
                  <div className="record-field">
                    <label htmlFor="email-smtp-pass" className="record-label">
                      SMTP Password {email.hasSmtpPassword ? `(${email.smtpPasswordMasked})` : ""}
                    </label>
                    <input
                      id="email-smtp-pass"
                      type="password"
                      value={smtpPassword}
                      onChange={(e) => setSmtpPassword(e.target.value)}
                      placeholder={email.hasSmtpPassword ? "Leave blank to keep stored password" : "Enter SMTP password"}
                      autoComplete="new-password"
                      className="control"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div className="record-field">
                    <label htmlFor="email-api-url" className="record-label">
                      API Endpoint URL
                    </label>
                    <input
                      id="email-api-url"
                      type="url"
                      value={email.apiUrl}
                      onChange={(e) => setEmail((prev) => ({ ...prev, apiUrl: e.target.value }))}
                      placeholder="https://api.resend.com/emails"
                      className="control"
                    />
                  </div>
                  <div className="record-field">
                    <label htmlFor="email-api-key" className="record-label">
                      API Key {email.hasApiKey ? `(${email.apiKeyMasked})` : ""}
                    </label>
                    <input
                      id="email-api-key"
                      type="password"
                      value={emailApiKey}
                      onChange={(e) => setEmailApiKey(e.target.value)}
                      placeholder={email.hasApiKey ? "Leave blank to keep stored API key" : "Enter API key"}
                      autoComplete="new-password"
                      className="control"
                    />
                  </div>
                </>
              )}
            </div>

            <div className="flex justify-end">
              <button type="submit" disabled={savingEmail} className="record-save">
                {savingEmail ? "Saving..." : "Save Email Settings"}
              </button>
            </div>
          </form>

          <form onSubmit={sendTestEmail} className="border-t border-[var(--rc-line)] pt-4 space-y-3">
            <h3 className="text-[13px] font-semibold text-[var(--rc-heading)]">Send Test Email</h3>
            {testEmailStatus ? (
              <p className={testEmailStatus.tone === "ok" ? "record-success" : "record-alert"} role="status">
                {testEmailStatus.text}
              </p>
            ) : null}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <input
                type="email"
                required
                value={testEmailTo}
                onChange={(e) => setTestEmailTo(e.target.value)}
                placeholder="recipient@example.com"
                className="control"
              />
              <input
                type="text"
                required
                value={testEmailSubject}
                onChange={(e) => setTestEmailSubject(e.target.value)}
                placeholder="Subject"
                className="control"
              />
              <input
                type="text"
                required
                value={testEmailBody}
                onChange={(e) => setTestEmailBody(e.target.value)}
                placeholder="Message"
                className="control"
              />
            </div>
            <div className="flex justify-end">
              <button type="submit" disabled={testingEmail} className="listing-btn">
                {testingEmail ? "Sending..." : "Send Test Email"}
              </button>
            </div>
          </form>
        </div>
      </section>

      {/* SMS API Configuration & Test Send */}
      <section className="record-card">
        <div className="record-card-body space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="record-section-title">SMS API Configuration</h2>
              <p className="record-section-copy">
                Configure HTTP JSON, HTTP Query/Form, or Twilio SMS gateway credentials and send a test SMS.
              </p>
            </div>
            <StatusPill value={sms.enabled ? "Active" : "Inactive"} />
          </div>

          {smsStatus ? (
            <p className={smsStatus.tone === "ok" ? "record-success" : "record-alert"} role="status">
              {smsStatus.text}
            </p>
          ) : null}

          <form onSubmit={saveSms} className="space-y-4">
            <div className="record-grid">
              <div className="record-field">
                <label htmlFor="sms-enabled" className="record-label">
                  Channel Status
                </label>
                <div className="record-check">
                  <input
                    id="sms-enabled"
                    type="checkbox"
                    checked={sms.enabled}
                    onChange={(e) => setSms((prev) => ({ ...prev, enabled: e.target.checked }))}
                    className="h-4 w-4 rounded accent-[var(--rc-red)]"
                  />
                  <span>Enable SMS API</span>
                </div>
              </div>

              <div className="record-field">
                <label htmlFor="sms-provider" className="record-label">
                  Provider Mode
                </label>
                <select
                  id="sms-provider"
                  value={sms.provider}
                  onChange={(e) => setSms((prev) => ({ ...prev, provider: e.target.value as SmsProviderType }))}
                  className="control"
                >
                  <option value="http_json">HTTP JSON API (POST + Bearer)</option>
                  <option value="http_query">HTTP Query / Form Gateway</option>
                  <option value="twilio">Twilio Messages API</option>
                </select>
              </div>

              <div className="record-field">
                <label htmlFor="sms-api-url" className="record-label">
                  API Endpoint URL
                </label>
                <input
                  id="sms-api-url"
                  type="url"
                  value={sms.apiUrl}
                  onChange={(e) => setSms((prev) => ({ ...prev, apiUrl: e.target.value }))}
                  placeholder="https://sms-gateway.example.com/api/send"
                  className="control"
                />
              </div>

              <div className="record-field">
                <label htmlFor="sms-sender-id" className="record-label">
                  Sender ID / From Number
                </label>
                <input
                  id="sms-sender-id"
                  type="text"
                  value={sms.senderId}
                  onChange={(e) => setSms((prev) => ({ ...prev, senderId: e.target.value }))}
                  placeholder="MMS or +15551234567"
                  className="control"
                />
              </div>

              <div className="record-field">
                <label htmlFor="sms-api-key" className="record-label">
                  {sms.provider === "twilio" ? "Account SID" : "API Key / Token"}{" "}
                  {sms.hasApiKey ? `(${sms.apiKeyMasked})` : ""}
                </label>
                <input
                  id="sms-api-key"
                  type="password"
                  value={smsApiKey}
                  onChange={(e) => setSmsApiKey(e.target.value)}
                  placeholder={sms.hasApiKey ? "Leave blank to keep stored key" : "Enter API key / SID"}
                  autoComplete="new-password"
                  className="control"
                />
              </div>

              <div className="record-field">
                <label htmlFor="sms-api-secret" className="record-label">
                  {sms.provider === "twilio" ? "Auth Token" : "API Secret (Optional)"}{" "}
                  {sms.hasApiSecret ? `(${sms.apiSecretMasked})` : ""}
                </label>
                <input
                  id="sms-api-secret"
                  type="password"
                  value={smsApiSecret}
                  onChange={(e) => setSmsApiSecret(e.target.value)}
                  placeholder={sms.hasApiSecret ? "Leave blank to keep stored secret" : "Enter API secret"}
                  autoComplete="new-password"
                  className="control"
                />
              </div>

              {sms.provider === "http_query" ? (
                <div className="record-field">
                  <label htmlFor="sms-http-method" className="record-label">
                    HTTP Method
                  </label>
                  <select
                    id="sms-http-method"
                    value={sms.httpMethod}
                    onChange={(e) =>
                      setSms((prev) => ({ ...prev, httpMethod: e.target.value === "GET" ? "GET" : "POST" }))
                    }
                    className="control"
                  >
                    <option value="POST">POST (Form-Encoded)</option>
                    <option value="GET">GET (Query Parameters)</option>
                  </select>
                </div>
              ) : null}
            </div>

            <div className="flex justify-end">
              <button type="submit" disabled={savingSms} className="record-save">
                {savingSms ? "Saving..." : "Save SMS Settings"}
              </button>
            </div>
          </form>

          <form onSubmit={sendTestSms} className="border-t border-[var(--rc-line)] pt-4 space-y-3">
            <h3 className="text-[13px] font-semibold text-[var(--rc-heading)]">Send Test SMS</h3>
            {testSmsStatus ? (
              <p className={testSmsStatus.tone === "ok" ? "record-success" : "record-alert"} role="status">
                {testSmsStatus.text}
              </p>
            ) : null}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
              <input
                type="tel"
                required
                value={testSmsTo}
                onChange={(e) => setTestSmsTo(e.target.value)}
                placeholder="+8801XXXXXXXXX"
                className="control"
              />
              <input
                type="text"
                required
                value={testSmsMessage}
                onChange={(e) => setTestSmsMessage(e.target.value)}
                placeholder="Test SMS message"
                className="control"
              />
            </div>
            <div className="flex justify-end">
              <button type="submit" disabled={testingSms} className="listing-btn">
                {testingSms ? "Sending..." : "Send Test SMS"}
              </button>
            </div>
          </form>
        </div>
      </section>

      {/* Delivery Logs */}
      <section className="listing">
        <div className="listing-header">
          <div className="min-w-0">
            <h2 className="listing-title">Email &amp; SMS Delivery Logs</h2>
            <p className="listing-desc">Recent {logs.length} notification delivery attempt(s)</p>
          </div>
          <button type="button" onClick={refreshLogs} className="listing-btn">
            Refresh
          </button>
        </div>
        <div className="listing-table-wrap">
          <table className="listing-table">
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Channel</th>
                <th>Provider</th>
                <th>Recipient</th>
                <th>Status</th>
                <th>Details / Error</th>
                <th>Triggered By</th>
              </tr>
            </thead>
            <tbody>
              {logs.length === 0 ? (
                <tr>
                  <td className="listing-empty-cell" colSpan={7}>
                    <p className="text-[13px] font-medium text-[var(--listing-muted)]">No delivery logs recorded yet</p>
                  </td>
                </tr>
              ) : (
                logs.map((entry) => (
                  <tr key={entry.id}>
                    <td className="whitespace-nowrap font-mono text-[12px]">{formatTimestamp(entry.timestamp)}</td>
                    <td className="whitespace-nowrap uppercase text-[11.5px] font-semibold">{entry.channel}</td>
                    <td className="whitespace-nowrap text-[12px] text-[var(--listing-muted)]">{entry.provider}</td>
                    <td className="whitespace-nowrap font-mono text-[12px]">{entry.recipient}</td>
                    <td>
                      <StatusPill value={entry.status === "sent" ? "Approved" : "Rejected"} />
                    </td>
                    <td className="text-[12px] text-[var(--listing-muted)]">
                      {entry.error ? entry.error : entry.subject || "Delivered"}
                    </td>
                    <td className="whitespace-nowrap text-[12px]">{entry.actorName}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
