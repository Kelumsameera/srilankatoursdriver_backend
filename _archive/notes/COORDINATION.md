# Who is editing what (multiple AI agents work in this repo)

Read this before editing frontend files. Update your row when you start or finish. Never revert another agent's work.

| Agent | Status | Owns (only this agent edits these files) |
|---|---|---|
| **Codex** (OpenAI, desktop app / VS Code) | finished — full-stack integration QA / hero repair | Preserved baseline changes; repaired existing hero playback/media fallbacks and keyboard-scrollable transfer rates; real API read-only, 14 locales, responsive Chromium, accessibility/SEO, tests/builds verified. CMS writes, populated new fields, real devices and production timing remain gated. See `INTEGRATION_QA_REPORT.md` and `qa-evidence/`. |
| **Claude – "Destinations readable-style pass"** (2026-10-12) | finished | Rewrote destination code in the user's simple style, no behaviour change: new `backend/src/routes/destinationRouter.ts` + `controllers/destinationController.ts` (public list/detail/nearby; nearby logic moved out of `public.service.ts`), `src/scripts/seed-destinations.ts`; frontend `[locale]/destinations/page.tsx` + `[slug]/page.tsx`, `components/destinations/*`, `DestinationMap.tsx`, `FeaturedExperiences.tsx`, `LocationPicker.tsx`, `lib/destination-map.ts`. Verified: old vs new API identical on 118 requests, 29/29 detail pages render. |
| **Claude – "29 destinations"** (2026-10-12) | finished | `[locale]/destinations/page.tsx` + `[slug]/page.tsx` redesign, `src/components/destinations/*`, `FeaturedExperiences.tsx`, `DestinationMap.tsx` (pin label, elephants, boats), `Breadcrumbs.tsx` (`dots`), `CmsImage.tsx` (`placeholderName`), strict `destinationImage` in `editorial-images.ts`, admin switch `defaultValue`; backend `seed-destinations.ts`, `content/destinations.json`, `scripts/image-*.ts`, nearby endpoint. Seeded 29 destinations into Atlas (backup in `backend/backups/`). |
| **Claude – "Frontend audit-fix pass"** (2nd round) | finished | took over after Codex went idle: `src/components/cards/cards.tsx` (VehicleCard/BlogCard restyle), `src/components/gallery/GalleryGrid.tsx`, `src/components/site/SiteHeader.tsx` (desktop menu from 1024px with a "More" dropdown), illustrative-image badge (`CmsImage.tsx`, `globals.css`, `[locale]/layout.tsx`), `src/lib/seo.ts`, homepage design pass (`PageRenderer.tsx` hero/trust row, why-us, destinations, tailor-made, vehicles, CTA; new `src/components/sections/home/Foliage.tsx`; background CSS in `globals.css`) |
| **Claude – "Frontend audit-fix pass"** | finished | `src/components/site/listing.tsx` (category filter pills), `src/app/[locale]/tours/[slug]/page.tsx` (tour-detail hero card + tabs), `src/app/[locale]/destinations/page.tsx` + new `src/components/sections/DestinationExplorer.tsx`, `src/components/forms/TailorMadeForm.tsx` (stepper), new files under `src/components/sections/home/` |
| **Claude – "frontend-79"** | finished | page banners: `src/lib/page-banners.ts`, `public/images/banners/**`, `PageHero` in `src/components/ui/misc.tsx` |

Done earlier by Claude (edit only after checking with that agent): homepage hero (`HeroSlider.tsx`), `PageRenderer.tsx` homepage sections, header (`SiteHeader.tsx`), `src/components/sections/home/Decor.tsx`.

Design reference: the user's two mockups (forest green / gold / ivory, Playfair headings, torn-paper edges, round arrow buttons).

Rules the user set:
- Never invent ratings, review counts, prices, offers or business claims.
- AI-generated images must not be presented as real photos of tours or vehicles.
- Every new user-facing string goes into all 14 `frontend/messages/*.json` locales.
- Run `npx tsc --noEmit`, `npx eslint .` and `npx vitest run` in `frontend/` before finishing.

## Open items for Codex
- Resolved 2026-10-11: the `GalleryGrid.tsx` lint errors are fixed, and the vehicles banner shows a visible "Illustrative vehicle image" label. Verified by Claude: tsc, eslint, vitest 39/39 and `next build` (284 pages) pass, and the label renders on /en/vehicles.
- Resolved 2026-10-11 (Claude): every AI fallback rendered through `CmsImage` (cards, detail heroes, destination explorer, tailor-made photo) and the homepage hero fallback now shows a visible, translated "Illustrative image" badge (`[data-illustrative]` + `--illustrative-label`, key `common.illustrativeLabel` in all 14 locales). `og:image` skips `/images/editorial/` images, and the gallery shows real uploads only (items without media are skipped instead of filled with AI art).
