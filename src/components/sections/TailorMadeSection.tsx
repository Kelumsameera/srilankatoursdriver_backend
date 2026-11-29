import { getTranslations } from "next-intl/server";
import { Landmark, Mountain, PawPrint, TreePalm } from "lucide-react";
import { cn } from "@/lib/utils";
import { CmsImage } from "@/components/ui/CmsImage";
import { CmsLink } from "@/components/ui/CmsLink";
import { Markdown } from "@/components/ui/Markdown";
import { bannerMedia, pageBanner } from "@/lib/page-banners";
import { GoldText } from "./home/Decor";
import { reveal, reveal3d } from "@/lib/reveal";
import { Buttons, type SectionProps } from "./sectionParts";

/** Interest tiles of the tailor-made section (keys of `tailorMade.interests`). */
const INTEREST_TILES = [
  { key: "culture", icon: Landmark },
  { key: "beach", icon: TreePalm },
  { key: "wildlife", icon: PawPrint },
  { key: "adventure", icon: Mountain },
] as const;

// "tailorMade" section: a full-bleed photo beside the text, chips, buttons and four interest tiles
export async function TailorMadeSection({ section, ctx }: SectionProps) {
  const tTailorMade = await getTranslations("tailorMade");
  // Design: an ivory content panel beside a full-bleed photo, whatever theme is stored for the section.
  const light = false;
  // A large photo panel needs a full-resolution image, not an arbitrary gallery thumbnail.
  const banner = pageBanner("tailor-made-tours");
  const customPhoto = section.media?.url && section.media.resourceType !== "video" && (section.media.width ?? 0) >= 1200
    ? section.media
    : null;
  const photo = customPhoto ?? bannerMedia(banner);

  return (
    <section className={cn("relative overflow-x-clip", light ? "bg-forest-900 text-white" : "bg-sand-50")}>
      <div className="grid lg:grid-cols-2">
        {/* Full-bleed photo with a wavy edge towards the content; the edge is cut out of the photo (tailor-photo-mask in globals.css) */}
        <div className="tailor-photo-mask relative min-h-[18rem] overflow-hidden sm:min-h-[24rem] lg:min-h-[36rem]">
          <div data-parallax="-60" className="absolute -inset-y-16 inset-x-0">
            <CmsImage media={photo} alt={photo.alt || section.title || ""} sizes="(min-width: 1024px) 50vw, 100vw" wrapperClassName="absolute inset-0" objectPosition={customPhoto ? undefined : banner.focus} />
          </div>
          {!customPhoto && banner.credit && (
            <p className="absolute bottom-3 start-4 z-10 rounded bg-black/50 px-2 py-1 text-[0.65rem] text-white/90">
              <a href={banner.credit.source} target="_blank" rel="noopener noreferrer" className="underline">{banner.credit.author}</a>
              {" ? "}
              <a href={banner.credit.licenseUrl} target="_blank" rel="noopener noreferrer" className="underline">{banner.credit.license}</a>
            </p>
          )}
          {section.badge && (
            <p className="absolute inset-s-5 top-5 max-w-[11rem] rounded-2xl bg-gold-500 px-4 py-3 text-small font-semibold leading-tight text-forest-950 shadow-card">
              {section.badge}
            </p>
          )}
        </div>

        {/* TEXT: eyebrow, title, subtitle, content, chips, buttons */}
        <div className="px-5 py-section sm:px-10 lg:px-14 xl:px-20">
          <div className="max-w-xl">
            {section.eyebrow && <p className={cn("eyebrow mb-4", light && "text-gold-400")} {...reveal("fade")}>{section.eyebrow}</p>}
            {section.title && (
              <h2 className={cn("mb-5 text-3xl leading-tight sm:text-5xl", light ? "text-white" : "text-heading")} {...reveal("mask", { baseDelay: 60 })}>
                <GoldText text={section.title} goldClass="font-display italic text-gold-500" />
              </h2>
            )}
            {section.subtitle && <p className={cn("mb-6 text-lead leading-relaxed", light ? "text-white/80" : "text-muted")} {...reveal("fade", { baseDelay: 140 })}>{section.subtitle}</p>}
            {section.content && <Markdown content={section.content} className={cn("mb-8", light && "[&_*]:text-white/85")} />}
            {section.items?.length ? (
              <ul className="mb-8 flex flex-wrap gap-2">
                {section.items.slice(0, 6).map((it, i) => (
                  <li key={`${it.title}-${i}`} className={cn("rounded-full border px-3 py-1.5 text-xs font-medium", light ? "border-white/20 text-white/85" : "border-forest-950/10 text-brand")}>
                    {it.title}
                  </li>
                ))}
              </ul>
            ) : null}
            <Buttons section={section} ctx={ctx} light={light} />

            {/* INTEREST TILES: each one opens the tailor-made form */}
            <ul className={cn("mt-10 grid grid-cols-2 border-t pt-8 sm:grid-cols-4", light ? "border-white/15" : "border-forest-950/10")}>
              {INTEREST_TILES.map(({ key, icon: Icon }, i) => (
                <li key={key} className={cn(i > 0 && "sm:border-s", light ? "border-white/15" : "border-forest-950/10")} {...reveal3d(i, 4)}>
                  <CmsLink
                    href="/tailor-made-tours"
                    className={cn(
                      "flex h-full flex-col items-center gap-2 px-2 py-3 text-center text-xs font-medium transition-colors",
                      light ? "text-white/85 hover:text-gold-400" : "text-brand hover:text-gold-600",
                    )}
                  >
                    <Icon className={cn("h-8 w-8", light ? "text-gold-400" : "text-gold-600")} strokeWidth={1.4} aria-hidden />
                    {tTailorMade(`interests.${key}`)}
                  </CmsLink>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
