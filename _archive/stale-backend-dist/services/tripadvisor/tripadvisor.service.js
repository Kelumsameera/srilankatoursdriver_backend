import { env } from "../../config/env.js";
import { logger } from "../../config/logger.js";
const TTL_MS = 6 * 60 * 60 * 1000;
let cache = null;
export function isTripAdvisorConfigured() {
    return Boolean(env.TRIPADVISOR_API_KEY && env.TRIPADVISOR_LOCATION_ID);
}
async function get(path) {
    const url = `https://api.content.tripadvisor.com/api/v1/location/${encodeURIComponent(env.TRIPADVISOR_LOCATION_ID)}${path}${path.includes("?") ? "&" : "?"}key=${encodeURIComponent(env.TRIPADVISOR_API_KEY)}&language=en`;
    const res = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(10_000) });
    if (!res.ok)
        throw new Error(`TripAdvisor API ${res.status}`);
    return (await res.json());
}
export async function getTripAdvisorSummary() {
    if (!isTripAdvisorConfigured())
        return { configured: false, reviews: [] };
    if (cache && Date.now() - cache.at < TTL_MS)
        return cache.data;
    try {
        const [details, reviews] = await Promise.all([
            get("/details"),
            get("/reviews"),
        ]);
        const data = {
            configured: true,
            name: details.name,
            rating: details.rating ? Number(details.rating) : undefined,
            numReviews: details.num_reviews ? Number(details.num_reviews) : undefined,
            ratingImageUrl: details.rating_image_url,
            webUrl: details.web_url,
            reviews: (reviews.data ?? []).map((r) => ({
                id: String(r.id),
                title: r.title,
                text: r.text,
                rating: r.rating,
                publishedDate: r.published_date,
                url: r.url,
                user: { username: r.user?.username ?? "TripAdvisor traveller", country: r.user?.user_location?.name },
            })),
        };
        cache = { at: Date.now(), data };
        return data;
    }
    catch (err) {
        logger.warn({ err }, "TripAdvisor fetch failed");
        return cache?.data ?? { configured: true, reviews: [] };
    }
}
//# sourceMappingURL=tripadvisor.service.js.map