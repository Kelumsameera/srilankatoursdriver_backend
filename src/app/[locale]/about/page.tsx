import type { CSSProperties } from "react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ArrowUpRight, Award, CheckCircle2, Heart, Shield, Star, Users } from "lucide-react";
import { getPage, getSiteSettings } from "@/lib/api/server";
import { buildMetadata } from "@/lib/seo";
import { editorialImages } from "@/lib/editorial-images";
import { CmsImage } from "@/components/ui/CmsImage";
import { TripAdvisorAwards } from "@/components/site/TripAdvisorAwards";
import { TeamShowcase } from "@/components/site/TeamShowcase";
import { reveal3d } from "@/lib/reveal";
import { PageHero } from "@/components/ui/misc";
import { CmsLink } from "@/components/ui/CmsLink";
import { Markdown } from "@/components/ui/Markdown";
import { PageRenderer, hasActiveHero } from "@/components/sections/PageRenderer";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const [data, t] = await Promise.all([getPage("about", locale), getTranslations({ locale, namespace: "about" })]);
  return buildMetadata({
    locale,
    path: "/about",
    routeKey: "about",
    seo: data?.page.seo,
    title: data?.page.title || t("title"),
    description: data?.page.subtitle || data?.page.content || t("desc1"),
    image: data?.page.heroImage,
  });
}

const REASONS = [
  { key: "licensed", icon: Shield },
  { key: "rated", icon: Star },
  { key: "private", icon: Users },
  { key: "passionate", icon: Heart },
  { key: "pata", icon: Award },
  { key: "transparent", icon: CheckCircle2 },
] as const;

const STATS = [
  { value: "10+", key: "experience" },
  { value: "5000+", key: "travelers" },
  { value: "24/7", key: "support" },
  { value: "100%", key: "certified" },
] as const;

/**
 * About us. Title, subtitle, photo, story text, SEO and extra sections come from an optional
 * "about" page in Admin → Pages; the story, checklist, stats and reasons fall back to the
 * translated texts carried over from the original site.
 */
export default async function AboutPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [data, settings, t] = await Promise.all([getPage("about", locale), getSiteSettings(locale), getTranslations("about")]);
  const page = data?.page;
  const storyImage = page?.heroImage?.url && page.heroImage.resourceType !== "video" ? page.heroImage : editorialImages.road;

  return (
    <>
      {/* HEADER: prefer the admin's hero section, otherwise use the page image. */}
      {data && hasActiveHero(data.sections) ? (
        <PageRenderer sections={data.sections} settings={settings} part="hero" />
      ) : (
        <PageHero title={page?.title || t("title")} subtitle={page?.subtitle || t("desc1")} image={storyImage} banner="default" videos={page?.heroVideos} />
      )}

      <section className="bg-surface py-20 sm:py-28">
        <div className="container-page grid items-center gap-14 lg:grid-cols-2 lg:gap-20">
          <div className="relative" data-scroll-reveal>
            <CmsImage media={storyImage} alt={storyImage.alt || page?.title || t("title")} sizes="(min-width: 1024px) 50vw, 100vw" wrapperClassName="aspect-[4/5] rounded-[2.5rem] shadow-card" />
            <div className="absolute inset-x-6 bottom-6 rounded-2xl bg-surface/90 p-6 shadow-card backdrop-blur sm:inset-x-8 sm:bottom-8">
              <p className="font-display text-xl italic text-brand-soft">{t("heading")}</p>
              <p className="font-display text-2xl font-semibold uppercase tracking-tight text-gold-600 wrap-anywhere [hyphens:auto] sm:text-3xl">{t("headingHighlight")}</p>
            </div>
          </div>

          <div data-scroll-reveal style={{ "--reveal-delay": "120ms" } as CSSProperties}>
            <div className="mb-6 flex items-center gap-3">
              <span className="h-0.5 w-10 bg-gold-500" aria-hidden />
              <span className="eyebrow">{t("label")}</span>
            </div>
            <h2 className="mb-8 text-4xl leading-[1.1] text-heading lg:text-5xl">
              {t("heading")} <span className="text-forest-600 underline decoration-gold-400 decoration-2 underline-offset-8">{t("headingHighlight")}</span> {t("headingEnd")}
            </h2>
            {page?.content ? (
              <Markdown content={page.content} className="mb-10 text-lg" />
            ) : (
              <div className="mb-10 space-y-5 text-lg leading-relaxed text-muted">
                <p>{t("desc1")}</p>
                <p>{t("desc2")}</p>
              </div>
            )}
            <ul className="mb-12 grid gap-4 sm:grid-cols-2">
              {(["item1", "item2", "item3", "item4"] as const).map((k) => (
                <li key={k} className="flex items-center gap-3">
                  <span className="rounded-full bg-forest-50 p-1">
                    <CheckCircle2 className="h-4 w-4 text-forest-600" aria-hidden />
                  </span>
                  <span className="text-sm font-semibold text-ink">{t(`checklist.${k}`)}</span>
                </li>
              ))}
            </ul>
            <CmsLink
              href="/contact"
              className="group inline-flex items-center gap-3 rounded-full bg-forest-900 px-9 py-4 font-semibold text-white shadow-card transition-colors hover:bg-gold-500 hover:text-forest-950"
            >
              {t("cta")}
              <ArrowUpRight className="h-5 w-5 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 rtl:-scale-x-100" />
            </CmsLink>
          </div>
        </div>
      </section>

      <section className="bg-surface pb-20 sm:pb-28">
        <dl className="container-page grid grid-cols-2 gap-5 lg:grid-cols-4">
          {STATS.map((s, index) => (
            <div key={s.key} {...reveal3d(index, 4)} className="flex min-w-0 flex-col-reverse rounded-4xl border border-sand-200 bg-sand-50 px-3 py-6 text-center sm:p-10">
              <dt className="mt-2 text-[0.72rem] font-bold uppercase tracking-[0.08em] text-gold-600 sm:tracking-[0.2em]">{t(`stats.${s.key}`)}</dt>
              <dd className="font-display text-3xl text-heading sm:text-5xl">{s.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="bg-sand-100 py-20 sm:py-28">
        <ul className="container-page grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {REASONS.map(({ key, icon: Icon }, index) => (
            <li key={key} {...reveal3d(index)} className="group rounded-[2.5rem] bg-surface p-9 shadow-sm transition-shadow hover:shadow-card">
              <span className="mb-7 flex h-14 w-14 items-center justify-center rounded-2xl bg-forest-50 transition-colors group-hover:bg-forest-800">
                <Icon className="h-7 w-7 text-forest-600 transition-colors group-hover:text-gold-400" aria-hidden />
              </span>
              <h3 className="mb-3 text-xl text-heading">{t(`reasons.${key}.title`)}</h3>
              <p className="text-sm leading-relaxed text-muted">{t(`reasons.${key}.desc`)}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* Admin → Our Team; skipped when the about page already has its own team section. */}
      {!data?.sections.some((section) => section.type === "team" && section.enabled !== false) && <TeamShowcase team={settings?.team} />}

      {settings?.tripadvisor?.awards?.length && !data?.sections.some((section) => section.type === "tripadvisor" && section.enabled !== false) ? (
        <section className="bg-linear-to-b from-surface to-sand-50 py-12 sm:py-16">
          <div className="container-page">
            <TripAdvisorAwards awards={settings.tripadvisor.awards} title={t("awardsTitle")} description={t("awardsSubtitle")} label={t("awardsLabel")} />
          </div>
        </section>
      ) : null}

      {data && <PageRenderer sections={data.sections} settings={settings} part="body" />}
    </>
  );
}
