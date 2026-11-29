# Sri Lanka Tours Driver — integration QA and release gate

11 October 2026. Evidence is local, read-only, against the configured real Express/MongoDB API unless explicitly identified as a unit test or simulated browser failure. No CMS content, translations or Cloudinary assets were uploaded, changed or deleted. No commit, push, merge or deployment occurred.

## A. Executive Summary

**Overall: BLOCKED for production release; available integration checks and focused repairs completed.**

The demonstrated mobile hero defect was the existing `window.innerWidth >= 1024` playback gate, compounded by a five-second delay. Desktop playback was not universally broken: an existing MP4 advanced during the baseline check. Additional source defects were video unmounting on pause, absent handling of rejected `play()` promises/media failures, and no user playback control for a single slide. These are repaired in the existing hero component.

The first live source is a MOV containing HEVC; the old transformed delivery was H.264 in a QuickTime container. This is a compatibility risk, not proof that every browser failed. Explicit H.264 MP4 now returns `video/mp4; codecs=avc1` for all four real assets. [Cloudinary transcoding documentation](https://cloudinary.com/documentation/video_transcoding) supports explicit format/codec delivery without changing stored source assets.

Release blockers: the remote database's operational purpose is unconfirmed, so authenticated writes/CRUD/publishing were prohibited; live destinations have no coordinates or featured experiences; real iPhone Safari/Android Chrome devices are unavailable; production server startup was rejected by automatic approval review; deployment environment/credential hygiene needs operator verification.

Baseline branches, commits and pre-existing changes: [baseline](INTEGRATION_QA_BASELINE.md), [exact baseline status](INTEGRATION_QA_BASELINE.json). Final unchanged HEADs and working-tree paths: [final status](qa-evidence/final-working-tree.json). The pre-existing backend public-service modification was preserved.

## B. Code Changes

This QA pass modifies these existing frontend files:

| File | Purpose |
|---|---|
| `src/components/sections/HeroSlider.tsx` | Remove width/delay gate; controlled muted inline playback; one observed play attempt per intent; retained poster/video; error/blocked states; user control; motion/data/visibility preferences; cleanup; long-title wrapping; positioned picture wrapper |
| `src/lib/cloudinary-loader.ts` | Strict Cloudinary host/resource recognition; bounded H.264 MP4 URLs; generated JPEG posters; neutral external-video fallback; responsive poster width without conflicting transforms |
| `src/components/sections/PageRenderer.tsx` | Pass localized video control labels through existing CMS rendering |
| `src/features/admin/resources.ts` | Clarify existing desktop/mobile poster fields and restrict selection to images; reuse existing media library |
| `src/components/site/TransferRates.tsx` | Keyboard-focusable named scroll region with visible focus outline |
| `messages/{en,si,ta,de,fr,es,it,zh,ja,ko,ru,ar,hi,pt}.json` | Localized play/pause background-video labels |
| `package.json` | Declare the installed `axe-core` audit dependency for reproducible tests |
| `.gitignore` | Ignore separate mobile test artifacts |
| `playwright.config.ts` | Document guarded read-only startup and separate artifact directories; remove unsafe generic seeding guidance |

New frontend files: `src/lib/hero-media.ts`, `public/images/video-placeholder.svg`, `tests/hero-media.test.ts`, `e2e/public.spec.ts`, `e2e/evidence.spec.ts`, `e2e/performance.spec.ts`.

Backend changes: `src/validations/content.ts` rejects wrong hero media resource types while preserving nullable/partial updates; `src/services/settings.service.ts` returns missing branding defaults in memory instead of creating a database record on public GET. New `scripts/qa-readonly.ts` guards HTTP mutations, Mongoose writes and automatic collection/index initialization during QA. New tests: `tests/hero.test.ts`, `tests/read-only-regressions.test.ts`.

The previous destination implementation remains: destination page, `DestinationMap`, `FeaturedExperiences`, shared map projection/coastline, subtitle/experience schema/CMS/translation fields, destination regression tests, breadcrumb/header fixes and 14-locale strings. No duplicate CMS, schema, route or projection was added. No migration was required. The attached Jetwing reference/data files were not imported into live content.

## C. Destination Integration Results

| Area | Result and evidence |
|---|---|
| MongoDB / Express | PASS, real database connected through guarded application; health 200 |
| Published API | PASS, eight published destinations returned; `colombo-city` detail 200 in all 14 locales; unknown slug 404 |
| Frontend/API rendering | PASS, actual destination title, descriptions and image render; existing gallery/rates/related-content paths preserved |
| Admin authentication boundary | PASS for unauthenticated checks: admin destinations and auth/me return 401 |
| Admin CRUD | BLOCKED, database not confirmed isolated/safe; no login/session writes or form submissions |
| Published visibility | Published filters reviewed in real public services; list confirms published items. Unpublished-record end-to-end isolation is BLOCKED without approved temporary records |
| Map | PASS for live missing-coordinate fallback, responsive scaling, Arabic geography and accessible label; calibrated WGS84/equirectangular unit checks pass for known cities, zero, missing, partial, nonfinite, invalid/global and off-map coordinates |
| Valid live marker | BLOCKED, no coordinates on available live destinations; no artificial marker presented as live evidence |
| Experiences | PASS for CMS serialization/ID retention, backend safe links/image types/30-card limit and legacy records in unit tests; responsive classes are 1 / 2 / 3 columns. Live save/reorder/duplicate/remove/render workflow BLOCKED because available records have no cards |

[Live API evidence](QA_LIVE_API_EVIDENCE.json). A guard-induced 403 on analytics or auth refresh is intentional and must not be classified as a production API defect.

## D. Hero Video Results

Desktop and Pixel 7 Chromium emulation verify actual advancing `currentTime`, muted/inline/loop attributes, pause/resume with the element retained, and source replacement. Mobile emulation is not a real Android or iPhone test.

Reduced-motion tests verify no video `src` until requested by the visitor. Simulated `NotAllowedError` verifies a complete poster, accessible play button and no automatic retry loop. Simulated media network failure verifies poster and primary CTA retention. These two failure tests deliberately alter media/browser behavior; their API content still comes from the real service.

Image-only, video-only, configured poster, missing/invalid media, external-video fallback, wrong resource type and synchronous/asynchronous unsupported playback are covered by validation/helper unit tests. Data Saver and 2G suppression and visibility cleanup are source-reviewed; actual throttled-device/background lifecycle checks remain NOT TESTED.

Cloudinary range delivery for all four assets and generated posters: [headers](qa-evidence/cloudinary-delivery.json). Each returns 206 and `Accept-Ranges: bytes`; every video reports H.264 MP4, posters JPEG. Stored IDs/version segments and original assets are preserved. No WebM variant was needed or added.

## E. CMS & Translation Results

All `en, si, ta, de, fr, es, it, zh, ja, ko, ru, ar, hi, pt` public APIs return 200. Thirteen non-English titles differ from English. Browser pages confirm the expected `lang`; Arabic is `dir=rtl` while map geography remains north-up.

Static destination and playback keys exist in all 14 locale files. Unit tests cover the destination repeatable serialization, current source hashes, outdated subtitle fallback, absent experience-description fallback, English passthrough and nonmutation of source content. These mocked translation-model tests do not claim live CMS editing.

Live subtitle/experience translations and their image alt text are BLOCKED because those fields are absent on available content. Existing published translation filtering/hash checks remain intact. Source review confirms repeatable add/edit/reorder/remove and duplication that drops `_id`; live authenticated interaction is BLOCKED. Publishing and cache invalidation wiring remain intact (destination/translation tags and secret-protected revalidation); actual post-save invalidation is BLOCKED. No CMS translations were overwritten.

## F. Responsive QA

| Width | Homepage / destination overflow | Desktop Chromium | Pixel 7 Chromium emulation |
|---|---|---|---|
| 320 | None observed | PASS | PASS |
| 375 | None observed | PASS | PASS |
| 390 | None observed | PASS | PASS |
| 430 | None observed | PASS | PASS |
| 768 | None observed | PASS | PASS |
| 1024 | None observed | PASS | PASS |
| 1440 | None observed | PASS | PASS |

844×390 landscape also has no document overflow in the screenshot/accessibility pass. Each tested public route has one H1; destination map remains visible. Broad navigation/footer rendering is visible in full-page evidence, but exhaustive menu interaction, safe-area on real notched devices and every related-content route were not exercised.

Screenshots: [desktop homepage](qa-evidence/home-desktop.png), [mobile homepage](qa-evidence/home-mobile.png), [desktop destination](qa-evidence/destination-desktop.png), [mobile destination](qa-evidence/destination-mobile.png), [landscape](qa-evidence/home-landscape.png), [static hero poster](qa-evidence/hero-poster-fallback.png).

Requested live experience desktop/mobile screenshots and valid live marker screenshot are BLOCKED by absent approved content. Existing fixture screenshots from the previous implementation are not substituted as live verification.

## G. Security, Accessibility & SEO

Security: allowed-origin CORS returns localhost3000 and credentials=true; an untrusted origin receives no allow-origin header. Unauthenticated Admin reads are rejected. Strict HTTPS Cloudinary host recognition rejects spoofed hosts; unsafe media/detail schemes are tested. No credential-pattern matches were found in the focused changed/new code scan. Environment values were not exposed. This is a targeted audit, not a penetration test.

The frontend environment contains an unused `NEXT_PUBLIC_GOOGLE_CLIENT_SECRET` key. Remove it from public configuration and rotate the credential if it was ever bundled or exposed. Source references were not found; exposure is not proven. Existing CSP is report-only and was preserved; enforcement and full cross-domain session verification remain deployment review items.

Accessibility: axe-core WCAG A/AA-tagged audit of `main` reports zero violations on homepage desktop/mobile/landscape and destination desktop/mobile after fixing the transfer-table focus defect. Browser keyboard Tab reaches a focusable element; video controls and reduced-motion behavior are exercised. This is not complete WCAG 2.2 certification: full keyboard journey, screen-reader announcements, all header/footer dialogs, real-device target sizing and all dynamic content were not audited.

SEO: all 14 destination pages have expected local canonical URLs, 14 language alternates plus x-default, OpenGraph title and parseable TouristDestination/BreadcrumbList/TravelAgency JSON-LD. No broken loaded images observed in the locale capture. Coordinate JSON-LD is omitted for absent locations; numeric zero/range behavior is unit-tested. Deployment canonical host, Twitter/image previews, sitemap completeness and live numeric geo still need production/content verification. [Browser evidence](qa-evidence/browser-evidence.json).

## H. Tests & Builds

| Command / suite | Result |
|---|---|
| Frontend `npm run typecheck` | PASS |
| Frontend `npm run lint` | PASS |
| Frontend `npm test` | 66/66 PASS in seven files |
| Backend `npm run typecheck`, `npm run lint` | PASS |
| Backend `node --import tsx --test tests/*.test.ts` | 7/7 PASS |
| Backend `npm run build` | PASS |
| Frontend `npm run build` | PASS, 284 pages with explicit local IPv4 API target |
| Final Playwright desktop (public + evidence + timing suites) | 14/14 PASS |
| Public Playwright Pixel 7 emulation | 12/12 PASS |
| Locale/SEO/screenshots/axe evidence test | PASS after transfer-rate fix |
| `git diff --check`, both repos | PASS; line-ending conversion notices only |

The first unit run exposed an existing expectation for poster frame `so_1`; it was preserved and all tests then passed. The first concurrent mobile run suffered two Playwright artifact-file ENOENT teardown errors because another invocation shared the output directory. A separate-output rerun passed all 12; no assertions were weakened. Sequential runs are used thereafter.

Windows SWC's default cache rejects an existing AppData ACL. Checks use a per-command `SWC_NATIVE_BINDING_CACHE` pointing at the existing safe Codex cache; no permissions or environment files were altered. Initial production build emitted API-unreachable warnings; rebuilding against explicit `127.0.0.1` completed without those warnings. Next emits a configuration warning if production still targets the default localhost API. Chromium tests emit the tooling NO_COLOR/FORCE_COLOR notice.

## I. Performance

Measured read-only delivery totals from `Content-Range`: hero videos 5,740,774 / 1,487,462 / 6,712,117 / 975,333 bytes; generated JPEG posters 205,868 / 107,945 / 237,898 / 22,079 bytes. The first original source was 51,893,831 bytes. Explicit H.264 MP4 retains approximately the same compressed size as the old H.264 QuickTime transformation; do not claim an additional compression gain from the container change.

Verified improvements: no five-second startup delay; no mobile width exclusion; paused video stays mounted; only the active slide mounts video; reduced-motion does not download video before user initiation; responsive posters remove conflicting original widths. No autoplay retry loop.

Production runtime timing is BLOCKED: automatic approval review rejected local production-server startup with only “blocked by policy.” No Lighthouse score, field LCP/CLS/INP or real mobile network performance is claimed. [Local development timing](qa-evidence/local-performance.json) is a single unthrottled Chromium run: 390px startup 2,118ms, observed LCP 944ms, cumulative observed shift 0.000680; 1440px startup 1,741ms, observed LCP 868ms, cumulative observed shift 0.000848. Startup includes navigation and polling; these are not production Core Web Vitals and the shift observations span slide changes. All four real videos advanced without media errors at each width. Cross-origin transfer sizes may be unavailable. INP was not measured. Slow-device bandwidth and first-transformation latency remain unverified.

## J. Release Readiness

| Gate | Status |
|---|---|
| Real read-only API/MongoDB integration | PASS |
| Legacy destination rendering, locales, responsive fallback | PASS |
| Hero repair / browser failure regressions | PASS in Chromium |
| TypeScript / lint / unit tests / production builds | PASS |
| Main-content automated accessibility / local SEO | PASS within stated scope |
| Authenticated destination/hero CRUD, media switching, publish/cache lifecycle | BLOCKED |
| Published coordinates/experiences and their translations | BLOCKED |
| Actual Android Chrome / iPhone Safari | NOT TESTED — Not Verified |
| Production runtime timing and deployment URL verification | BLOCKED |
| Exhaustive security / screen-reader / slow network / all routes | NOT TESTED |
| Production release approval | BLOCKED; not production-ready |

Required next actions: confirm an isolated dev/staging database and test Admin credentials; then create/delete only temporary records to exercise experiences, marker, translations, publishing and cache invalidation. Provide real mobile/device-service access for autoplay and lifecycle checks. Remove the public-prefixed secret configuration, verify Vercel/Render API/site URLs and cookie behavior, and run permitted production performance measurements. Cloudinary uploads, production writes and deployment remain outside authorization.
