# CRM v2: operations, payments and safe rollout

## Compatibility

Existing bookings, enquiries and customer accounts remain readable without a backfill. The legacy `pending` booking status remains valid. New workflow statuses are `deposit_paid`, `fully_paid` and `no_show`. New fields are additive; payments and conversion links are never reconstructed from guessed historical data.

Payments are append-only. Each recording request has a unique retry key. Balance and deposit due are calculated from recorded payments; no payment is charged by this application. Amounts use two decimal places and lifetime value/revenue stay separate by currency. Changing currency after recording payments is blocked. No refund/void workflow is included; review overpayments with your accounting process rather than deleting history.

Drivers use the existing `bookings` permissions. Existing vehicle-only bookings are included in dispatch conflict warnings. Driver deletion is blocked when booking history references the driver; deactivate instead. Conflicts are warnings, not a scheduling lock.

## Backfill and rollback

Back up the configured database using your normal backup procedure before applying any migration. Commands use the backend's configured database; review the target configuration privately before running them. No migration was run against the configured business database during development.

From `backend/`:

```powershell
# Dry run: counts only; no changes
npx tsx src/scripts/backfill-crm-v2.ts

# Apply: maps legacy pending -> quoted, copies quotedAmount -> totalPrice when absent
npx tsx src/scripts/backfill-crm-v2.ts --apply

# Preview backfill rollback
npx tsx src/scripts/backfill-crm-v2.ts --rollback

# Roll back untouched backfilled records
npx tsx src/scripts/backfill-crm-v2.ts --rollback --apply
```

The backfill stores original status/field-presence and version information in each booking. Repeating apply skips already backfilled records. Rollback skips records edited after backfill, and never removes payment entries or conversion records. Review `skipped` before making a rollback decision. This rolls back the backfill, not all CRM activity: a release rollback must retain support for the new statuses/collections or restore a verified database backup. Do not drop payment, contact or notification collections.

New unique sparse indexes protect enquiry/contact/chat conversions; deploy with permission to create indexes and verify index creation before accepting conversions. Conversions repair the reverse link on retry if an earlier request stopped after creating its destination. Guest CRM profiles never create website login accounts.

Customer merges require MongoDB replica-set transactions. On a standalone database they fail before changing anything. Merging preserves source identities and history; a source website account is suspended and sessions are revoked. Guest profiles use a separate collection. Merges are intentionally not automatically reversible; retain a backup before operational merges.

## Email

Quote/reply actions reuse the existing `sendMail` service and delivery configuration. They require an explicit confirmation in the admin. Reply attempts are stored with a retry key and delivery state. A quote records its send attempt before delivery to prevent accidental duplicate sends. Failed/uncertain attempts are not automatically retried: check the mail provider before revising/resending. Existing public-submission and password-reset email workflows are unchanged.

## Notifications and search

Notifications are real booking/enquiry/message/review records from the last 30 days, up to 50 per module. Read state belongs to each admin user; the UI refetches every 60 seconds. Mark all read applies to the listed notification window. Search and notification results are filtered by the signed-in user's module permissions.

## Isolated real-session integration test

Use an empty temporary database directory and a free local port. The integration script refuses non-loopback/non-test database targets. It creates test users, logs in through the real HTTP auth endpoint, checks API permissions and business workflows, and captures emails locally. It does not use the configured business database.

```powershell
$crmTestDir = Join-Path $env:TEMP ('sltd-crm-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $crmTestDir
# Run in one terminal (adjust the installed MongoDB path if needed)
& 'C:/Program Files/MongoDB/Server/9.0/bin/mongod.exe' --dbpath $crmTestDir --port 27029 --bind_ip 127.0.0.1 --replSet sltdStep2

# Run from backend/ in another terminal
npx tsx src/scripts/test-crm-v2.ts
# Optional: keep the isolated API on port 5009 open for browser review
npx tsx src/scripts/test-crm-v2.ts --serve
```

Do not run two integration processes simultaneously: both use the dedicated `sltd_step2_tests` database. The script drops that isolated database after a normal run. Stop test processes when finished. The opt-in browser helper `frontend/scripts/admin-step2-local-api.js` redirects browser API requests to this real local API, without mocking responses or bypassing login. Use an isolated browser context and the test-only account declared in the integration script; never inject this helper into the normal admin session.

## Manual review

1. Bookings -> open record -> edit trip/dispatch; check overlap warning; record a payment and inspect balance/status.
2. Trip Calendar -> month/week -> choose a trip -> open drawer/full record.
3. Booking -> print confirmation/invoice -> browser Print -> Save as PDF. Review branding and totals.
4. Tailor-made enquiry -> enter dates/pax -> save itemised quote -> review total -> explicitly send/copy -> convert once and retry.
5. Contact Messages -> read/star/archive/spam; open reply thread; convert to enquiry.
6. Customers -> registered account or guest -> unified profile -> tags/notes/timeline/lifetime payments. Review duplicates before merging.
7. AI Chats -> search -> open full conversation -> lead status -> prefilled enquiry conversion.
8. Notifications -> read/unread/mark all; Ctrl/Cmd+K -> search records by module.
9. Repeat with a read-only role: mutation controls should be absent/disabled, and direct mutation requests must return 403.
