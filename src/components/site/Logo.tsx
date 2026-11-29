import Image from "next/image";
import type { Branding, MediaAsset } from "@/types/cms";
import { cn } from "@/lib/utils";

interface Props {
  branding: Branding | null;
  siteName: string;
  /** "light" = rendered on a dark background (uses the light logo variant if uploaded). */
  tone?: "light" | "dark";
  mobile?: boolean;
  className?: string;
  preload?: boolean;
}

/**
 * The icon + text logo from Admin → Branding, or null when neither the icon nor line 1 is set (the logo images
 * are used then). Only an icon → the site name is the text.
 */
export function textLogo(branding: Branding | null, siteName: string): { icon: MediaAsset | null; lines: string[] } | null {
  const icon = branding?.logoIcon?.url ? branding.logoIcon : null;
  const line1 = branding?.logoTextLine1?.trim() ?? "";
  const line2 = branding?.logoTextLine2?.trim() ?? "";
  if (!icon && !line1) return null;
  return { icon, lines: line1 ? [line1, line2].filter(Boolean) : [siteName] };
}

/** The logo always comes from Admin → Branding (Cloudinary). Falls back to the site name. */
export function Logo({ branding, siteName, tone = "dark", mobile, className, preload }: Props) {
  const text = textLogo(branding, siteName);

  if (text) {
    const fontFamily = {
      SriLankan: 'var(--font-srilankan, "SriLankan"), Arial, sans-serif',
      Poppins: '"Poppins", sans-serif',
      "Playfair Display": '"Playfair Display", serif',
      Arial: "Arial, sans-serif",
      Georgia: "Georgia, serif",
    }[branding?.logoFont ?? "Poppins"];
    const configuredWidth = branding?.logoIconWidth;
    const configuredHeight = branding?.logoIconHeight;
    const iconHeight = mobile ? Math.min(configuredHeight ?? 28, 28) : configuredHeight ?? 70;
    const { width: w, height: h } = text.icon ?? {};
    const iconWidth = mobile ? Math.min(configuredWidth ?? (w && h ? Math.round((iconHeight * w) / h) : iconHeight), 28) : configuredWidth ?? (w && h ? Math.round((iconHeight * w) / h) : iconHeight);
    return (
      <span className={cn("flex items-center gap-1 sm:gap-2.5", className)}>
        {text.icon?.url && (
          <Image
            src={text.icon.url}
            alt=""
            width={iconWidth}
            height={iconHeight}
            preload={preload}
            sizes={`${iconWidth}px`}
            className="shrink-0 object-contain"
            style={{ width: iconWidth, height: iconHeight }}
          />
        )}
        {/* Editable text stays separate from the icon, with independent colours for each background. */}
        <span className="flex flex-col whitespace-nowrap font-bold leading-none" style={{ fontFamily }}>
          <span
            style={{
              color: tone === "light" ? branding?.logoLightTextColor1 : branding?.logoTextColor1,
              fontSize: branding?.logoTextLine1Size ? `${mobile ? Math.min(branding.logoTextLine1Size * 0.58, 14) : branding.logoTextLine1Size * 0.9}px` : undefined,
            }}
            className={cn("tracking-[0.08em]", tone === "light" ? "text-white" : "text-brand", mobile ? "text-[0.625rem]" : "text-lg sm:text-[1.35rem]")}
          >
            {text.lines[0]}
          </span>
          {text.lines[1] && (
            <span
              style={{
                color: tone === "light" ? branding?.logoLightTextColor2 : branding?.logoTextColor2,
                fontSize: branding?.logoTextLine2Size ? `${mobile ? Math.min(branding.logoTextLine2Size * 0.58, 10) : branding.logoTextLine2Size * 0.9}px` : undefined,
              }}
              className={cn("mt-1 tracking-[0.16em]", tone === "light" ? "text-gold-400" : "text-gold-600", mobile ? "text-[0.45rem]" : "text-[0.7875rem] sm:text-[0.9rem]")}
            >
              {text.lines[1]}
            </span>
          )}
        </span>
      </span>
    );
  }

  const logo =
    (mobile && tone === "dark" && branding?.mobileLogo?.url ? branding.mobileLogo : null) ??
    (tone === "light" ? (branding?.lightLogo ?? branding?.primaryLogo) : (branding?.primaryLogo ?? branding?.darkLogo));
  const width = branding?.logoWidth ?? 180;
  const height = branding?.logoHeight ?? 56;
  const alt = branding?.logoAlt || siteName;

  if (logo?.url) {
    return (
      <Image
        src={logo.url}
        alt={alt}
        width={width}
        height={height}
        preload={preload}
        sizes={`${width}px`}
        className={cn("h-auto max-h-14 w-auto object-contain", className)}
        style={{ maxWidth: `min(${width}px, 100%)` }}
      />
    );
  }
  return <span className={cn("whitespace-nowrap font-display text-[0.9rem] font-semibold tracking-tight sm:text-[1.35rem]", tone === "light" ? "text-white" : "text-heading", className)}>{siteName}</span>;
}
