// Opt-in browser test helper. Uses REAL authentication and data on the isolated
// local integration API. No fixture responses or authentication bypasses.
(() => {
  if (location.hostname !== "localhost") throw new Error("Local review pages only");
  const original = window.fetch.bind(window);
  window.fetch = (input, options) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, location.origin);
    if (url.origin === location.origin && url.pathname.startsWith("/api/")) {
      const target = new URL(url.pathname + url.search, "http://localhost:5009");
      return original(input instanceof Request ? new Request(target, input) : target, options);
    }
    return original(input, options);
  };
  return "Requests use the isolated local CRM API with a real login session.";
})();
