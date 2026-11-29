# Sri Lanka Tours Driver — Website + Admin CRM/CMS

Premium, multilingual tourism website for **Sri Lanka Tours Driver** with a full admin CRM/CMS.
Everything visible on the public site — business details, logo, menus, homepage sections, tours,
destinations, excursions, vehicles, gallery, blog, reviews, FAQs, footer and SEO — is stored in
MongoDB and edited in the admin. No source-code changes are needed to change content.

```
Next.js (frontend)  ──REST──▶  Express API (backend)  ──▶  MongoDB (data)
       ▲                              │
       └── on-demand revalidation ◀───┘            Cloudinary (images & videos)
```

| | |
|---|---|
| **frontend/** | Next.js 16 (App Router, TypeScript, Tailwind CSS 4, next-intl, React Hook Form + Zod, TanStack Query) — public site in 14 languages + `/admin` |
| **backend/** | Node.js + Express 5 + TypeScript, MongoDB/Mongoose, Zod, JWT (httpOnly cookies), RBAC, Cloudinary SDK, Helmet, CORS, rate limiting, Pino |

---

## 1. Quick start (local)

Requirements: **Node.js 20.10+**, **MongoDB 6+** (local, Atlas, or `docker compose up -d` using the included file), a **Cloudinary** account (free tier is fine).

```bash
# 1) Backend
cd backend
cp .env.example .env          # fill in MONGODB_URI, JWT secrets, Cloudinary keys, REVALIDATE_SECRET
npm install
npm run seed                  # creates roles, the first Super Admin and the initial content
npm run dev                   # → http://localhost:5000/api

# 2) Frontend (new terminal)
cd frontend
cp .env.example .env.local    # same REVALIDATE_SECRET as the backend
npm install
npm run dev                   # → http://localhost:3000  (admin: http://localhost:3000/admin)
```

Generate secrets with:
`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`

**First login:** the seed prints the Super Admin email (`SEED_ADMIN_EMAIL`) and — if you left
`SEED_ADMIN_PASSWORD` empty — a one-time generated password. Change it in **Admin → System → Security**.
Lost access? `npm run create-admin -- --email you@example.com --password "NewPassw0rd!" --name "You"`.

**Logo:** if Cloudinary is configured when you run `npm run seed`, the supplied logo
(`backend/seed-assets/logo.png`) is uploaded automatically. Otherwise upload it in **Admin → Website → Branding**.

The seed is idempotent: re-running it never overwrites what you edited in the admin.

---

## 2. Environment variables

### backend/.env
| Variable | Purpose |
|---|---|
| `NODE_ENV` | **Required**: `development`, `test` or `production` (no default, so production safeguards can't be switched off by omission) |
| `PORT` | API port (default 5000) |
| `MONGODB_URI` | MongoDB connection string |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | ≥ 32-char random secrets (different values) |
| `ACCESS_TOKEN_TTL`, `REFRESH_TOKEN_TTL_DAYS` | Session lifetimes (default 15m / 7 days) |
| `COOKIE_DOMAIN`, `COOKIE_SAMESITE` | Leave `COOKIE_DOMAIN` empty (host-only cookies) and use `lax`: an API on `api.` and a site on `www.` of the same domain are the same site, so this works and keeps session cookies off every other sub-domain. `none` only if frontend and API are on different sites (HTTPS) |
| `FRONTEND_URL`, `CORS_ORIGINS` | Allowed browser origins |
| `REVALIDATE_SECRET` | Shared with the frontend so admin edits appear instantly. At least 32 characters (or empty to disable) |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_ROOT_FOLDER` | Media storage (backend only) |
| `SMTP_*`, `NOTIFY_EMAIL` | Optional e-mail notifications for bookings/enquiries/contact + guest acknowledgement |
| `TRANSLATION_PROVIDER`, `TRANSLATION_API_KEY`, `TRANSLATION_API_URL` | Optional machine translation: `deepl`, `google` or `libretranslate` |
| `GOOGLE_TRANSLATE_API_KEY` | Optional Google key for Sinhala (no other provider supports it); without it Sinhala uses Google's free, throttled endpoint |
| `TRIPADVISOR_API_KEY`, `TRIPADVISOR_LOCATION_ID` | Optional TripAdvisor Content API |
| `TRUST_PROXY` | Number of reverse proxies in front of the API: `1` behind Nginx / Render / Railway, `0` if clients connect directly. **Required in production** – without it every visitor shares the proxy's IP and all rate limits become one global bucket. Never set it higher than the real number of proxies |
| `AUTH_RATE_LIMIT` | Login attempts per IP per 15 min (default 20) |
| `SEED_ADMIN_*` | First Super Admin created by `npm run seed`. `SEED_ADMIN_EMAIL` is required and should be a private address, not the e-mail published on the website |

### frontend/.env.local
| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_API_URL` | Public API URL, e.g. `https://api.srilankatoursdriver.com/api` |
| `NEXT_PUBLIC_SITE_URL` | Canonical site URL (SEO, sitemap, hreflang) |
| `API_URL_INTERNAL` | Optional private API URL used by the Next.js server |
| `REVALIDATE_SECRET` | Same value as the backend (at least 32 characters) |

No secret is ever sent to the browser: Cloudinary, JWT, SMTP, translation and TripAdvisor keys exist only in `backend/.env`.

---

## 3. What's where

### Public website (`/[locale]/…`, 14 languages: en si ta de fr es it zh ja ko ru ar hi pt — Arabic is right-to-left)
Home · Tours (+ detail with itinerary timeline) · Destinations (+ detail) · Excursions (+ detail) · Vehicles ·
Tailor-Made Tours (12-step planner) · Booking · Gallery (lightbox, photos & videos) · Blog (+ posts) ·
Reviews (+ guest review form) · FAQs · Contact · custom CMS pages (privacy, terms, cookies, …) ·
admin preview (`/[locale]/preview/[slug]?token=…`) · `sitemap.xml` · `robots.txt`.

SEO: per-entity SEO fields, title templates (`%s | {siteName}`), canonical + hreflang alternates,
OpenGraph/Twitter cards (Cloudinary-cropped 1200×630), JSON-LD (TravelAgency, TouristTrip,
TouristDestination, BlogPosting, FAQPage, BreadcrumbList).

### Admin (`/admin`)
Dashboard · **Website** (Site Settings, Branding, Homepage section builder, Navbar, Footer, Pages, SEO, Social Media) ·
**Media** (Media Library, Hero Media, Gallery) · **Tours** (all, add, categories, itineraries) ·
**Destinations** · **Excursions** · **Vehicles** · **Bookings CRM** (status workflow, assignment, quotes, notes, CSV export) ·
**Tailor-Made CRM** · **Content** (Blog, categories, Guest Shorts, Reviews, FAQs, Testimonials) · **Contact messages** ·
**Translations** (languages, status matrix, side-by-side editor, lock/publish, machine translate) ·
**Users** (admin users, roles, permissions matrix) · **System** (activity logs, API settings, security).

Every content type supports create / read / update / delete, and where relevant reorder,
publish/unpublish, enable/disable, feature, duplicate and draft.

### How instant updates work
Public pages are cached (ISR) for speed. After every admin change the API calls
`POST {FRONTEND_URL}/api/revalidate` with the affected cache tags (`settings`, `tours`, …) and the
shared secret; Next.js then serves fresh content on the next request (≈ under a second). If the call
ever fails, pages still refresh automatically within 5 minutes.

### Translations
English is the source language. UI labels are in `frontend/messages/*.json` (all 14 complete).
Business content is translated per entity on the backend (`Translation` collection, one document per
entity + language). A field is only shown translated if it was translated from the *current* English
text — after you edit English, outdated fields fall back to English until re-translated. Locked
translations are never overwritten. Without a translation provider you can still translate manually.

---

## 4. Architecture (backend)

```
backend/src
├── config/        env (Zod-validated), db, logger, locales, permissions catalogue, resource registry
├── models/        28 Mongoose models (User, Role, Permission, SiteSetting, BrandSetting, NavigationItem,
│                  Page, PageSection, HeroMedia, Tour (+ embedded TourDay), Destination, Excursion, Vehicle,
│                  Booking, TailorMadeEnquiry, GalleryItem, Media, BlogPost, Category (incl. BlogCategory),
│                  GuestShort, Review, FAQ, Translation, Language, SeoMetadata, ContactMessage, ActivityLog)
├── validations/   Zod schemas for every request body / query
├── middleware/    authenticate + requirePermission, validate, security (rate limits, origin check,
│                  NoSQL-operator stripping), upload (multer → temp disk), error handler
├── services/      auth, crud (generic), crm, media, pages, public, settings, users, dashboard,
│                  cloudinary/, translation/, email/, tripadvisor/, revalidate, activity
├── controllers/   thin HTTP layer
├── routes/        /api/auth, /api/admin/* (authenticated), public /api/*
└── scripts/       seed, create-admin
```

Request flow: **Route → (authenticate → requirePermission → validate) → Controller → Service → Model**.

Main endpoints (all JSON `{ success, data, message }` / `{ success: false, message, errors }`):

```
POST /api/auth/login | /refresh | /logout | /change-password      GET /api/auth/me
GET  /api/site-settings  /api/branding  /api/navigation  /api/languages  /api/hero
GET  /api/pages/:slug    /api/seo/:key   /api/sitemap-data  /api/categories?kind=
GET  /api/tours(/:slug)  /api/destinations(/:slug)  /api/excursions(/:slug)  /api/vehicles
GET  /api/blog(/:slug)   /api/gallery  /api/guest-shorts  /api/reviews  /api/reviews/tripadvisor  /api/faqs
POST /api/bookings  /api/tailor-made-enquiries  /api/contact  /api/reviews
/api/admin/{tours,destinations,excursions,vehicles,categories,gallery,blog,guest-shorts,reviews,faqs,hero,navigation,seo}
     GET / · GET /:id · POST / · PUT|PATCH /:id · DELETE /:id · POST /:id/duplicate · PATCH /reorder · PATCH /:id/status
/api/admin/pages (+ /:id/sections …)   /api/admin/media (+ /signature, /upload, /:id/replace)
/api/admin/bookings · /tailor-made-enquiries · /contact-messages  (+ /:id/notes, /export)
/api/admin/translations · /languages · /users · /roles · /permissions · /activity-logs · /dashboard · /system/integrations
```

Media flow: browser asks the API for a **signed** upload → uploads straight to Cloudinary → API
re-reads the asset from Cloudinary (never trusting the browser), validates type/size and stores the
metadata in MongoDB. Content documents embed `{ mediaId, publicId, url, width, height, alt … }`.

Roles (seeded): **Super Admin** (everything), **Admin** (all but roles/security), **Content Manager**,
**Booking Manager**, **Editor**. Custom roles can be created in the admin.

Security: bcrypt (cost 12), sign-in lock after 5 failed attempts from one IP (50 from all IPs per
hour) that answers exactly like a wrong password, 15-min access tokens + rotating refresh tokens in
httpOnly cookies with reuse detection (a 30-second grace window lets two tabs refresh at once),
token-version revocation on password/role change, server-side RBAC on every route, Helmet, strict CORS + Origin checks, rate limits, Zod
validation with unknown-key stripping, `$`-operator stripping, regex escaping, CSV-injection-safe
exports, honeypots on public forms, safe Markdown rendering (no raw HTML), audit log.

---

## 5. Scripts & checks

| | backend | frontend |
|---|---|---|
| dev | `npm run dev` | `npm run dev` |
| build / start | `npm run build` · `npm start` | `npm run build` · `npm start` |
| typecheck | `npm run typecheck` | `npm run typecheck` |
| lint | `npm run lint` | `npm run lint` |
| tests | `npm test` (Vitest + Supertest, 82 tests) | `npm test` (Vitest, 45 tests) · `npm run test:e2e` (Playwright, 26 tests) |
| other | `npm run seed` · `npm run create-admin` | |

Backend integration tests start a throw-away in-memory MongoDB automatically
(`mongodb-memory-server` downloads a MongoDB binary on first run), or set `MONGODB_TEST_URI` to use an
existing server. E2E tests need the API (seeded) and the frontend running; set `E2E_ADMIN_EMAIL` /
`E2E_ADMIN_PASSWORD`. For E2E runs, raise `AUTH_RATE_LIMIT` on the API (tests log in many times).

---

## 6. Deployment notes

* **Frontend** → any Node host or Vercel. **Backend** → any Node host (Render, Railway, a VPS with PM2/Nginx, …).
  **Database** → MongoDB Atlas (a replica set, so transactions are available).
* Serve the API from a sub-domain such as `api.srilankatoursdriver.com`, leave `COOKIE_DOMAIN` empty,
  and set `FRONTEND_URL=https://www.srilankatoursdriver.com`, `TRUST_PROXY=1`, `NODE_ENV=production`.
* Run `npm run build && npm run seed:prod` once on the backend, then `npm start`.
* Optional extras: SMTP for e-mail notifications, a translation provider key, TripAdvisor Content API key.
* **Keep development and production apart**: local development should use `docker compose up -d` or a
  separate dev cluster, never the production database. Give production its own Atlas database user
  with only `readWrite` on its one database, and restrict Atlas network access to the API host.
* **Secrets**: never keep `.env` files in a cloud-synced folder (OneDrive, Dropbox …). If production
  credentials were ever stored or shared that way, rotate them: Atlas password, Cloudinary API secret,
  translation keys, and the JWT secrets (rotating JWT secrets signs everyone out).
* The frontend sends a `Content-Security-Policy-Report-Only` header: violations show in the browser
  console but nothing is blocked. When none appear in normal use, rename it to `Content-Security-Policy`
  in `frontend/next.config.ts` to enforce it.
