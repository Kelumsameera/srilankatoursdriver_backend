import sanitizeHtml from "sanitize-html";
import { marked } from "marked";
export const HTML_MARKER = "<!--cms-html-->";
export const RICH_FIELDS = new Set(["description", "content", "answer", "review", "text", "body"]);
export function cleanHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: [...sanitizeHtml.defaults.allowedTags, "img", "iframe", "s", "u"],
    allowedAttributes: { a: ["href", "title", "target", "rel"], img: ["src", "alt", "title", "width", "height", "data-media-id", "data-public-id"], iframe: ["src", "width", "height", "allowfullscreen", "title"], td: ["colspan", "rowspan"], th: ["colspan", "rowspan"] },
    allowedSchemes: ["https", "http", "mailto", "tel"],
    allowedSchemesByTag: { img: ["https", "http"], iframe: ["https"] },
    allowedIframeHostnames: ["www.youtube.com", "www.youtube-nocookie.com"],
    allowProtocolRelative: false,
    transformTags: { a: sanitizeHtml.simpleTransform("a", { rel: "noopener noreferrer" }), iframe: sanitizeHtml.simpleTransform("iframe", { title: "YouTube video" }) },
  });
}
export function asRichHtml(value: string): string {
  return HTML_MARKER + cleanHtml(value.startsWith(HTML_MARKER) ? value.slice(HTML_MARKER.length) : marked.parse(value, { async: false }));
}
export function sanitizeContent<T>(value: T): T {
  if (Array.isArray(value)) return value.map(sanitizeContent) as T;
  if (!value || typeof value !== "object" || value instanceof Date) return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key,
    typeof item === "string" && RICH_FIELDS.has(key) && (item.startsWith(HTML_MARKER) || /<\/?[a-z][^>]*>/i.test(item))
      ? HTML_MARKER + cleanHtml(item.replace(HTML_MARKER, "")) : sanitizeContent(item),
  ])) as T;
}
