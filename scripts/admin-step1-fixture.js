// Browser-only, opt-in fixture for layout checks. Not imported by the application.
// Inject with DevTools evaluate_script; all API requests stay in this tab.
(() => {
  const original = window.fetch.bind(window);
  const user = { id: "fixture-admin", name: "Layout Review", email: "review@example.invalid", role: { id: "fixture-role", name: "Super Admin" }, permissions: ["*"] };
  const rows = [{ _id: "111111111111111111111111", title: "Sri Lanka family adventure", slug: "family-adventure", status: "published", durationDays: 5, price: 500, currency: "USD", groupPrices: [{ persons: 2, vehicle: "Car", price: 500 }], featured: true, reference: "TEST-001", customer: { name: "Example Guest" }, createdAt: "2026-11-28T08:00:00Z", startDate: "2026-12-01T08:00:00Z" }];
  window.fetch = async (input, options) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, location.origin);
    if (!url.pathname.startsWith("/api/")) return original(input, options);
    let data = rows;
    if (url.pathname.includes("/auth/")) data = { user };
    else if (url.pathname.endsWith("/branding")) data = {};
    else if (url.pathname.endsWith("/dashboard")) data = { cards: { totalTours: 51, totalDestinations: 37, totalVehicles: 10, totalBookings: 125, confirmedBookings: 84, newBookings: 3, newEnquiries: 2, newMessages: 1, pendingReviews: 2 }, recentBookings: rows, recentEnquiries: [], recentActivity: [], bookingsByMonth: [], upcomingTripsNext7Days: rows };
    else if (url.pathname.endsWith("/analytics")) data = { range: "30d", granularity: "day", from: "2026-11-01", to: "2026-11-28", live: 2, kpis: Object.fromEntries(["visitors", "pageviews", "sessions", "viewsPerSession", "bounceRate", "bookings", "conversionRate", "signups"].map((key) => [key, { value: 12, previous: 10 }])), series: [], previousSeries: [], topPages: [], sources: [], devices: [], browsers: [], os: [], countries: [], locales: [], heatmap: Array.from({ length: 7 }, () => Array(24).fill(0)), funnel: [] };
    return new Response(JSON.stringify({ success: true, data, meta: { page: 1, limit: 25, total: 1, totalPages: 1 }, statusCounts: { new: 1 } }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  return "Isolated admin layout fixture enabled; no API calls leave this tab.";
})();
