import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { getList, getPage, getSiteSettings } from "@/lib/api/server";
import { buildMetadata } from "@/lib/seo";
import { PageHero } from "@/components/ui/misc";
import { TourCard } from "@/components/cards/TourCard";
import { reveal3d } from "@/lib/reveal";
import { PageRenderer, hasActiveHero } from "@/components/sections/PageRenderer";
import { CmsLink } from "@/components/ui/CmsLink";
import { ArrowRight, Sparkles } from "lucide-react";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const pageData = await getPage("offers", locale);
  return buildMetadata({
    locale,
    path: "/offers",
    routeKey: "offers",
    seo: pageData?.page.seo,
    title: pageData?.page.title || "Special Offers & Tour Deals",
    description: pageData?.page.subtitle || "Exclusive seasonal packages, early-bird deals and private tour discounts across Sri Lanka.",
    image: pageData?.page.heroImage,
  });
}

export default async function OffersPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);

  const [pageData, tourList, settings, tCommon, tTour] = await Promise.all([
    getPage("offers", locale),
    getList("tours", { locale, limit: 9 }),
    getSiteSettings(locale),
    getTranslations("common"),
    getTranslations("tour"),
  ]);

  const title = pageData?.page.title || "Special Offers";
  const subtitle =
    pageData?.page.subtitle || "Exclusive seasonal packages, early-bird deals and private tour discounts across Sri Lanka.";

  return (
    <>
      {pageData && hasActiveHero(pageData.sections) ? (
        <PageRenderer sections={pageData.sections} settings={settings} part="hero" />
      ) : (
        <PageHero
          title={title}
          subtitle={subtitle}
          image={pageData?.page.heroImage}
          banner="offers"
          videos={pageData?.page.heroVideos}
        />
      )}

      {/* CMS sections if configured, otherwise showcase popular tour offers */}
      {pageData?.sections?.length ? (
        <PageRenderer sections={pageData.sections} settings={settings} part="body" content={pageData.page.content} />
      ) : (
        <section className="py-section">
          <div className="container-page">
            <div className="mb-12 text-center">
              <span className="eyebrow mb-3 inline-flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-gold-500" />
                Featured Private Tour Deals
              </span>
              <h2 className="text-3xl text-heading sm:text-4xl">Handpicked Packages with Special Inclusions</h2>
              <p className="mx-auto mt-3 max-w-2xl text-muted">
                Every tour includes a private air-conditioned vehicle, professional English-speaking chauffeur-guide, fuel, toll
                charges and complete itinerary flexibility.
              </p>
            </div>

            {tourList?.items?.length ? (
              <div className="grid-center-last grid grid-cols-1 gap-grid sm:grid-cols-2 lg:grid-cols-3">
                {tourList.items.map((tour, index) => (
                  <div key={tour._id} {...reveal3d(index)}>
                    <TourCard tour={tour} />
                  </div>
                ))}
              </div>
            ) : null}

            <div className="mt-14 text-center">
              <CmsLink
                href="/tours"
                className="inline-flex items-center gap-2 rounded-full bg-forest-900 px-8 py-4 font-semibold text-white shadow-soft transition-colors hover:bg-forest-800"
              >
                <span>{tTour("exploreTours")}</span>
                <ArrowRight className="h-4 w-4 rtl:rotate-180" />
              </CmsLink>
            </div>
          </div>
        </section>
      )}
    </>
  );
}
