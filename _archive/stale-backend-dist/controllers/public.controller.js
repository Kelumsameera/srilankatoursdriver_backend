import * as pub from "../services/public.service.js";
import * as settings from "../services/settings.service.js";
import { getTripAdvisorSummary } from "../services/tripadvisor/tripadvisor.service.js";
import { verifyPreviewToken } from "../services/auth.service.js";
import { createPublicReview } from "../services/crm.service.js";
import { ok, created } from "../utils/response.js";
import { ApiError } from "../utils/ApiError.js";
import { isLocale } from "../config/locales.js";
const q = (req) => (req.validated?.query ?? {});
const locale = (req) => {
    const l = q(req).locale;
    return isLocale(l) ? l : undefined;
};
/** Public settings: never includes internal flags. */
export async function siteSettings(req, res) {
    const s = (await settings.getSiteSettings(locale(req)));
    const { _id, __v, key, createdAt, ...rest } = s;
    void _id;
    void __v;
    void key;
    void createdAt;
    return ok(res, rest);
}
export async function branding(_req, res) {
    const b = (await settings.getBranding());
    const { _id, __v, key, createdAt, ...rest } = b;
    void _id;
    void __v;
    void key;
    void createdAt;
    return ok(res, rest);
}
export async function languages(_req, res) {
    return ok(res, await settings.listLanguages(true));
}
export async function navigation(req, res) {
    return ok(res, await pub.getNavigation(locale(req)));
}
export async function hero(req, res) {
    return ok(res, await pub.getActiveHeroSlides(locale(req)));
}
export async function page(req, res) {
    return ok(res, await pub.getPublicPage(String(req.params.slug), locale(req)));
}
/** Preview including disabled sections / draft pages, authorised by a short-lived admin token. */
export async function previewPage(req, res) {
    const token = q(req).token;
    if (!token || !verifyPreviewToken(token))
        throw ApiError.unauthorized("Invalid or expired preview link");
    res.setHeader("Cache-Control", "no-store");
    return ok(res, await pub.getPublicPage(String(req.params.slug), locale(req), { preview: true }));
}
export function list(key) {
    return async (req, res) => {
        const query = q(req);
        const { items, meta } = await pub.listPublicLocalized(key, {
            locale: locale(req),
            page: query.page,
            limit: query.limit,
            featured: query.featured === "true",
            category: query.category,
            destination: query.destination,
            search: query.search,
            platform: query.platform,
        });
        return ok(res, items, "OK", 200, meta);
    };
}
export function detail(key) {
    return async (req, res) => ok(res, await pub.getPublicBySlug(key, String(req.params.slug), locale(req)));
}
export async function categories(req, res) {
    const kind = q(req).kind;
    if (!kind)
        throw ApiError.badRequest("kind is required");
    return ok(res, await pub.listCategories(kind, locale(req)));
}
export async function tripadvisor(_req, res) {
    return ok(res, await getTripAdvisorSummary());
}
export async function seo(req, res) {
    return ok(res, await pub.getSeo(String(req.params.key).toLowerCase()));
}
export async function sitemap(_req, res) {
    return ok(res, await pub.getSitemapData());
}
export async function submitReview(req, res) {
    await createPublicReview(req.validated?.body);
    return created(res, null, "Thank you! Your review will appear once it has been approved.");
}
//# sourceMappingURL=public.controller.js.map