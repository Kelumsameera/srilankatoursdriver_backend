# Independent Email Management

## Scope

This module is implemented entirely inside the existing Next.js 16 frontend project. It does **not** modify or route email operations through the existing Express backend. Existing booking notification emails and `POST /api/internal-mail` remain unchanged. The only reuse of Express is verifying the existing admin session at `/auth/me`; no mailbox or email operation is delegated to Express.

**Express backend remained unchanged.**

## Architecture

```text
Admin UI
  → Next.js App Router Route Handlers (`/api/admin/email/**`, Node.js runtime)
    → server-only EmailProvider services
      → Titan IMAP/SMTP (ImapFlow + Nodemailer + Mailparser)
      → Gmail API (official HTTPS API + google-auth-library OAuth2)
MongoDB stores only account settings, encrypted credentials, templates, signatures, app drafts, preferences, synchronization metadata, audit logs, OAuth state and send-idempotency records. Provider mailboxes remain source of truth for messages.
```

Relevant files:

- `src/app/api/admin/email/**` secure Route Handlers.
- `src/lib/email/*.ts` server-only modules. `src/lib/email/client.ts` is browser client only and never receives secrets.
- `src/components/admin/EmailManager.tsx`, `EmailComposer.tsx`, `EmailTemplates.tsx`, `EmailSignatures.tsx`, `EmailSettings.tsx`.
- `src/features/admin/navigation.ts` adds Email Management.

## Admin authorization

Every email route verifies existing admin session server-side and requires `contacts:read` or `contacts:update`. The UI checks are not trusted. State-changing routes require same-origin `Origin`, `x-requested-with`, and no `sec-fetch-site: cross-site`. Mailbox/folder/message/draft/template/account data is account-scoped. Switching accounts clears old data and aborts stale browser requests.

## Accounts

### Account 1: Titan

Default address `info@srilankatoursdriver.com`, provider `titan`.

- IMAP `imap.titan.email:993`, TLS.
- SMTP `smtp.titan.email:465`, implicit TLS.
- `ImapFlow`, `Nodemailer`, `mailparser`.
- Mailbox password or Titan application password. Store encrypted in MongoDB or set server-only `TITAN_PASSWORD`. Never `NEXT_PUBLIC_*`.
- TLS certificate verification cannot be disabled.
- Mail server hosts are restricted to Titan endpoints. `TITAN_IMAP_PORT`, `TITAN_SMTP_PORT`, and `TITAN_*_HOST` can select provider-approved alternatives; non-Titan hosts are rejected.
- Short-lived IMAP connections; no serverless IMAP IDLE. `listFolders` discovers actual folders/special-use. UID and UIDVALIDITY are retained. Sent append is optional and checks provider state where possible.

### Account 2: Gmail

Default address `srilankatoursdriver@gmail.com`, provider `gmail`. Only this verified Gmail identity is accepted.

Official Gmail API + OAuth2:

- `GET /api/admin/email/oauth/google`
- `GET /api/admin/email/oauth/google/callback`
- `access_type=offline`, `prompt=consent`, single-use random state, PKCE S256, server-only secrets.
- Minimum scopes: `gmail.modify`, `gmail.send`, `userinfo.email`.
- Access tokens are refreshed by `google-auth-library`. Refresh token encrypted. Disconnect revokes where possible and removes credentials.
- No browser receives Gmail tokens.

## MongoDB

Uses existing server-only `MONGODB_URI`. Optional `EMAIL_MONGODB_URI`, `EMAIL_MONGODB_DB`, `EMAIL_MONGODB_DB`. Collections:

- `email_accounts`
- `email_oauth_states`
- `email_templates`
- `email_signatures`
- `email_drafts`
- `email_preferences`
- `email_sync_state`
- `email_audit_logs`
- `email_send_idempotency`
- `email_rate_limits`

Indexes are created idempotently. No entire mailbox duplication. No unnecessary email body/attachment storage. Audit logs exclude credentials, tokens, private bodies and attachment contents. Application drafts are account-scoped; provider Drafts remain visible.

## Credential encryption

`EMAIL_ENCRYPTION_KEY` is server-only. AES-256-GCM; unique 12-byte random IV per secret; authentication tag; versioned payload; key ID. Key material outside MongoDB. Rotation support:

- `EMAIL_ENCRYPTION_KEY_PREVIOUS` comma-separated previous keys; or
- `EMAIL_ENCRYPTION_KEYS` JSON `{"keyId":"key",...}`.

Current key encrypts new secrets; previous keys can decrypt. Never commit real values.

## Environment

See `.env.example`. Complete server-only example (no real secrets):

```dotenv
MONGODB_URI=
EMAIL_MONGODB_URI=
EMAIL_MONGODB_DB=
EMAIL_ENCRYPTION_KEY=
EMAIL_ENCRYPTION_KEY_PREVIOUS=
EMAIL_ENCRYPTION_KEYS=
EMAIL_MODULE_ENABLED=true

TITAN_EMAIL=info@srilankatoursdriver.com
TITAN_PASSWORD=
TITAN_IMAP_HOST=imap.titan.email
TITAN_IMAP_PORT=993
TITAN_SMTP_HOST=smtp.titan.email
TITAN_SMTP_PORT=465

GMAIL_EMAIL=srilankatoursdriver@gmail.com
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REDIRECT_URI=https://www.srilankatoursdriver.com/api/admin/email/oauth/google/callback

EMAIL_AI_ENABLED=false
EMAIL_AI_DATA_COMPLIANCE_CONFIRMED=false
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.8-flash
GEMINI_FALLBACK_MODELS=gemini-flash-latest,gemini-flash-lite-latest
```

Existing admin-session secrets remain in their existing configuration. `REVALIDATE_SECRET` is still only for existing revalidation/booking mail relay; email management does not use `/api/internal-mail`. No `NEXT_PUBLIC_*` email credential.

## Route inventory

Base `/api/admin/email`. All dynamic; `runtime=nodejs`; no private caching.

- `GET/POST /accounts`; `PATCH/DELETE /accounts/[accountId]`
- `GET/POST /accounts/[accountId]/folders`; `PATCH/DELETE /accounts/[accountId]/folders/[folderId]`
- `GET /accounts/[accountId]/messages`; `GET/PATCH /accounts/[accountId]/messages/[messageId]`
- `POST /accounts/[accountId]/send`
- `POST /accounts/[accountId]/reply`
- `POST /accounts/[accountId]/forward`
- `POST /accounts/[accountId]/messages/[messageId]/resend`
- `GET /accounts/[accountId]/messages/[messageId]/attachments/[attachmentId]`
- `GET/POST /accounts/[accountId]/drafts`; `GET/PATCH/DELETE /accounts/[accountId]/drafts/[draftId]`
- `POST /accounts/[accountId]/test-connection`
- `POST /accounts/[accountId]/disconnect`
- `POST /accounts/[accountId]/sync`
- `GET/PATCH /accounts/[accountId]/preferences`
- `GET/POST /accounts/[accountId]/signature`
- `GET/POST /api/admin/email/templates`; `PATCH/DELETE /api/admin/email/templates/[templateId]`
- `GET /api/admin/email/oauth/google`; `GET /api/admin/email/oauth/google/callback`
- `POST /api/admin/email/ai`

Message `PATCH` actions: read, unread, starred, unstarred, archive, trash, restore, delete (requires `confirmed:true`), spam, move. Folder listing/message operations use provider semantics; unsupported features are reported rather than simulated.

## Features

- Independent inboxes; never merged.
- Folders, labels/custom folders, starred, archive, spam, trash restore, bulk selection, search, advanced filters, date range, pagination, manual refresh, controlled visible-page polling, unread counts, request cancellation, notifications preferences. Browser notifications require explicit permission.
- Read HTML/plain text, sender/recipient/CC/date, conversation thread, remote tracking images blocked, safe HTML sanitization, no active content/scripts/forms/objects, safe links.
- Compose from selected account; To/CC/BCC; multiple recipients; subject; rich text; plain-text alternative; attachments/drag/drop-capable input where UI permits; inline images; safe template variables; signature; draft auto-save/restore; discard; minimize/maximize/fullscreen; unsaved protection; progress/errors.
- Reply defaults to receiving account; reply-all excludes self; forward includes downloaded original attachments where provider permits; `Message-ID`, `In-Reply-To`, `References`, `threadId`; correct Sent provider where possible; no duplicate Sent append; **provider acceptance is not inbox delivery confirmation**.
- Explicit confirmation and stable `Idempotency-Key`. No automatic retry after ambiguous/partial sending. No duplicate submissions. Previously sent message `/resend` also requires `confirmed:true` and a fresh idempotency key.
- Attachment safety: no execution, sanitized filename/MIME, no untrusted remote fetch, no public attachment URLs, auth check, `nosniff`, `Content-Disposition`, sandbox CSP. No permanent MongoDB attachment storage. No persistent local filesystem. Hosting request-size and provider limits enforced; 25 MB module total/25 files default.
- Templates: safe allow-listed variables, preview-ready editable output, account-specific/shared. See `SAFE_TEMPLATE_VARIABLES`. No unverified pricing/booking/payment injection.
- Independent account signatures; sanitized HTML; correct account selection.
- Conservative classification; no automatic destructive action. Optional AI assistant requires explicit `EMAIL_AI_ENABLED=true` and `EMAIL_AI_DATA_COMPLIANCE_CONFIRMED=true`; incoming content is untrusted; PII minimized; output editable and **never auto-sent**. Review Google API user data policies and Gmail restricted-scope requirements.
- Rate limiting is durable MongoDB. Sensitive logs redacted.

## Vercel

Node.js runtime. No persistent local filesystem, no in-memory security state, no permanent IMAP IDLE, no local attachment temp. Short-lived connections and cleanup. Private `no-store`. Request size, function duration, response size, streaming and attachment limits are constrained; 25 MB module limit may be stricter than provider/hosting limits. Gmail API is HTTPS. Vercel outbound SMTP/IMAP restrictions must be verified in the target environment. **If Titan SMTP/IMAP is blocked, module reports blocker; it does not silently use Express, modify backend, or claim sending works.** Suitable independent hosting/provider HTTPS alternative would require approval and separate infrastructure. No production deployment is performed.

## Google Cloud manual configuration

1. Create/select Google Cloud project; enable Gmail API.
2. Configure OAuth consent screen, test users, publishing status; satisfy Google verification and restricted-scope requirements.
3. Create OAuth Web application client; set `GOOGLE_CLIENT_ID`, server-only `GOOGLE_CLIENT_SECRET`, exact `GOOGLE_REDIRECT_URI`.
4. Authorized redirect URI `https://www.srilankatoursdriver.com/api/admin/email/oauth/google/callback` (and local test equivalent).
5. Connect only `srilankatoursdriver@gmail.com`; revoke app access if refresh token missing; never broaden scopes unnecessarily.
6. Respect Google API user data policies; disable AI processing unless compliance confirmed.

## Titan manual configuration

1. Verify Titan account and hosts/ports; enable third-party access/app password where required.
2. `TITAN_EMAIL=info@srilankatoursdriver.com`; server-only password/app password. Or connect account in UI.
3. `POST test-connection` checks IMAP + SMTP TLS/auth without sending. No TLS disable.
4. Choose append-to-Sent only if provider does not already store sent messages. No claim of confirmed delivery.

## Testing

```bash
cd frontend
npm install
npm run typecheck
npm run lint
npm run build
```

No live email is sent by build/typecheck. Automated provider tests should use mocks. Live Titan/Gmail test only with authorized credentials and approved test recipients; verify provider acceptance separately from inbox delivery; do not send test email to customers without approval.

## Known limitations / manual setup

- No live provider credentials, Google Cloud setup, MongoDB, Titan app password, or Vercel env values are provisioned. No live connection/sending verification performed. No production secrets changed. No deployment.
- Provider differences (folder names, label semantics, trash behavior, sent sync, attachment limits, UIDVALIDITY) are surfaced; unsupported operations not simulated.
- SMTP acceptance is not confirmed recipient delivery. Partial/ambiguous sends are not auto-retried; check provider before retry.
- Browser notifications require user permission; no background service worker installed.
- PDF/image attachment preview is intentionally conservative; downloads require auth; no active content.
- Existing public site and Express booking notifications are untouched.
