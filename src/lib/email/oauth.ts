import "server-only";
import { createHash } from "node:crypto";
import { OAuth2Client, CodeChallengeMethod } from "google-auth-library";
import { ensureDefaultAccounts, setGmailRefreshToken } from "./accounts";
import { emailCollection, ensureEmailIndexes, getEmailDb } from "./mongo";
import { randomToken } from "./crypto";
import { googleOAuthConfig, GMAIL_EMAIL } from "./env";
import { recordEmailAudit } from "./audit";
import type { EmailAdmin } from "./auth";

const GMAIL_SCOPES = [
  "https://www.googleapis.com/auth/gmail.modify",
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/userinfo.email",
];

interface OAuthStateDoc {
  _id: string;
  state: string;
  accountId: string;
  adminUserId: string;
  codeVerifier: string;
  expiresAt: Date;
  createdAt: Date;
}

export async function startGoogleOAuth(admin: EmailAdmin): Promise<string> {
  const config = googleOAuthConfig();
  if (!config.clientId || !config.clientSecret || !config.redirectUri) throw new Error("Google OAuth is not configured");
  await ensureEmailIndexes();
  await ensureDefaultAccounts();
  const db = await getEmailDb();
  const account = await db.collection<{ _id: string; emailAddress: string }>("email_accounts").findOne({ provider: "gmail", emailAddress: GMAIL_EMAIL });
  if (!account) throw new Error("Gmail account record not found");
  const state = randomToken(32);
  const codeVerifier = randomToken(32);
  const codeChallenge = createHash("sha256").update(codeVerifier).digest("base64url");
  await (await emailCollection<OAuthStateDoc>("email_oauth_states")).insertOne({
    _id: randomToken(16),
    state,
    accountId: account._id,
    adminUserId: admin.id,
    codeVerifier,
    expiresAt: new Date(Date.now() + 10 * 60_000),
    createdAt: new Date(),
  });
  const client = new OAuth2Client(config.clientId, config.clientSecret, config.redirectUri);
  return client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: GMAIL_SCOPES,
    state,
    include_granted_scopes: true,
    code_challenge: codeChallenge,
    code_challenge_method: CodeChallengeMethod.S256,
    login_hint: GMAIL_EMAIL,
  });
}

export async function completeGoogleOAuth(admin: EmailAdmin, input: { state: string; code: string }): Promise<void> {
  const config = googleOAuthConfig();
  if (!config.clientId || !config.clientSecret || !config.redirectUri) throw new Error("Google OAuth is not configured");
  await ensureEmailIndexes();
  const states = await emailCollection<OAuthStateDoc>("email_oauth_states");
  const record = await states.findOne({ state: input.state });
  if (!record || record.expiresAt.getTime() < Date.now() || record.adminUserId !== admin.id) throw new Error("Invalid or expired OAuth state");
  // Single-use state.
  await states.deleteOne({ _id: record._id });

  const client = new OAuth2Client(config.clientId, config.clientSecret, config.redirectUri);
  const tokenResponse = await client.getToken({ code: input.code, codeVerifier: record.codeVerifier });
  const tokens = tokenResponse.tokens;
  if (!tokens.refresh_token) throw new Error("Google did not return a refresh token; revoke app access and reconnect with consent");
  client.setCredentials(tokens);
  const profileResponse = await client.request<{ email?: string; verified_email?: boolean }>({ url: "https://www.googleapis.com/oauth2/v2/userinfo" });
  const email = profileResponse.data.email?.toLowerCase();
  if (!email || email !== GMAIL_EMAIL) throw new Error("Unexpected Gmail account; only srilankatoursdriver@gmail.com may be connected");
  if (profileResponse.data.verified_email === false) throw new Error("Gmail address is not verified");
  await setGmailRefreshToken(record.accountId, tokens.refresh_token, email);
  await recordEmailAudit({ accountId: record.accountId, action: "oauth.connect", summary: "Gmail OAuth connected" }, admin);
}

export async function revokeGoogleToken(refreshToken: string): Promise<void> {
  const config = googleOAuthConfig();
  const client = new OAuth2Client(config.clientId, config.clientSecret, config.redirectUri);
  await client.revokeToken(refreshToken);
}
