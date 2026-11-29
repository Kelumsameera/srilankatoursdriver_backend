import "server-only";
import sanitizeHtml from "sanitize-html";

const EMAIL_ALLOWED_TAGS = [
  "a",
  "abbr",
  "b",
  "blockquote",
  "br",
  "caption",
  "code",
  "col",
  "colgroup",
  "dd",
  "div",
  "dl",
  "dt",
  "em",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
  "i",
  "img",
  "li",
  "ol",
  "p",
  "pre",
  "s",
  "small",
  "span",
  "strike",
  "strong",
  "sub",
  "sup",
  "table",
  "tbody",
  "td",
  "tfoot",
  "th",
  "thead",
  "tr",
  "u",
  "ul",
];

const ALLOWED_ATTRIBUTES: sanitizeHtml.IOptions["allowedAttributes"] = {
  a: ["href", "name", "target", "rel", "title"],
  img: ["src", "alt", "title", "width", "height", "style", "data-remote-blocked"],
  td: ["colspan", "rowspan", "align", "valign", "width", "height", "style"],
  th: ["colspan", "rowspan", "align", "valign", "width", "height", "style"],
  table: ["width", "cellpadding", "cellspacing", "border", "align", "style"],
  col: ["span", "width", "style"],
  colgroup: ["span", "width", "style"],
  "*": ["style", "class"],
};

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Reject header injection and normalize email addresses. */
export function safeHeaderValue(value: string, maxLength = 998): string {
  const cleaned = value.replace(/[\r\n\0]/g, " ").trim();
  if (cleaned.length > maxLength) throw new Error("Email header is too long");
  return cleaned;
}

export function normalizeEmailAddress(value: string): string {
  const cleaned = value.trim().toLowerCase();
  if (!/^[^\s@<>;,]+@[^\s@<>;,]+\.[^\s@<>;,]+$/.test(cleaned)) throw new Error(`Invalid email address: ${safeHeaderValue(value.slice(0, 80))}`);
  if (cleaned.length > 254) throw new Error("Email address is too long");
  return cleaned;
}

export function parseEmailAddresses(value: unknown): { name?: string; address: string }[] {
  if (!value) return [];
  const values = Array.isArray(value) ? value : [value];
  const out: { name?: string; address: string }[] = [];
  for (const item of values) {
    if (!item) continue;
    if (typeof item === "object" && "address" in item) {
      const address = normalizeEmailAddress(String((item as { address: unknown }).address));
      const rawName = typeof (item as { name?: unknown }).name === "string" ? (item as { name?: string }).name ?? "" : "";
      const name = safeHeaderValue(rawName, 120);
      out.push({ address, ...(name ? { name } : {}) });
      continue;
    }
    const raw = safeHeaderValue(String(item));
    // Support simple "Name <addr@example.com>" and comma-separated recipients.
    for (const part of raw.split(",")) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      const match = trimmed.match(/^(.*)<([^>]+)>$/);
      if (match) {
        const name = match[1].trim().replace(/^"|"$/g, "");
        out.push({ name: name ? safeHeaderValue(name, 120) : undefined, address: normalizeEmailAddress(match[2]) });
      } else {
        out.push({ address: normalizeEmailAddress(trimmed) });
      }
    }
  }
  return out;
}

function safeUrl(value: string, allowCid = false): string | null {
  const trimmed = value.trim();
  if (/^javascript:/i.test(trimmed) || /^vbscript:/i.test(trimmed) || /^file:/i.test(trimmed)) return null;
  if (/^data:/i.test(trimmed) && !/^data:image\/(png|gif|jpe?g|webp);base64,/i.test(trimmed)) return null;
  if (allowCid && /^cid:/i.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    if (url.protocol === "http:" || url.protocol === "https:" || url.protocol === "mailto:" || url.protocol === "tel:") return trimmed;
    if (url.protocol === "data:" && /^data:image\/(png|gif|jpe?g|webp);base64,/i.test(trimmed)) return trimmed;
    return null;
  } catch {
    return null;
  }
}

export function sanitizeEmailHtml(html: string, options: { allowRemoteImages?: boolean; allowCid?: boolean } = {}): string {
  const allowRemoteImages = options.allowRemoteImages === true;
  return sanitizeHtml(html, {
    allowedTags: EMAIL_ALLOWED_TAGS,
    allowedAttributes: ALLOWED_ATTRIBUTES,
    allowedSchemes: ["http", "https", "mailto", "tel", "cid", "data"],
    allowedSchemesByTag: { img: ["http", "https", "cid", "data"], a: ["http", "https", "mailto", "tel"] },
    allowProtocolRelative: false,
    disallowedTagsMode: "discard",
    transformTags: {
      a: (tagName, attribs) => {
        const href = safeUrl(attribs.href ?? "");
        const next = { ...attribs };
        if (!href) delete next.href;
        else next.href = href;
        next.rel = "noopener noreferrer nofollow";
        next.target = "_blank";
        return { tagName, attribs: next };
      },
      img: (tagName, attribs) => {
        const src = attribs.src ?? "";
        const safeSrc = safeUrl(src, options.allowCid !== false);
        const next = { ...attribs };
        const remote = /^https?:\/\//i.test(safeSrc ?? "");
        if (!safeSrc || (remote && !allowRemoteImages)) {
          delete next.src;
          next["data-remote-blocked"] = "true";
        } else {
          next.src = safeSrc;
        }
        return { tagName, attribs: next };
      },
    },
    // Remove event handlers, scripts, forms, objects, embeds, stylesheets and tracking remnants.
    nonTextTags: ["script", "style", "textarea", "option", "noscript", "iframe", "form", "object", "embed"],
  });
}

export function sanitizeOutgoingHtml(html: string): string {
  return sanitizeEmailHtml(html, { allowRemoteImages: true, allowCid: true });
}

export function sanitizeSignatureHtml(html: string): string {
  return sanitizeEmailHtml(html, { allowRemoteImages: true, allowCid: false });
}

export function htmlToText(html: string): string {
  return sanitizeHtml(html, { allowedTags: [], allowedAttributes: {} })
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function safeAttachmentFilename(filename: string): string {
  const cleaned = filename.replace(/[\r\n\0]/g, " ").replace(/[/\\]/g, "_").trim();
  return (cleaned || "attachment").slice(0, 180);
}

export function safeContentType(value: string | undefined, fallback = "application/octet-stream"): string {
  const cleaned = (value || "").split(";")[0].trim().toLowerCase();
  if (!/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/.test(cleaned)) return fallback;
  // Never label active content as safe.
  if (cleaned === "text/html" || cleaned === "image/svg+xml" || cleaned === "application/xhtml+xml") return "application/octet-stream";
  return cleaned;
}
