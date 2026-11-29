# Integration QA baseline — 11 October 2026

- Frontend: `main`, HEAD `081c0c80c143670cecd1510f0df680303c6da9df`.
- Backend: `fix/first-party-auth-cookies`, HEAD `48559a56999d40f99afd393c03ea0986dd8c0a60`.
- Exact pre-existing working-tree changes are recorded in `INTEGRATION_QA_BASELINE.json`. The previous destination implementation and unrelated backend public-service changes will be retained.
- Active applications are `frontend/` (Next.js 16.4, next-intl, Cloudinary loader) and `backend/` (Express 5, Mongoose 9, Zod). Duplicate/archived folders are not active according to README.
- Hero media is delivered through `HeroSlider` from CMS page sections of type `hero`. Shared fields are `desktopImage`, `mobileImage`, `video`, text/buttons, enabled/date filtering. `/api/hero`, `/api/pages/:slug` and `/api/admin/hero` use the existing service and resource registry. Desktop/mobile images also serve as posters; there is no separate poster field.
- Code findings before edits: video is excluded below 1024px and on reported 3G/2G; loading is delayed five seconds; reduced-motion currently removes the video entirely; pause unmounts the video; a single-slide hero has no playback control; no play-promise rejection or media-error handling exists; video delivery uses `vc_auto` without explicit MP4 output; non-Cloudinary video URLs can be passed to `next/image` as posters.
- Destination detail and CMS fields are present from the previous task. Existing lat/lng projection, API publishing filters, translation source hashes and revalidation tags remain applicable.
- Required backend environment keys and Cloudinary credential fields are present. Values have not been printed. Frontend uses a local API target. Backend is configured as development but points at a remote database whose operational purpose is unverified. No database writes are authorized until that is resolved.
- Frontend environment contains an unused `NEXT_PUBLIC_GOOGLE_CLIENT_SECRET` key. No source references were found. Its value was not read into output. Public-prefixed secret configuration requires manual removal/rotation if it has ever been used or exposed; no credential changes will be made in this task.
- Real API startup will disable automatic collection/index creation and block mutating HTTP methods, allowing read-only runtime checks without treating fixture tests as live integration.
- Available scripts: frontend typecheck/lint/Vitest/build/Playwright; backend typecheck/lint/build and destination Node tests. Frontend Playwright config references `e2e/`, but that directory was absent at baseline. Previous passing checks are historical evidence, not a substitute for this run.

No source modifications were made before recording this baseline. No database or media writes, commits, pushes or deployments were performed.
