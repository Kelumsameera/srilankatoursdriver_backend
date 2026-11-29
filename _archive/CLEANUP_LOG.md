# Cleanup log

Part 0 of the cleanup (2026-10-12). Nothing was deleted, only moved. Before each move, both apps
(`backend/`, `frontend/`, their configs, package.json scripts, tsconfig, .gitignore) and the root
README were searched for references. Nothing in the running app used any of these paths.

To undo a move, move the folder or file back to its old path.

| Old path | New path | Why |
|---|---|---|
| `src/` | `_archive/old-site-src/` | Old website (earlier Next.js app, unpacked from src.zip). Reference only. **Contains a hardcoded exchange-rate API key in `app/api/currency/route.ts`: rotate it.** |
| `dist/` | `_archive/stale-backend-dist/` | Old compiled copy of the backend. The real build goes to `backend/dist/` (git-ignored) |
| `migrate/` | `_archive/migrate/` | Data, messages and images from the old site. Reference only |
| `migration/` | `_archive/migration/` | Read-only scraper output from the old WordPress site (raw HTML, normalized JSON, reports). Its imports point to `../../src/scripts/seed-data.js`, so it no longer runs from here anyway |
| `uploads/` | `_archive/uploads-empty/` | Empty (only `.gitkeep`). Nothing writes here: the backend streams uploads to the OS temp folder and then to Cloudinary (`backend/src/middleware/upload.ts`) |
| `qa-evidence/` | `_archive/notes/qa-evidence/` | QA screenshots and JSON (~22 MB). Kept next to the QA reports so their relative links still work. Since Part 1b, `frontend/e2e/evidence.spec.ts` and `performance.spec.ts` write to `frontend/test-results/qa-evidence/` (git-ignored) instead |
| `COORDINATION.md` | `_archive/notes/COORDINATION.md` | Notes on which AI agent edited which files (history). Archived with your OK |
| `DESTINATION_DETAIL_IMPLEMENTATION.md` | `_archive/notes/DESTINATION_DETAIL_IMPLEMENTATION.md` | Implementation notes for the destination detail page (history) |
| `INTEGRATION_QA_BASELINE.md` | `_archive/notes/INTEGRATION_QA_BASELINE.md` | QA report (history) |
| `INTEGRATION_QA_BASELINE.json` | `_archive/notes/INTEGRATION_QA_BASELINE.json` | QA data (history) |
| `INTEGRATION_QA_REPORT.md` | `_archive/notes/INTEGRATION_QA_REPORT.md` | QA report (history) |
| `QA_LIVE_API_EVIDENCE.json` | `_archive/notes/QA_LIVE_API_EVIDENCE.json` | QA data (history) |
| `jetwing_destinations_29.json` | `_archive/source-data/jetwing_destinations_29.json` | Raw scraped source for the 29 destinations (source URLs, full source text, rights notes). Same 29 slugs as `backend/content/destinations.json`, which is the real file `seed-destinations.ts` reads |

## Part 1b (2026-10-12)

| Old path | New path | Why |
|---|---|---|
| `_archive/baseline-screenshots/` | `C:\Users\samee\AppData\Local\sltd-qa\baseline-screenshots\` | QA output kept out of OneDrive (70 MB per screenshot run). 245 screenshots + report.json |
| `_archive/api-compare/baseline/` | `C:\Users\samee\AppData\Local\sltd-qa\api-baseline\` | Same reason. 172 saved API responses. The empty `_archive/api-compare/` folder was removed |

All later compare-api snapshots and screenshot runs go to `C:\Users\samee\AppData\Local\sltd-qa\`.

## QA with a local database (2026-10-13)

QA runs (compare-api, screenshots) use a local copy of the Atlas database, so they don't depend on Atlas IP access and never touch the live data.

- Local server: MongoDB Community Server 9.0 as a Windows service on `127.0.0.1:27017` (standalone; the backend skips transactions there). Database name: `sltd_qa`.
- Dump folder (outside OneDrive): `C:\Users\samee\AppData\Local\sltd-qa\db-dump\`. The dump holds real customer, booking and user data (password hashes), so it is made fresh for each refresh and deleted right after the restore. Only the local `sltd_qa` database is kept.
- Atlas uses the default database name `test`.

Refresh the copy (Git Bash, from `backend/`; dump fresh, restore, then delete the dump; the URI stays inside the command and is never printed; mongodump only reads from Atlas):

```bash
export PATH="/c/Program Files/MongoDB/Tools/100/bin:$PATH"
DUMP="$LOCALAPPDATA/sltd-qa/db-dump"
rm -rf "$DUMP" && mkdir -p "$DUMP"
mongodump --uri="$(grep -E '^MONGODB_URI=' .env | head -1 | cut -d= -f2- | tr -d '"\r'"'")" --db=test --out="$DUMP" 2>&1 | sed -E 's#mongodb(\+srv)?://[^ ]*#<uri hidden>#g' | tail -3
mongorestore --uri="mongodb://127.0.0.1:27017" --drop --nsInclude='test.*' --nsFrom='test.*' --nsTo='sltd_qa.*' "$DUMP" | tail -1
rm -rf "$DUMP"   # delete the dump right after the restore
```

Start the read-only QA backend on the local copy (QA_MONGODB_URI is set only in this command; `.env` is not changed):

```bash
QA_MONGODB_URI=mongodb://127.0.0.1:27017/sltd_qa node --import tsx scripts/qa-readonly.ts
```

Check: on 2026-10-13 compare-api against the local copy gave the same 172 responses as Atlas at dump time and as the Part 2f snapshot.

## Notes for Part 4

- Header: the nav items "Tailor-Made Tours" and "Gallery" move in and out of "More" at 768/1024px between screenshot runs (SiteHeader measures the bar with a ResizeObserver, so the result depends on timing; sometimes "Book Now" is cut off). Look at it together with the `feature/unified-login` header decision.
