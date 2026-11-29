import "server-only";

export const TITAN_EMAIL = (process.env.TITAN_EMAIL || "info@srilankatoursdriver.com").toLowerCase();
export const GMAIL_EMAIL = (process.env.GMAIL_EMAIL || "srilankatoursdriver@gmail.com").toLowerCase();

const TITAN_DEFAULT_IMAP_HOST = "imap.titan.email";
const TITAN_DEFAULT_SMTP_HOST = "smtp.titan.email";

function titanHost(value: string | undefined, fallback: string) {
  const host = (value || fallback).trim().toLowerCase();
  if (!(host === "titan.email" || host.endsWith(".titan.email"))) {
    throw new Error("Titan mail server host is not an approved Titan endpoint");
  }
  return host;
}

export function titanConfig() {
  const imapHost = titanHost(process.env.TITAN_IMAP_HOST, TITAN_DEFAULT_IMAP_HOST);
  const smtpHost = titanHost(process.env.TITAN_SMTP_HOST, TITAN_DEFAULT_SMTP_HOST);
  return {
    email: TITAN_EMAIL,
    imapHost,
    imapPort: Number(process.env.TITAN_IMAP_PORT || 993),
    smtpHost,
    smtpPort: Number(process.env.TITAN_SMTP_PORT || 465),
    // Keep TLS certificate verification enabled; there is no insecure escape hatch.
    secure: true,
  };
}

export function googleOAuthConfig() {
  return {
    clientId: process.env.GOOGLE_CLIENT_ID || "",
    clientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
    redirectUri: process.env.GOOGLE_REDIRECT_URI || "",
    gmailEmail: GMAIL_EMAIL,
  };
}

export function emailModuleEnabled() {
  return process.env.EMAIL_MODULE_ENABLED !== "false";
}

export function aiEmailEnabled() {
  return process.env.EMAIL_AI_ENABLED === "true" && Boolean(process.env.GEMINI_API_KEY) && process.env.EMAIL_AI_DATA_COMPLIANCE_CONFIRMED === "true";
}
