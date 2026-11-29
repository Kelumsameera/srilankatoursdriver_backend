import type { CSSProperties, ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { isExternal, whatsappLink } from "@/lib/utils";

interface Props {
  href?: string;
  children: ReactNode;
  className?: string;
  newTab?: boolean;
  /** Needed for the special "whatsapp" URL value used by CMS buttons. */
  whatsapp?: { phone?: string; message?: string };
  ariaLabel?: string;
  /** Marks the link for the current page (internal links only). */
  current?: boolean;
  style?: CSSProperties;
  /** `data-*` attributes (e.g. scroll-reveal props from lib/reveal) forwarded to the rendered element. */
  [key: `data-${string}`]: unknown;
}

/**
 * Renders CMS-provided links. Internal paths ("/tours") get the current locale prefix;
 * external URLs open normally; the special value "whatsapp" opens a WhatsApp chat
 * with the number from Site Settings. `style` and `data-*` attributes are forwarded.
 */
export function CmsLink({ href, children, className, newTab, whatsapp, ariaLabel, current, style, ...rest }: Props) {
  const url = href?.trim() || "/";
  if (url === "whatsapp") {
    return (
      <a href={whatsappLink(whatsapp?.phone, whatsapp?.message)} target="_blank" rel="noopener noreferrer" className={className} style={style} aria-label={ariaLabel} {...rest}>
        {children}
      </a>
    );
  }
  if (isExternal(url) || url.startsWith("#")) {
    const external = /^https?:/i.test(url);
    return (
      <a
        href={url}
        className={className}
        style={style}
        aria-label={ariaLabel}
        {...rest}
        {...(newTab || external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      >
        {children}
      </a>
    );
  }
  return (
    <Link href={url} className={className} style={style} aria-label={ariaLabel} aria-current={current ? "page" : undefined} {...rest} {...(newTab ? { target: "_blank" } : {})}>
      {children}
    </Link>
  );
}
